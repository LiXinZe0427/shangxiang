package com.yunshangxiang;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yunshangxiang.common.Responses;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;

/** 香灰累积集成测试：燃尽累加、阶段视图、50 次锁定、清理归零。 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"app.db.init=false", "app.sms.expose-code=true", "app.sms.resend-interval-seconds=10"})
class AshIntegrationTest {

    private static final String CLIENT = "junit-ash-client-0001";

    @Autowired private TestRestTemplate rest;
    @Autowired private JdbcTemplate jdbc;
    private final ObjectMapper mapper = new ObjectMapper();
    private static final java.util.Map<String, String> TOKENS = new java.util.concurrent.ConcurrentHashMap<String, String>();

    @BeforeEach
    void clean() {
        jdbc.update("DELETE FROM daily_fortunes");
        jdbc.update("DELETE FROM censers");
        jdbc.update("DELETE FROM offerings");
    }

    private static final class Resp {
        final int status; final JsonNode body;
        Resp(int status, JsonNode body) { this.status = status; this.body = body; }
    }

    private Resp api(HttpMethod method, String path, String clientId, Object body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (clientId != null) headers.set("X-Client-Id", clientId);
        if (clientId != null) headers.set("Authorization", "Bearer " + tokenFor(clientId));
        String json = "{}";
        try { if (body != null) json = mapper.writeValueAsString(body); } catch (Exception ignored) { }
        ResponseEntity<byte[]> response = rest.exchange(path, method,
                new HttpEntity<byte[]>(json.getBytes(StandardCharsets.UTF_8), headers), byte[].class);
        try {
            String raw = new String(response.getBody() == null ? new byte[0] : response.getBody(), StandardCharsets.UTF_8);
            return new Resp(response.getStatusCodeValue(), raw.isEmpty() ? mapper.createObjectNode() : mapper.readTree(raw));
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    /** 申请登录令牌（测试环境回传验证码），按设备缓存避免重复发码触发冷却。 */
    private synchronized String tokenFor(String clientId) {
        if (clientId == null) return null;
        String cached = TOKENS.get(clientId);
        if (cached != null) return cached;
        String phone = "137" + String.format("%08d", Math.abs(clientId.hashCode()) % 100000000L);
        Resp code = apiRaw(HttpMethod.POST, "/api/auth/sms-code", clientId, Responses.map("phone", phone));
        if (code.status != 200) throw new IllegalStateException("发送验证码失败: " + code.body);
        String devCode = code.body.path("data").path("devCode").asText();
        Resp login = apiRaw(HttpMethod.POST, "/api/auth/login", clientId,
                Responses.map("phone", phone, "code", devCode));
        if (login.status != 200) throw new IllegalStateException("登录失败: " + login.body);
        String token = login.body.path("data").path("token").asText();
        TOKENS.put(clientId, token);
        return token;
    }

    /** 不带令牌的底层请求（登录注册接口本身不需要登录）。 */
    private Resp apiRaw(HttpMethod method, String path, String clientId, Object body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (clientId != null) headers.set("X-Client-Id", clientId);
        String json = "{}";
        try { if (body != null) json = mapper.writeValueAsString(body); } catch (Exception ignored) { }
        ResponseEntity<byte[]> response = rest.exchange(path, method,
                new HttpEntity<byte[]>(json.getBytes(StandardCharsets.UTF_8), headers), byte[].class);
        try {
            String raw = new String(response.getBody() == null ? new byte[0] : response.getBody(), StandardCharsets.UTF_8);
            return new Resp(response.getStatusCodeValue(), raw.isEmpty() ? mapper.createObjectNode() : mapper.readTree(raw));
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private long deityId(String slug) {
        return jdbc.queryForObject("SELECT id FROM deities WHERE slug = ?", Long.class, slug);
    }

    /** 让当前燃烧的一炷立刻燃尽（结算会触发 ash_count +1）。 */
    private void forceBurnOut() {
        jdbc.update("UPDATE censers SET burning_ends_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND), "
                        + "burning_started_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 31 SECOND), "
                        + "remaining_ms = 1, last_settled_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 2 SECOND), "
                        + "last_knock_at = NULL, woodfish_taps = 0 WHERE client_id = ? AND status = 'burning'",
                CLIENT);
    }

    private int ashCount() {
        Integer v = jdbc.queryForObject("SELECT ash_count FROM censers WHERE client_id = ?", Integer.class, CLIENT);
        return v == null ? 0 : v;
    }

    @Test
    void burnOutAccumulatesAshAndCleanResets() {
        // 首次读取分配香炉，ash 为空
        Resp first = api(HttpMethod.GET, "/api/censer", CLIENT, null);
        assertEquals(200, first.status);
        assertEquals(0, first.body.path("data").path("ash").path("count").asInt());
        assertEquals("empty", first.body.path("data").path("ash").path("stage").asText());

        // 上香 -> 燃尽：ash +1
        long guanyin = deityId("guanyin");
        assertEquals(201, offer(guanyin).status);
        forceBurnOut();
        Resp afterBurn = api(HttpMethod.GET, "/api/censer", CLIENT, null);
        assertEquals(1, afterBurn.body.path("data").path("ash").path("count").asInt());
        assertEquals("in_censer", afterBurn.body.path("data").path("ash").path("stage").asText());
        assertTrue(afterBurn.body.path("data").path("ash").path("censerLevel").asDouble() > 0);

        // 清理归零
        Resp cleaned = api(HttpMethod.POST, "/api/censer/clean-ash", CLIENT, null);
        assertEquals(200, cleaned.status);
        assertEquals(0, cleaned.body.path("data").path("ash").path("count").asInt());
        assertEquals(0, ashCount());
    }

    @Test
    void tableStageAndFullLock() {
        api(HttpMethod.GET, "/api/censer", CLIENT, null);
        long guanyin = deityId("guanyin");

        // 直接把计数设到 9（供桌阈值前），再燃尽一次应到第 10 次 -> on_table
        jdbc.update("UPDATE censers SET ash_count = 9 WHERE client_id = ?", CLIENT);
        assertEquals(201, offer(guanyin).status);
        forceBurnOut();
        api(HttpMethod.GET, "/api/censer", CLIENT, null);
        assertEquals(10, ashCount());
        JsonNode ash = api(HttpMethod.GET, "/api/censer", CLIENT, null).body.path("data").path("ash");
        assertEquals("on_table", ash.path("stage").asText());
        assertTrue(ash.path("tableLevel").asDouble() > 0);

        // 设到 50：上香应被 ASH_FULL 拦截
        jdbc.update("UPDATE censers SET ash_count = 50 WHERE client_id = ?", CLIENT);
        Resp blocked = offer(guanyin);
        assertEquals(409, blocked.status);
        assertEquals("ASH_FULL", blocked.body.path("error").path("code").asText());
        assertTrue(blocked.body.path("error").path("details").path("ash").path("needClean").asBoolean());

        // 清理后恢复上香
        Resp cleaned = api(HttpMethod.POST, "/api/censer/clean-ash", CLIENT, null);
        assertEquals(200, cleaned.status);
        assertEquals(201, offer(guanyin).status);
    }

    @Test
    void wishSavedTogetherWithOffering() {
        api(HttpMethod.GET, "/api/censer", CLIENT, null);
        long guanyin = deityId("guanyin");
        String wish = "愿家人平安顺遂，\n心有所安。";
        Resp created = api(HttpMethod.POST, "/api/offerings", CLIENT,
                Responses.map("targetType", "preset", "targetId", guanyin,
                        "incenseCount", 3, "wishContent", wish));
        assertEquals(201, created.status);
        assertEquals("wished", created.body.path("data").path("item").path("status").asText());
        assertEquals(wish, created.body.path("data").path("item").path("wishContent").asText());
        assertFalse(created.body.path("data").path("item").path("wishedAt").asText().isEmpty());

        // 同一炷香不能再通过 /wish 接口重复写入
        long offeringId = created.body.path("data").path("item").path("id").asLong();
        Resp duplicate = api(HttpMethod.POST, "/api/offerings/" + offeringId + "/wish", CLIENT,
                Responses.map("content", "再写一次"));
        assertEquals(409, duplicate.status);
        assertEquals("WISH_ALREADY_SET", duplicate.body.path("error").path("code").asText());

        // 超长祈愿在写库前被校验拦截
        forceBurnOut();
        api(HttpMethod.GET, "/api/censer", CLIENT, null);
        StringBuilder tooLong = new StringBuilder();
        for (int i = 0; i < 201; i++) tooLong.append('愿');
        Resp invalid = api(HttpMethod.POST, "/api/offerings", CLIENT,
                Responses.map("targetType", "preset", "targetId", guanyin,
                        "incenseCount", 3, "wishContent", tooLong.toString()));
        assertEquals(422, invalid.status);
        assertEquals("VALIDATION_ERROR", invalid.body.path("error").path("code").asText());
    }

    private Resp offer(long deityId) {
        return api(HttpMethod.POST, "/api/offerings", CLIENT,
                Responses.map("targetType", "preset", "targetId", deityId, "incenseCount", 3));
    }
}
