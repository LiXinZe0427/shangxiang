package com.yunshangxiang;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yunshangxiang.common.Responses;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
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

/**
 * Java 后端接口集成测试（JUnit 5 + 真实 MySQL）。
 * 运行前请先初始化独立测试库：DB_NAME=shangxiang_test mvn test。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"app.db.init=false", "app.sms.expose-code=true", "app.sms.resend-interval-seconds=10"})
class ApiIntegrationTest {

    private static final String CLIENT_A = "junit-client-aaaa-0001";
    private static final String CLIENT_B = "junit-client-bbbb-0002";
    private static final String CLIENT_E = "junit-client-eeee-0005";
    private static final String CLIENT_F = "junit-client-ffff-0006";
    private static final String CLIENT_G = "junit-client-gggg-0007";
    private static final String CLIENT_H = "junit-client-hhhh-0008";
    private static final String CLIENT_I = "junit-client-iiii-0009";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    private final ObjectMapper mapper = new ObjectMapper();

    /** 设备标识 → 登录令牌；静态缓存，跨测试用例复用，避免重复发验证码触发冷却。 */
    private static final Map<String, String> TOKENS = new java.util.concurrent.ConcurrentHashMap<String, String>();

    @BeforeEach
    void cleanBusinessTables() {
        jdbc.update("DELETE FROM daily_fortunes");
        jdbc.update("DELETE FROM censers");
        jdbc.update("DELETE FROM offerings");
        jdbc.update("DELETE FROM custom_deities");
    }

    // ---------------- helpers ----------------

    private static final class Resp {
        final int status;
        final JsonNode body;

        Resp(int status, JsonNode body) {
            this.status = status;
            this.body = body;
        }

        String code() {
            return body.path("error").path("code").asText();
        }
    }

    private Resp api(HttpMethod method, String path, String clientId, Object body) {
        return rawApi(method, path, clientId, body, tokenFor(clientId));
    }

    /**
     * 携带登录令牌发起请求；token 为空表示匿名请求。
     */
    private Resp rawApi(HttpMethod method, String path, String clientId, Object body, String token) {
        HttpHeaders headers = new HttpHeaders();
        if (clientId != null) {
            headers.set("X-Client-Id", clientId);
        }
        if (token != null) {
            headers.set("Authorization", "Bearer " + token);
        }
        if (body != null) {
            headers.setContentType(MediaType.APPLICATION_JSON);
        }
        HttpEntity<Object> entity = new HttpEntity<Object>(body, headers);
        ResponseEntity<String> response = rest.exchange(path, method, entity, String.class);
        try {
            JsonNode json = response.getBody() == null || response.getBody().isEmpty()
                    ? null : mapper.readTree(response.getBody());
            return new Resp(response.getStatusCodeValue(), json);
        } catch (Exception ex) {
            throw new IllegalStateException("响应不是合法 JSON: " + response.getBody(), ex);
        }
    }

    /**
     * 为设备标识申请登录令牌：发送验证码 → 用回传验证码登录；结果按设备缓存，避免重复发码触发冷却。
     */
    private synchronized String tokenFor(String clientId) {
        if (clientId == null || !clientId.matches("^[A-Za-z0-9_-]{12,64}$")) {
            // 非法设备标识由 ClientIdInterceptor 负责报错，这里不申请令牌
            return null;
        }
        String cached = TOKENS.get(clientId);
        if (cached != null) {
            return cached;
        }
        String phone = phoneFor(clientId);
        Resp code = rawApi(HttpMethod.POST, "/api/auth/sms-code", clientId, Responses.map("phone", phone), null);
        if (code.status != 200) {
            throw new IllegalStateException("发送验证码失败: " + code.body);
        }
        String devCode = code.body.path("data").path("devCode").asText();
        Resp login = rawApi(HttpMethod.POST, "/api/auth/login", clientId,
                Responses.map("phone", phone, "code", devCode), null);
        if (login.status != 200) {
            throw new IllegalStateException("登录失败: " + login.body);
        }
        String token = login.body.path("data").path("token").asText();
        TOKENS.put(clientId, token);
        return token;
    }

    /**
     * 由设备标识映射到稳定的测试手机号，避免多个设备共用一个账号。
     */
    private static String phoneFor(String clientId) {
        int hash = Math.abs(clientId.hashCode());
        return "139" + String.format("%08d", hash % 100000000L);
    }

    private Resp rawPost(String path, String clientId, String rawJson) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Client-Id", clientId);
        headers.set("Authorization", "Bearer " + tokenFor(clientId));
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<byte[]> entity = new HttpEntity<byte[]>(rawJson.getBytes(StandardCharsets.UTF_8), headers);
        ResponseEntity<String> response = rest.exchange(path, HttpMethod.POST, entity, String.class);
        try {
            return new Resp(response.getStatusCodeValue(), mapper.readTree(response.getBody()));
        } catch (Exception ex) {
            throw new IllegalStateException(ex);
        }
    }

    private long deityId(String slug) {
        Long id = jdbc.queryForObject("SELECT id FROM deities WHERE slug = ?", Long.class, slug);
        return id == null ? 0L : id;
    }

    private Resp offer(String clientId, String targetType, long targetId) {
        return api(HttpMethod.POST, "/api/offerings", clientId,
                Responses.map("targetType", targetType, "targetId", targetId, "incenseCount", 3));
    }

    private void setBurnWindow(String clientId, int elapsedSeconds, int remainingSeconds) {
        jdbc.update("UPDATE censers SET burning_started_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL ? SECOND), "
                        + "burning_ends_at = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ? SECOND), "
                        + "burn_duration_seconds = ?, remaining_ms = ?, last_settled_at = UTC_TIMESTAMP(3), "
                        + "last_knock_at = NULL, woodfish_taps = 0 WHERE client_id = ? AND status = 'burning'",
                elapsedSeconds, remainingSeconds, elapsedSeconds + remainingSeconds,
                (long) remainingSeconds * 1000L, clientId);
    }

    private void expireCenser(String clientId) {
        jdbc.update("UPDATE censers SET burning_ends_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND), "
                        + "burning_started_at = DATE_SUB(burning_ends_at, INTERVAL burn_duration_seconds SECOND), "
                        + "remaining_ms = 1, last_settled_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 2 SECOND), "
                        + "last_knock_at = NULL, woodfish_taps = 0 WHERE client_id = ? AND status = 'burning'",
                clientId);
    }

    /** 让上一轮连击越过活跃窗口，且结算起点已在窗口之外：再查询应立刻回落 1×。 */
    private void expireKnockCombo(String clientId) {
        jdbc.update("UPDATE censers SET last_knock_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 2 SECOND), "
                        + "last_settled_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND), "
                        + "woodfish_taps = 40 WHERE client_id = ? AND status = 'burning'", clientId);
    }

    private static List<Integer> sortedStatuses(Resp... responses) {
        List<Integer> statuses = new ArrayList<Integer>();
        for (Resp response : responses) {
            statuses.add(response.status);
        }
        Collections.sort(statuses);
        return statuses;
    }

    // ---------------- tests ----------------

    @Test
    void healthDeitiesAndClientIdBoundary() {
        Resp health = api(HttpMethod.GET, "/api/health", null, null);
        assertEquals(200, health.status);
        assertTrue(health.body.path("ok").asBoolean());
        assertEquals("connected", health.body.path("data").path("database").asText());

        Resp deities = api(HttpMethod.GET, "/api/deities", null, null);
        assertEquals(200, deities.status);
        JsonNode items = deities.body.path("data").path("items");
        assertTrue(items.size() >= 6);
        assertTrue(items.toString().contains("财神"));
        assertTrue(items.toString().contains("福禄寿三星"));
        assertTrue(items.toString().contains("观音菩萨"));

        Resp noClient = api(HttpMethod.GET, "/api/custom-deities", null, null);
        assertEquals(400, noClient.status);
        assertEquals("CLIENT_ID_REQUIRED", noClient.code());

        Resp badClient = api(HttpMethod.GET, "/api/custom-deities", "short", null);
        assertEquals(400, badClient.status);
        assertEquals("CLIENT_ID_INVALID", badClient.code());

        Resp list = api(HttpMethod.GET, "/api/custom-deities", CLIENT_A, null);
        assertEquals(200, list.status);
        assertEquals(0, list.body.path("data").path("items").size());
    }

    @Test
    void customDeityCrudValidationAndIsolation() {
        Resp missingName = api(HttpMethod.POST, "/api/custom-deities", CLIENT_A,
                Responses.map("relation", "祖父"));
        assertEquals(422, missingName.status);
        assertEquals("VALIDATION_ERROR", missingName.code());
        assertEquals("name", missingName.body.path("error").path("details").path("field").asText());

        Resp badYears = api(HttpMethod.POST, "/api/custom-deities", CLIENT_A,
                Responses.map("name", "张怀德", "relation", "祖父", "birthYear", 1980, "deathYear", 1970));
        assertEquals(422, badYears.status);
        assertEquals("deathYear", badYears.body.path("error").path("details").path("field").asText());

        Resp created = api(HttpMethod.POST, "/api/custom-deities", CLIENT_A,
                Responses.map("name", "  张怀德  ", "relation", "祖父", "birthYear", 1932,
                        "deathYear", 2010, "note", "一生勤俭，待人温和。"));
        assertEquals(201, created.status);
        JsonNode item = created.body.path("data").path("item");
        long id = item.path("id").asLong();
        assertTrue(id > 0);
        assertEquals("张怀德", item.path("name").asText());
        assertEquals("祖父", item.path("relation").asText());
        assertEquals(1932, item.path("birthYear").asInt());
        assertEquals(0, item.path("offeringCount").asInt());

        assertEquals(1, api(HttpMethod.GET, "/api/custom-deities", CLIENT_A, null)
                .body.path("data").path("items").size());
        assertEquals(0, api(HttpMethod.GET, "/api/custom-deities", CLIENT_B, null)
                .body.path("data").path("items").size());

        Resp otherUpdate = api(HttpMethod.PUT, "/api/custom-deities/" + id, CLIENT_B,
                Responses.map("name", "被篡改", "relation", "其他亲友"));
        assertEquals(404, otherUpdate.status);
        assertEquals("CUSTOM_DEITY_NOT_FOUND", otherUpdate.code());

        Resp updated = api(HttpMethod.PUT, "/api/custom-deities/" + id, CLIENT_A,
                Responses.map("name", "张怀德", "relation", "祖父", "note", "永远怀念。"));
        assertEquals(200, updated.status);
        assertEquals("永远怀念。", updated.body.path("data").path("item").path("note").asText());
        assertTrue(updated.body.path("data").path("item").path("birthYear").isNull());

        assertEquals(404, api(HttpMethod.DELETE, "/api/custom-deities/" + id, CLIENT_B, null).status);
        assertEquals(200, api(HttpMethod.DELETE, "/api/custom-deities/" + id, CLIENT_A, null).status);
        assertEquals(0, api(HttpMethod.GET, "/api/custom-deities", CLIENT_A, null)
                .body.path("data").path("items").size());
    }

    @Test
    void censerOfferingWishSnapshotAndPagination() {
        long guanyin = deityId("guanyin");
        Resp idle = api(HttpMethod.GET, "/api/censer", CLIENT_A, null);
        assertEquals(200, idle.status);
        assertEquals("idle", idle.body.path("data").path("censer").path("status").asText());
        assertTrue(idle.body.path("data").path("woodfishRule").path("maxTaps").asInt() == 40);

        Resp first = offer(CLIENT_A, "preset", guanyin);
        assertEquals(201, first.status);
        JsonNode firstData = first.body.path("data");
        JsonNode firstItem = firstData.path("item");
        JsonNode burning = firstData.path("censer");
        assertEquals("观音菩萨", firstItem.path("deityName").asText());
        assertEquals("offered", firstItem.path("status").asText());
        assertEquals("burning", burning.path("status").asText());
        assertEquals(firstItem.path("id").asLong(), burning.path("currentOfferingId").asLong());
        assertEquals("观音菩萨", burning.path("currentOfferingName").asText());
        assertEquals(0, burning.path("woodfishTaps").asInt());
        assertEquals(1.0, burning.path("burnSpeedMultiplier").asDouble(), 0.0001);
        // 未敲击时活跃窗口未开启：连击与下一档提示均为 0，倍率 1×
        assertEquals(0, burning.path("woodfishTapsToNext").asInt());
        assertTrue(burning.path("nextBurnSpeedMultiplier").isNull());
        assertEquals(40, burning.path("woodfishMaxTaps").asInt());
        long span = Instant.parse(burning.path("burningEndsAt").asText()).toEpochMilli()
                - Instant.parse(burning.path("burningStartedAt").asText()).toEpochMilli();
        assertTrue(span > 0);

        Resp blocked = offer(CLIENT_A, "preset", deityId("caishen"));
        assertEquals(409, blocked.status);
        assertEquals("CENSER_BURNING", blocked.code());
        assertEquals("burning", blocked.body.path("error").path("details").path("censer").path("status").asText());
        assertEquals(firstItem.path("id").asLong(),
                blocked.body.path("error").path("details").path("censer").path("currentOfferingId").asLong());
        assertEquals(1, api(HttpMethod.GET, "/api/offerings", CLIENT_A, null)
                .body.path("data").path("stats").path("offeringCount").asInt());

        long offeringId = firstItem.path("id").asLong();
        Resp emptyWish = api(HttpMethod.POST, "/api/offerings/" + offeringId + "/wish", CLIENT_A,
                Responses.map("content", "   "));
        assertEquals(422, emptyWish.status);
        assertEquals("content", emptyWish.body.path("error").path("details").path("field").asText());

        String wish = "愿家人平安顺遂，\n所求皆有回响。";
        Resp wished = api(HttpMethod.POST, "/api/offerings/" + offeringId + "/wish", CLIENT_A,
                Responses.map("content", wish));
        assertEquals(200, wished.status);
        assertEquals("wished", wished.body.path("data").path("item").path("status").asText());
        assertEquals(wish, wished.body.path("data").path("item").path("wishContent").asText());
        assertFalse(wished.body.path("data").path("item").path("wishedAt").isNull());

        Resp duplicateWish = api(HttpMethod.POST, "/api/offerings/" + offeringId + "/wish", CLIENT_A,
                Responses.map("content", "再写一次"));
        assertEquals(409, duplicateWish.status);
        assertEquals("WISH_ALREADY_SET", duplicateWish.code());

        // 自定义对象上香 + 删除对象后记录保留快照
        Resp custom = api(HttpMethod.POST, "/api/custom-deities", CLIENT_A,
                Responses.map("name", "林知远", "relation", "祖父", "birthYear", 1938, "deathYear", 2020));
        long customId = custom.body.path("data").path("item").path("id").asLong();
        expireCenser(CLIENT_A);
        Resp second = offer(CLIENT_A, "custom", customId);
        assertEquals(201, second.status);
        JsonNode secondItem = second.body.path("data").path("item");
        assertEquals("林知远", secondItem.path("deityName").asText());
        assertEquals("祖父", secondItem.path("deityTitle").asText());
        assertEquals("林", secondItem.path("emblem").asText());
        assertEquals("ink", secondItem.path("theme").asText());
        assertEquals(200, api(HttpMethod.DELETE, "/api/custom-deities/" + customId, CLIENT_A, null).status);

        Resp all = api(HttpMethod.GET, "/api/offerings?page=1&pageSize=1&filter=all", CLIENT_A, null);
        assertEquals(200, all.status);
        JsonNode allData = all.body.path("data");
        assertEquals(2, allData.path("stats").path("offeringCount").asInt());
        assertEquals(1, allData.path("stats").path("wishCount").asInt());
        assertEquals(1, allData.path("items").size());
        assertEquals(2, allData.path("pagination").path("total").asInt());
        assertEquals(2, allData.path("pagination").path("totalPages").asInt());
        assertTrue(allData.path("pagination").path("hasMore").asBoolean());
        assertEquals("林知远", allData.path("items").get(0).path("deityName").asText());
        assertTrue(allData.path("items").get(0).path("targetId").isNull());
        assertEquals(0, allData.path("items").get(0).path("wishContent").asText().length());

        Resp wishOnly = api(HttpMethod.GET, "/api/offerings?filter=wish", CLIENT_A, null);
        assertEquals(1, wishOnly.body.path("data").path("items").size());
        assertEquals(wish, wishOnly.body.path("data").path("items").get(0).path("wishContent").asText());
        Resp nowish = api(HttpMethod.GET, "/api/offerings?filter=nowish", CLIENT_A, null);
        assertEquals(1, nowish.body.path("data").path("items").size());
        assertEquals("林知远", nowish.body.path("data").path("items").get(0).path("deityName").asText());
        assertEquals(400, api(HttpMethod.GET, "/api/offerings?page=0", CLIENT_A, null).status);
    }

    @Test
    void woodfishActiveWindowFallsBackAndBurnWorkloadIsNotPermanent() {
        long guanyin = deityId("guanyin");
        long caishen = deityId("caishen");
        Resp offer1 = offer(CLIENT_E, "preset", guanyin);
        assertEquals(201, offer1.status);
        assertEquals(1000, offer1.body.path("data").path("woodfishRule").path("activeWindowMs").asInt());
        setBurnWindow(CLIENT_E, 60, 600);
        Resp before = api(HttpMethod.GET, "/api/censer", CLIENT_E, null);
        String ends0 = before.body.path("data").path("censer").path("burningEndsAt").asText();
        assertTrue(before.body.path("data").path("censer").path("remainingMs").asLong() > 590000L);

        Resp k9 = api(HttpMethod.POST, "/api/censer/knock", CLIENT_E, Responses.map("count", 9));
        assertEquals(200, k9.status);
        assertEquals(9, k9.body.path("data").path("appliedCount").asInt());
        JsonNode c9 = k9.body.path("data").path("censer");
        assertEquals(9, c9.path("woodfishTaps").asInt());
        assertEquals(1.0, c9.path("burnSpeedMultiplier").asDouble(), 0.0001);
        assertTrue(c9.path("knockActive").asBoolean());
        assertFalse(c9.path("knockActiveUntil").isNull());
        assertTrue(c9.path("remainingMs").asLong() > 590000L);

        Resp k10 = api(HttpMethod.POST, "/api/censer/knock", CLIENT_E, Responses.map("count", 1));
        assertEquals(200, k10.status);
        JsonNode d10 = k10.body.path("data");
        assertEquals(1, d10.path("appliedCount").asInt());
        assertEquals(1.0, d10.path("burnSpeedBefore").asDouble(), 0.0001);
        assertEquals(1.5, d10.path("burnSpeedAfter").asDouble(), 0.0001);
        JsonNode c10 = d10.path("censer");
        assertEquals(10, c10.path("woodfishTaps").asInt());
        assertEquals(1.5, c10.path("burnSpeedMultiplier").asDouble(), 0.0001);
        assertEquals(10, c10.path("woodfishTapsToNext").asInt());
        assertEquals(2.0, c10.path("nextBurnSpeedMultiplier").asDouble(), 0.0001);
        // 剩余工作量按 1× 计，只有活跃窗口内才按倍率扣减
        assertTrue(c10.path("remainingMs").asLong() > 590000L);
        long ends0Ms = Instant.parse(ends0).toEpochMilli();
        long ends10Ms = Instant.parse(c10.path("burningEndsAt").asText()).toEpochMilli();
        assertTrue(ends0Ms - ends10Ms > 150000L);

        // 停手 1 秒后：连击归零、倍率立即回落 1×，剩余工作量只按正常速率减少
        expireKnockCombo(CLIENT_E);
        Resp fallen = api(HttpMethod.GET, "/api/censer", CLIENT_E, null);
        JsonNode cFallen = fallen.body.path("data").path("censer");
        assertEquals(0, cFallen.path("woodfishTaps").asInt());
        assertEquals(1.0, cFallen.path("burnSpeedMultiplier").asDouble(), 0.0001);
        assertFalse(cFallen.path("knockActive").asBoolean());
        assertTrue(cFallen.path("knockActiveUntil").isNull());
        assertTrue(cFallen.path("remainingMs").asLong() <= c10.path("remainingMs").asLong());
        assertTrue(c10.path("remainingMs").asLong() - cFallen.path("remainingMs").asLong() < 2000L);
        long projectedMs = Instant.parse(cFallen.path("burningEndsAt").asText()).toEpochMilli()
                - Instant.parse(fallen.body.path("data").path("serverTime").asText()).toEpochMilli();
        assertTrue(Math.abs(projectedMs - cFallen.path("remainingMs").asLong()) < 3000L);

        Resp k25 = api(HttpMethod.POST, "/api/censer/knock", CLIENT_E, Responses.map("count", 40));
        assertEquals(200, k25.status);
        JsonNode d25 = k25.body.path("data");
        assertEquals(40, d25.path("requestedCount").asInt());
        assertEquals(40, d25.path("appliedCount").asInt());
        assertFalse(d25.path("capped").asBoolean());
        assertEquals(1.0, d25.path("burnSpeedBefore").asDouble(), 0.0001);
        assertEquals(3.0, d25.path("burnSpeedAfter").asDouble(), 0.0001);
        assertEquals(40, d25.path("censer").path("woodfishTaps").asInt());
        assertEquals(3.0, d25.path("censer").path("burnSpeedMultiplier").asDouble(), 0.0001);
        assertEquals(0, d25.path("censer").path("woodfishTapsToNext").asInt());
        assertTrue(d25.path("censer").path("nextBurnSpeedMultiplier").isNull());
        assertTrue(d25.path("censer").path("woodfishCapped").asBoolean());
        assertTrue(d25.path("nextMultiplierAtTaps").isNull());

        String ends40 = d25.path("censer").path("burningEndsAt").asText();
        Resp capped = api(HttpMethod.POST, "/api/censer/knock", CLIENT_E, Responses.map("count", 5));
        assertEquals(200, capped.status);
        assertEquals(0, capped.body.path("data").path("appliedCount").asInt());
        assertTrue(capped.body.path("data").path("capped").asBoolean());
        assertTrue(Math.abs(Instant.parse(capped.body.path("data").path("censer").path("burningEndsAt").asText())
                .toEpochMilli() - Instant.parse(ends40).toEpochMilli()) < 3000L);

        for (Object bad : Arrays.<Object>asList(0, 41, 1.5, "5")) {
            Resp invalid = api(HttpMethod.POST, "/api/censer/knock", CLIENT_E, Responses.map("count", bad));
            assertEquals(422, invalid.status);
            assertEquals("VALIDATION_ERROR", invalid.code());
            assertEquals("count", invalid.body.path("error").path("details").path("field").asText());
        }

        // 燃尽后木鱼计数归零；未燃烧时敲击 409 CENSER_NOT_BURNING
        expireCenser(CLIENT_E);
        Resp recovered = api(HttpMethod.GET, "/api/censer", CLIENT_E, null);
        JsonNode idle = recovered.body.path("data").path("censer");
        assertEquals("idle", idle.path("status").asText());
        assertEquals(0, idle.path("woodfishTaps").asInt());
        assertEquals(1.0, idle.path("burnSpeedMultiplier").asDouble(), 0.0001);
        assertEquals(0, idle.path("woodfishTapsToNext").asInt());
        assertTrue(idle.path("nextBurnSpeedMultiplier").isNull());
        assertTrue(idle.path("woodfishCapped").asBoolean());

        Resp idleKnock = api(HttpMethod.POST, "/api/censer/knock", CLIENT_E, Responses.map("count", 1));
        assertEquals(409, idleKnock.status);
        assertEquals("CENSER_NOT_BURNING", idleKnock.code());
        assertEquals("idle", idleKnock.body.path("error").path("details").path("censer").path("status").asText());
        assertEquals(40, idleKnock.body.path("error").path("details").path("woodfishRule").path("maxTaps").asInt());

        // 新的一炷香重新计数；到期后不先查香炉，直接上香也能在事务内恢复再成功
        assertEquals(201, offer(CLIENT_E, "preset", guanyin).status);
        expireCenser(CLIENT_E);
        Resp direct = offer(CLIENT_E, "preset", caishen);
        assertEquals(201, direct.status);
        assertEquals("burning", direct.body.path("data").path("censer").path("status").asText());
        assertEquals(0, direct.body.path("data").path("censer").path("woodfishTaps").asInt());
    }

    @Test
    void fortuneDailyStateIdempotencyAndBoundaries() throws Exception {
        long guanyin = deityId("guanyin");
        long caishen = deityId("caishen");
        long mazu = deityId("mazu");

        Resp noClient = api(HttpMethod.GET, "/api/fortune?deityId=" + guanyin, null, null);
        assertEquals(400, noClient.status);
        assertEquals("CLIENT_ID_REQUIRED", noClient.code());
        Resp badDeity = api(HttpMethod.GET, "/api/fortune?deityId=999999", CLIENT_F, null);
        assertEquals(404, badDeity.status);
        assertEquals("DEITY_NOT_FOUND", badDeity.code());
        Resp missingDeityId = api(HttpMethod.GET, "/api/fortune", CLIENT_F, null);
        assertEquals(400, missingDeityId.status);
        assertEquals("INVALID_ID", missingDeityId.code());

        Resp before = api(HttpMethod.GET, "/api/fortune?deityId=" + guanyin, CLIENT_F, null);
        assertEquals(200, before.status);
        assertEquals("not_eligible", before.body.path("data").path("state").asText());
        assertFalse(before.body.path("data").path("canDraw").asBoolean());
        assertFalse(before.body.path("data").path("canClaim").asBoolean());
        assertTrue(before.body.path("data").path("fortune").isNull());
        String fortuneDate = before.body.path("data").path("fortuneDate").asText();
        assertTrue(fortuneDate.matches("\\d{4}-\\d{2}-\\d{2}"));

        Resp earlyDraw = api(HttpMethod.POST, "/api/fortune/draw", CLIENT_F,
                Responses.map("deityId", guanyin, "direction", "love"));
        assertEquals(409, earlyDraw.status);
        assertEquals("FORTUNE_NOT_ELIGIBLE", earlyDraw.code());
        Resp noDirection = api(HttpMethod.POST, "/api/fortune/draw", CLIENT_F, Responses.map("deityId", guanyin));
        assertEquals(422, noDirection.status);
        assertEquals("INVALID_DIRECTION", noDirection.code());
        Resp earlyClaim = api(HttpMethod.POST, "/api/fortune/claim", CLIENT_F, Responses.map("deityId", guanyin));
        assertEquals(409, earlyClaim.status);
        assertEquals("FORTUNE_NOT_DRAWN", earlyClaim.code());

        assertEquals(201, offer(CLIENT_F, "preset", guanyin).status);
        Resp burning = api(HttpMethod.GET, "/api/fortune?deityId=" + guanyin, CLIENT_F, null);
        assertEquals("not_eligible", burning.body.path("data").path("state").asText());
        assertFalse(burning.body.path("data").path("canDraw").asBoolean());
        assertTrue(burning.body.path("data").path("hasOfferedToday").asBoolean());
        assertFalse(burning.body.path("data").path("hasBurnedToday").asBoolean());
        assertEquals("burning", burning.body.path("data").path("censerStatus").asText());
        assertEquals(6, burning.body.path("data").path("directions").size());

        expireCenser(CLIENT_F);
        Resp available = api(HttpMethod.GET, "/api/fortune?deityId=" + guanyin, CLIENT_F, null);
        assertEquals("available", available.body.path("data").path("state").asText());
        assertTrue(available.body.path("data").path("canDraw").asBoolean());
        assertTrue(available.body.path("data").path("hasBurnedToday").asBoolean());
        assertEquals(1, available.body.path("data").path("burnedTodayCount").asInt());
        assertEquals("not_eligible", api(HttpMethod.GET, "/api/fortune?deityId=" + caishen, CLIENT_F, null)
                .body.path("data").path("state").asText());

        Resp drawn = api(HttpMethod.POST, "/api/fortune/draw", CLIENT_F,
                Responses.map("deityId", guanyin, "direction", "career"));
        assertEquals(201, drawn.status);
        JsonNode drawData = drawn.body.path("data");
        assertEquals("unclaimed", drawData.path("state").asText());
        assertEquals("career", drawData.path("direction").asText());
        assertEquals("事业", drawData.path("directionLabel").asText());
        assertTrue(drawData.path("canClaim").asBoolean());
        assertFalse(drawData.path("alreadyDrawn").asBoolean());
        JsonNode fortune = drawData.path("fortune");
        long fortuneId = fortune.path("id").asLong();
        JsonNode slip = fortune.path("slip");
        assertEquals("unclaimed", fortune.path("claimStatus").asText());
        assertTrue(fortune.path("claimedAt").isNull());
        assertEquals("观音菩萨", fortune.path("deityName").asText());
        assertEquals(fortuneDate, fortune.path("fortuneDate").asText());
        assertEquals("career", fortune.path("direction").asText());
        assertEquals("事业", fortune.path("directionLabel").asText());
        assertNotNull(Instant.parse(fortune.path("drawnAt").asText()));
        assertTrue(Arrays.asList("上上签", "上签", "中吉签", "小吉签").contains(slip.path("level").asText()));
        assertEquals(4, slip.path("poem").size());
        assertTrue(slip.path("title").asText().length() >= 2);
        assertTrue(slip.path("interpretation").asText().length() > 10);
        assertTrue(slip.path("advice").asText().contains("宜：") && slip.path("advice").asText().contains("忌："));
        assertTrue(slip.path("luckyColorHex").asText().matches("#[0-9a-fA-F]{6}"));
        assertTrue(slip.path("luckyNumber").asInt() >= 1 && slip.path("luckyNumber").asInt() <= 9);
        assertTrue(slip.path("luckyDirection").asText().length() >= 2);

        Resp afterDraw = api(HttpMethod.GET, "/api/fortune?deityId=" + guanyin, CLIENT_F, null);
        assertEquals("unclaimed", afterDraw.body.path("data").path("state").asText());
        assertFalse(afterDraw.body.path("data").path("canDraw").asBoolean());
        assertTrue(afterDraw.body.path("data").path("canClaim").asBoolean());
        assertEquals(fortuneId, afterDraw.body.path("data").path("fortune").path("id").asLong());

        Resp repeat = api(HttpMethod.POST, "/api/fortune/draw", CLIENT_F,
                Responses.map("deityId", guanyin, "direction", "peace"));
        assertEquals(409, repeat.status);
        assertEquals("FORTUNE_ALREADY_DRAWN", repeat.code());
        assertEquals(fortuneId, repeat.body.path("error").path("details").path("fortune").path("id").asLong());
        assertEquals("unclaimed", repeat.body.path("error").path("details").path("state").asText());

        Resp claimed = api(HttpMethod.POST, "/api/fortune/claim", CLIENT_F, Responses.map("deityId", guanyin));
        assertEquals(200, claimed.status);
        assertEquals("claimed", claimed.body.path("data").path("state").asText());
        assertFalse(claimed.body.path("data").path("alreadyClaimed").asBoolean());
        assertEquals("claimed", claimed.body.path("data").path("fortune").path("claimStatus").asText());
        String claimedAt = claimed.body.path("data").path("fortune").path("claimedAt").asText();
        assertNotNull(Instant.parse(claimedAt));
        assertEquals(fortuneId, claimed.body.path("data").path("fortune").path("id").asLong());

        Resp claimedAgain = api(HttpMethod.POST, "/api/fortune/claim", CLIENT_F, Responses.map("deityId", guanyin));
        assertEquals(200, claimedAgain.status);
        assertTrue(claimedAgain.body.path("data").path("alreadyClaimed").asBoolean());
        assertEquals(claimedAt, claimedAgain.body.path("data").path("fortune").path("claimedAt").asText());
        Resp afterClaim = api(HttpMethod.GET, "/api/fortune?deityId=" + guanyin, CLIENT_F, null);
        assertEquals("claimed", afterClaim.body.path("data").path("state").asText());
        assertFalse(afterClaim.body.path("data").path("canClaim").asBoolean());

        // 账号隔离
        assertEquals("not_eligible", api(HttpMethod.GET, "/api/fortune?deityId=" + guanyin, CLIENT_G, null)
                .body.path("data").path("state").asText());
        assertEquals("FORTUNE_NOT_ELIGIBLE", api(HttpMethod.POST, "/api/fortune/draw", CLIENT_G,
                Responses.map("deityId", guanyin, "direction", "love")).code());
        assertEquals(201, offer(CLIENT_G, "preset", guanyin).status);
        expireCenser(CLIENT_G);
        Resp gDraw = api(HttpMethod.POST, "/api/fortune/draw", CLIENT_G,
                Responses.map("deityId", guanyin, "direction", "love"));
        assertEquals(201, gDraw.status);
        assertNotEquals(fortuneId, gDraw.body.path("data").path("fortune").path("id").asLong());

        // 跨日：昨日未领取的签不进入今日查询，也不能今日补领
        jdbc.update("INSERT INTO daily_fortunes (client_id, deity_id, deity_name, fortune_day, slip_id, slip_code, "
                        + "level, title, poem, interpretation, advice, lucky_color, lucky_color_hex, lucky_number, "
                        + "lucky_direction, claim_status, drawn_at) "
                        + "SELECT ?, ?, '妈祖', '2000-01-01', id, code, level, title, poem, interpretation, advice, "
                        + "lucky_color, lucky_color_hex, lucky_number, lucky_direction, 'unclaimed', UTC_TIMESTAMP(3) "
                        + "FROM fortune_slips WHERE code = 'yunkai'",
                CLIENT_F, mazu);
        Resp mazuOverview = api(HttpMethod.GET, "/api/fortune?deityId=" + mazu, CLIENT_F, null);
        assertEquals("not_eligible", mazuOverview.body.path("data").path("state").asText());
        assertTrue(mazuOverview.body.path("data").path("fortune").isNull());
        Resp mazuClaim = api(HttpMethod.POST, "/api/fortune/claim", CLIENT_F, Responses.map("deityId", mazu));
        assertEquals(409, mazuClaim.status);
        assertEquals("FORTUNE_NOT_DRAWN", mazuClaim.code());
    }

    @Test
    void concurrentOfferingKnockAndFortuneKeepInvariants() throws Exception {
        final long guanyin = deityId("guanyin");
        final long caishen = deityId("caishen");

        // 空闲香炉并发上香：仅一炷成功，另一请求 409
        List<Integer> offerStatuses = runConcurrently(new Callable<Resp>() {
            @Override
            public Resp call() {
                return offer(CLIENT_H, "preset", guanyin);
            }
        }, 2);
        assertEquals(Arrays.asList(201, 409), offerStatuses);
        assertEquals(1, api(HttpMethod.GET, "/api/offerings", CLIENT_H, null)
                .body.path("data").path("stats").path("offeringCount").asInt());

        // 三次并发各敲 20 次：行锁串行化，累计生效恰好 40 次
        List<Resp> knocks = runConcurrentlyResp(new Callable<Resp>() {
            @Override
            public Resp call() {
                return api(HttpMethod.POST, "/api/censer/knock", CLIENT_H, Responses.map("count", 20));
            }
        }, 3);
        int appliedTotal = 0;
        for (Resp knock : knocks) {
            assertEquals(200, knock.status);
            appliedTotal += knock.body.path("data").path("appliedCount").asInt();
        }
        assertEquals(40, appliedTotal);
        JsonNode hCenser = api(HttpMethod.GET, "/api/censer", CLIENT_H, null).body.path("data").path("censer");
        assertEquals(40, hCenser.path("woodfishTaps").asInt());
        assertEquals(3.0, hCenser.path("burnSpeedMultiplier").asDouble(), 0.0001);
        assertTrue(hCenser.path("woodfishCapped").asBoolean());

        // 同一账号同一角色并发抽签：仅一次成功，另一次 409 并返回同一张原签
        assertEquals(201, offer(CLIENT_I, "preset", caishen).status);
        expireCenser(CLIENT_I);
        final List<Resp> draws = runConcurrentlyResp(new Callable<Resp>() {
            @Override
            public Resp call() {
                return api(HttpMethod.POST, "/api/fortune/draw", CLIENT_I,
                        Responses.map("deityId", caishen, "direction", "wealth"));
            }
        }, 2);
        assertEquals(Arrays.asList(201, 409), sortedStatuses(draws.get(0), draws.get(1)));
        Resp winner = draws.get(0).status == 201 ? draws.get(0) : draws.get(1);
        Resp loser = draws.get(0).status == 201 ? draws.get(1) : draws.get(0);
        assertEquals("FORTUNE_ALREADY_DRAWN", loser.code());
        assertEquals(winner.body.path("data").path("fortune").path("id").asLong(),
                loser.body.path("error").path("details").path("fortune").path("id").asLong());
        Resp iOverview = api(HttpMethod.GET, "/api/fortune?deityId=" + caishen, CLIENT_I, null);
        assertEquals("unclaimed", iOverview.body.path("data").path("state").asText());
        assertEquals(winner.body.path("data").path("fortune").path("id").asLong(),
                iOverview.body.path("data").path("fortune").path("id").asLong());
    }

    private List<Integer> runConcurrently(final Callable<Resp> action, int threads) throws Exception {
        List<Resp> responses = runConcurrentlyResp(action, threads);
        List<Integer> statuses = new ArrayList<Integer>();
        for (Resp response : responses) {
            statuses.add(response.status);
        }
        Collections.sort(statuses);
        return statuses;
    }

    private List<Resp> runConcurrentlyResp(final Callable<Resp> action, int threads) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        final CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Resp>> futures = new ArrayList<Future<Resp>>();
            for (int i = 0; i < threads; i++) {
                futures.add(pool.submit(new Callable<Resp>() {
                    @Override
                    public Resp call() throws Exception {
                        start.await(5, TimeUnit.SECONDS);
                        return action.call();
                    }
                }));
            }
            start.countDown();
            List<Resp> responses = new ArrayList<Resp>();
            for (Future<Resp> future : futures) {
                responses.add(future.get(20, TimeUnit.SECONDS));
            }
            return responses;
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void malformedRequestsReturnStructuredErrors() {
        Resp badJson = rawPost("/api/custom-deities", CLIENT_A, "{\"name\": \"张");
        assertEquals(400, badJson.status);
        assertEquals("INVALID_JSON", badJson.code());

        Resp notFound = api(HttpMethod.GET, "/api/not-exist", null, null);
        assertEquals(404, notFound.status);
        assertEquals("NOT_FOUND", notFound.code());

        Resp badId = api(HttpMethod.POST, "/api/offerings/abc/wish", CLIENT_A,
                Responses.map("content", "测试"));
        assertEquals(400, badId.status);
        assertEquals("INVALID_ID", badId.code());
    }
}
