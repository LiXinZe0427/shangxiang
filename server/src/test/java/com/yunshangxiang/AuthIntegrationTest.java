package com.yunshangxiang;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yunshangxiang.common.Responses;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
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
 * 手机号注册登录集成测试（JUnit 5 + 真实 MySQL）。
 * 运行前请先初始化独立测试库：DB_NAME=shangxiang_test mvn test。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"app.db.init=false", "app.sms.expose-code=true", "app.wx.mock=true"})
class AuthIntegrationTest {

    private static final String CLIENT = "junit-client-auth-0001";
    private static final AtomicInteger PHONE_SEQ = new AtomicInteger(100);

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    private final ObjectMapper mapper = new ObjectMapper();

    @BeforeEach
    void cleanAuthTables() {
        // 只清理本测试类使用的 138 号段，避免影响其他测试类的登录令牌
        jdbc.update("DELETE FROM sms_codes WHERE phone LIKE '138%'");
        jdbc.update("DELETE FROM users WHERE phone LIKE '138%'");
    }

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

    private Resp call(HttpMethod method, String path, String token, Object body) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Client-Id", CLIENT);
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

    private String nextPhone() {
        return "138" + String.format("%08d", PHONE_SEQ.incrementAndGet());
    }

    @Test
    void businessApiRequiresLogin() {
        Resp anonymous = call(HttpMethod.GET, "/api/custom-deities", null, null);
        assertEquals(401, anonymous.status);
        assertEquals("AUTH_REQUIRED", anonymous.code());

        Resp badToken = call(HttpMethod.GET, "/api/custom-deities", "not-a-real-token", null);
        assertEquals(401, badToken.status);
        assertEquals("AUTH_REQUIRED", badToken.code());

        // 健康检查与预设角色列表保持公开
        assertEquals(200, call(HttpMethod.GET, "/api/health", null, null).status);
        assertEquals(200, call(HttpMethod.GET, "/api/deities", null, null).status);
    }

    @Test
    void sendSmsCodeValidatesPhoneAndCooldown() {
        Resp badPhone = call(HttpMethod.POST, "/api/auth/sms-code", null, Responses.map("phone", "12345"));
        assertEquals(422, badPhone.status);
        assertEquals("VALIDATION_ERROR", badPhone.code());

        Resp missing = call(HttpMethod.POST, "/api/auth/sms-code", null, Responses.map());
        assertEquals(422, missing.status);

        String phone = nextPhone();
        Resp sent = call(HttpMethod.POST, "/api/auth/sms-code", null, Responses.map("phone", phone));
        assertEquals(200, sent.status);
        assertTrue(sent.body.path("data").path("sent").asBoolean());
        assertEquals(6, sent.body.path("data").path("devCode").asText().length());

        Resp again = call(HttpMethod.POST, "/api/auth/sms-code", null, Responses.map("phone", phone));
        assertEquals(429, again.status);
        assertEquals("SMS_TOO_FREQUENT", again.code());
    }

    @Test
    void loginVerifiesCodeAndReturnsToken() {
        String phone = nextPhone();
        Resp sent = call(HttpMethod.POST, "/api/auth/sms-code", null, Responses.map("phone", phone));
        assertEquals(200, sent.status);
        String devCode = sent.body.path("data").path("devCode").asText();

        Resp wrong = call(HttpMethod.POST, "/api/auth/login", null,
                Responses.map("phone", phone, "code", "000000"));
        assertEquals(400, wrong.status);
        assertEquals("SMS_CODE_INVALID", wrong.code());

        Resp badCodeFormat = call(HttpMethod.POST, "/api/auth/login", null,
                Responses.map("phone", phone, "code", "abc"));
        assertEquals(422, badCodeFormat.status);

        Resp login = call(HttpMethod.POST, "/api/auth/login", null,
                Responses.map("phone", phone, "code", devCode));
        assertEquals(200, login.status);
        String token = login.body.path("data").path("token").asText();
        assertNotNull(token);
        assertTrue(token.length() >= 32);
        assertTrue(login.body.path("data").path("user").path("phoneMasked").asText().contains("****"));

        // 验证码一次性：同一验证码不能重复使用
        Resp reuse = call(HttpMethod.POST, "/api/auth/login", null,
                Responses.map("phone", phone, "code", devCode));
        assertEquals(400, reuse.status);
        assertEquals("SMS_CODE_INVALID", reuse.code());

        Resp profile = call(HttpMethod.GET, "/api/auth/profile", token, null);
        assertEquals(200, profile.status);
        assertEquals(phone.substring(0, 3) + "****" + phone.substring(7),
                profile.body.path("data").path("phoneMasked").asText());

        Resp business = call(HttpMethod.GET, "/api/custom-deities", token, null);
        assertEquals(200, business.status);

        Resp logout = call(HttpMethod.POST, "/api/auth/logout", token, null);
        assertEquals(200, logout.status);

        Resp afterLogout = call(HttpMethod.GET, "/api/auth/profile", token, null);
        assertEquals(401, afterLogout.status);
        assertEquals("AUTH_REQUIRED", afterLogout.code());
    }

    @Test
    void wxLoginCreatesAccountAndKeepsOpenid() {
        String code = "wx-code-" + System.nanoTime();
        Resp first = call(HttpMethod.POST, "/api/auth/wx-login", null,
                Responses.map("code", code, "nickname", "一炷香"));
        assertEquals(200, first.status);
        String token = first.body.path("data").path("token").asText();
        assertNotNull(token);
        assertEquals("一炷香", first.body.path("data").path("user").path("nickname").asText());

        Long count = jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE openid = ?", Long.class, "mock_" + code);
        assertEquals(1L, count);

        // 同一 code 再次登录命中同一账号，不重复建号
        Resp again = call(HttpMethod.POST, "/api/auth/wx-login", null,
                Responses.map("code", code));
        assertEquals(200, again.status);
        Long after = jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE openid = ?", Long.class, "mock_" + code);
        assertEquals(1L, after);

        // 缺少 code 时拒绝
        Resp missing = call(HttpMethod.POST, "/api/auth/wx-login", null, Responses.map());
        assertEquals(422, missing.status);
        assertEquals("VALIDATION_ERROR", missing.code());
    }

    @Test
    void firstLoginRegistersAccount() {
        String phone = nextPhone();
        Resp sent = call(HttpMethod.POST, "/api/auth/sms-code", null, Responses.map("phone", phone));
        String devCode = sent.body.path("data").path("devCode").asText();
        Resp login = call(HttpMethod.POST, "/api/auth/login", null,
                Responses.map("phone", phone, "code", devCode));
        assertEquals(200, login.status);
        long userCount = jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE phone = ?", Long.class, phone);
        assertEquals(1L, userCount);
        Map<String, Object> row = new HashMap<String, Object>();
        row.put("phone", phone);
        assertTrue(jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE token IS NOT NULL", Long.class) > 0);
    }
}
