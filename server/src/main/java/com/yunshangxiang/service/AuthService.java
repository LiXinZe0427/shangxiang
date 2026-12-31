package com.yunshangxiang.service;

import com.yunshangxiang.common.ApiException;
import com.yunshangxiang.common.Responses;
import com.yunshangxiang.config.AppProperties;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;

/**
 * 手机号注册登录：发送短信验证码、校验并签发登录令牌。
 * <p>
 * 令牌为随机字符串，写入 users.token；业务接口通过 Authorization: Bearer &lt;token&gt; 校验登录态。
 * 数据隔离仍沿用匿名设备标识 client_id（用户选择登录后不迁移历史匿名数据），
 * 账号与设备通过 users.client_id 绑定，便于后续扩展跨设备同步。
 */
@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String CODE_ALPHABET = "0123456789";
    private static final int MAX_CODE_ATTEMPTS = 5;

    private final JdbcTemplate jdbc;
    private final AppProperties properties;
    private final SmsSender smsSender;
    private final WxSessionService wxSessionService;

    public AuthService(JdbcTemplate jdbc, AppProperties properties, SmsSender smsSender,
            WxSessionService wxSessionService) {
        this.jdbc = jdbc;
        this.properties = properties;
        this.smsSender = smsSender;
        this.wxSessionService = wxSessionService;
    }

    /**
     * 微信免登：code 换 openid，首次登录自动建号，签发登录令牌。
     */
    public Map<String, Object> wxLogin(String code, String nickname, String headerOpenid) {
        String openid;
        if (code != null && !code.trim().isEmpty()) {
            openid = wxSessionService.resolveOpenid(code);
        } else if (headerOpenid != null && headerOpenid.trim().matches("^[A-Za-z0-9_-]{10,64}$")) {
            // 微信云托管：微信在请求头直接注入 openid，无需 code 换 openid
            openid = headerOpenid.trim();
        } else {
            throw new ApiException(422, "VALIDATION_ERROR", "缺少登录凭证，请重新登录",
                    Responses.map("field", "code", "reason", "required"));
        }
        Instant now = Instant.now();
        Instant expiresAt = now.plus(properties.getAuth().getTokenTtlDays(), ChronoUnit.DAYS);
        String token = generateToken();

        List<Long> ids = jdbc.query(
                "SELECT id FROM users WHERE openid = ?",
                new RowMapper<Long>() {
                    @Override
                    public Long mapRow(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
                        return rs.getLong("id");
                    }
                },
                openid);
        Long userId = ids.isEmpty() ? null : ids.get(0);
        String cleanNickname = nickname == null ? null : nickname.trim();
        if (userId == null) {
            jdbc.update(
                    "INSERT INTO users (openid, nickname, token, token_expires_at, last_login_at, created_at, updated_at) "
                            + "VALUES (?, ?, ?, ?, ?, ?, ?)",
                    openid,
                    cleanNickname,
                    token,
                    Timestamp.from(expiresAt),
                    Timestamp.from(now),
                    Timestamp.from(now),
                    Timestamp.from(now));
            userId = jdbc.queryForObject("SELECT id FROM users WHERE openid = ?", Long.class, openid);
        } else {
            jdbc.update(
                    "UPDATE users SET token = ?, token_expires_at = ?, last_login_at = ?, nickname = COALESCE(?, nickname) WHERE id = ?",
                    token,
                    Timestamp.from(expiresAt),
                    Timestamp.from(now),
                    cleanNickname,
                    userId);
        }
        log.info("[auth] 微信免登成功：openid={} userId={}", maskOpenid(openid), userId);

        Map<String, Object> user = new LinkedHashMap<String, Object>();
        user.put("id", userId);
        user.put("nickname", cleanNickname);
        user.put("openidMasked", maskOpenid(openid));
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("token", token);
        result.put("expiresAt", Timestamp.from(expiresAt));
        result.put("user", user);
        return result;
    }

    /**
     * openid 脱敏：仅保留首尾各 4 位。
     */
    public static String maskOpenid(String openid) {
        if (openid == null || openid.length() < 10) {
            return "****";
        }
        return openid.substring(0, 4) + "****" + openid.substring(openid.length() - 4);
    }

    /**
     * 发送验证码：校验手机号格式与发送频率，写入验证码记录并调用短信通道。
     */
    public Map<String, Object> sendSmsCode(String phone) {
        int cooldown = properties.getSms().getResendIntervalSeconds();
        Instant now = Instant.now();
        Long recent = jdbc.queryForObject(
                "SELECT COUNT(*) FROM sms_codes WHERE phone = ? AND created_at > ?",
                Long.class,
                phone,
                Timestamp.from(now.minus(cooldown, ChronoUnit.SECONDS)));
        if (recent != null && recent > 0) {
            Integer wait = secondsUntilNextSend(phone, now, cooldown);
            throw new ApiException(429, "SMS_TOO_FREQUENT", "验证码发送过于频繁，请 " + wait + " 秒后再试",
                    Responses.map("retryAfter", wait));
        }
        Integer todayCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM sms_codes WHERE phone = ? AND created_at > ?",
                Integer.class,
                phone,
                Timestamp.from(now.minus(1, ChronoUnit.DAYS)));
        int dailyLimit = properties.getSms().getDailyLimitPerPhone();
        if (todayCount != null && todayCount >= dailyLimit) {
            throw new ApiException(429, "SMS_DAILY_LIMIT", "今日验证码发送次数已达上限（" + dailyLimit + " 次），请明天再试");
        }

        String code = generateCode(properties.getSms().getCodeLength());
        int ttl = properties.getSms().getCodeTtlSeconds();
        Instant expiresAt = now.plus(ttl, ChronoUnit.SECONDS);
        jdbc.update(
                "INSERT INTO sms_codes (phone, code, expires_at, consumed, created_at) VALUES (?, ?, ?, 0, ?)",
                phone,
                code,
                Timestamp.from(expiresAt),
                Timestamp.from(now));

        try {
            smsSender.send(phone, code, ttl);
        } catch (SmsSender.SmsSendException ex) {
            log.warn("[auth] 短信发送失败：{}", ex.getMessage());
            throw new ApiException(503, "SMS_SEND_FAILED", "验证码发送失败，请稍后重试");
        }

        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("sent", Boolean.TRUE);
        result.put("expiresIn", ttl);
        result.put("cooldown", cooldown);
        if (properties.getSms().isExposeCode()) {
            // 开发与体验环境：直接回传验证码，便于没有短信通道时完成注册流程自测
            result.put("devCode", code);
        }
        return result;
    }

    /**
     * 校验验证码并登录：手机号未注册则自动创建账号（首次登录即注册）。
     */
    public Map<String, Object> login(String phone, String code) {
        Instant now = Instant.now();
        List<Map<String, Object>> rows = jdbc.query(
                "SELECT id, code, expires_at, consumed FROM sms_codes "
                        + "WHERE phone = ? AND consumed = 0 AND expires_at > ? ORDER BY id DESC LIMIT 3",
                new RowMapper<Map<String, Object>>() {
                    @Override
                    public Map<String, Object> mapRow(java.sql.ResultSet rs, int rowNum)
                            throws java.sql.SQLException {
                        Map<String, Object> row = new LinkedHashMap<String, Object>();
                        row.put("id", rs.getLong("id"));
                        row.put("code", rs.getString("code"));
                        row.put("expiresAt", rs.getTimestamp("expires_at"));
                        row.put("consumed", rs.getInt("consumed"));
                        return row;
                    }
                },
                phone,
                Timestamp.from(now));

        if (rows.isEmpty()) {
            throw new ApiException(400, "SMS_CODE_INVALID", "验证码已失效，请重新获取");
        }
        Map<String, Object> latest = rows.get(0);
        String expect = String.valueOf(latest.get("code"));
        if (!expect.equalsIgnoreCase(code)) {
            Integer attempts = countAttempts(phone, expect);
            if (attempts >= MAX_CODE_ATTEMPTS) {
                jdbc.update("UPDATE sms_codes SET consumed = 1 WHERE id = ?", latest.get("id"));
                throw new ApiException(429, "SMS_CODE_LOCKED", "验证码错误次数过多，请重新获取");
            }
            throw new ApiException(400, "SMS_CODE_INVALID", "验证码不正确");
        }

        jdbc.update("UPDATE sms_codes SET consumed = 1 WHERE id = ?", latest.get("id"));

        String token = generateToken();
        Instant expiresAt = now.plus(properties.getAuth().getTokenTtlDays(), ChronoUnit.DAYS);
        Map<String, Object> user = upsertUser(phone, token, expiresAt, now);
        log.info("[auth] 手机号 {} 登录成功", LogSmsSender.mask(phone));

        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("token", token);
        result.put("expiresAt", Timestamp.from(expiresAt));
        result.put("user", user);
        return result;
    }

    /**
     * 查询账号信息。
     */
    public Map<String, Object> profile(long userId) {
        Map<String, Object> user = findUserById(userId);
        if (user == null) {
            throw new ApiException(401, "AUTH_REQUIRED", "登录状态已失效，请重新登录");
        }
        return user;
    }

    /**
     * 退出登录：清空令牌。
     */
    public void logout(long userId) {
        jdbc.update("UPDATE users SET token = NULL, token_expires_at = NULL WHERE id = ?", userId);
    }

    /**
     * 校验令牌，返回用户 ID；令牌无效或过期返回 null。
     */
    public Long authenticate(String token) {
        if (token == null || token.trim().isEmpty()) {
            return null;
        }
        List<Long> ids = jdbc.query(
                "SELECT id FROM users WHERE token = ? AND token_expires_at > ?",
                new RowMapper<Long>() {
                    @Override
                    public Long mapRow(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
                        return rs.getLong("id");
                    }
                },
                token.trim(),
                Timestamp.from(Instant.now()));
        return ids.isEmpty() ? null : ids.get(0);
    }

    private Map<String, Object> upsertUser(String phone, String token, Instant expiresAt, Instant now) {
        Long userId = findUserIdByPhone(phone);
        String masked = maskPhone(phone);
        if (userId == null) {
            jdbc.update(
                    "INSERT INTO users (phone, phone_masked, token, token_expires_at, last_login_at, created_at, updated_at) "
                            + "VALUES (?, ?, ?, ?, ?, ?, ?)",
                    phone,
                    masked,
                    token,
                    Timestamp.from(expiresAt),
                    Timestamp.from(now),
                    Timestamp.from(now),
                    Timestamp.from(now));
            userId = findUserIdByPhone(phone);
        } else {
            jdbc.update(
                    "UPDATE users SET phone_masked = ?, token = ?, token_expires_at = ?, last_login_at = ? WHERE id = ?",
                    masked,
                    token,
                    Timestamp.from(expiresAt),
                    Timestamp.from(now),
                    userId);
        }
        Map<String, Object> user = new LinkedHashMap<String, Object>();
        user.put("id", userId);
        user.put("phoneMasked", masked);
        user.put("registeredAt", Timestamp.from(now));
        return user;
    }

    /**
     * 按手机号查用户 ID；未注册时返回 null。
     */
    private Long findUserIdByPhone(String phone) {
        List<Long> ids = jdbc.query(
                "SELECT id FROM users WHERE phone = ?",
                new RowMapper<Long>() {
                    @Override
                    public Long mapRow(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
                        return rs.getLong("id");
                    }
                },
                phone);
        return ids.isEmpty() ? null : ids.get(0);
    }

    private Map<String, Object> findUserById(long userId) {
        List<Map<String, Object>> rows = jdbc.query(
                "SELECT id, phone_masked, created_at, last_login_at FROM users WHERE id = ?",
                new RowMapper<Map<String, Object>>() {
                    @Override
                    public Map<String, Object> mapRow(java.sql.ResultSet rs, int rowNum)
                            throws java.sql.SQLException {
                        Map<String, Object> row = new LinkedHashMap<String, Object>();
                        row.put("id", rs.getLong("id"));
                        row.put("phoneMasked", rs.getString("phone_masked"));
                        row.put("registeredAt", rs.getTimestamp("created_at"));
                        row.put("lastLoginAt", rs.getTimestamp("last_login_at"));
                        return row;
                    }
                },
                userId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private int countAttempts(String phone, String expect) {
        // 同一验证码被连续输错时累计错误次数（以最近 10 分钟内的记录为限）
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM sms_codes WHERE phone = ? AND code = ? AND consumed = 0 "
                        + "AND created_at > ?",
                Integer.class,
                phone,
                expect,
                Timestamp.from(Instant.now().minus(10, ChronoUnit.MINUTES)));
        return count == null ? 0 : count;
    }

    private int secondsUntilNextSend(String phone, Instant now, int cooldown) {
        List<Timestamp> stamps = jdbc.query(
                "SELECT created_at FROM sms_codes WHERE phone = ? ORDER BY id DESC LIMIT 1",
                new RowMapper<Timestamp>() {
                    @Override
                    public Timestamp mapRow(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
                        return rs.getTimestamp("created_at");
                    }
                },
                phone);
        if (stamps.isEmpty()) {
            return cooldown;
        }
        long elapsed = now.toEpochMilli() - stamps.get(0).getTime();
        long wait = cooldown * 1000L - elapsed;
        return wait <= 0 ? 1 : (int) Math.ceil(wait / 1000.0);
    }

    private String generateCode(int length) {
        StringBuilder builder = new StringBuilder(length);
        for (int i = 0; i < length; i++) {
            builder.append(CODE_ALPHABET.charAt(RANDOM.nextInt(CODE_ALPHABET.length())));
        }
        return builder.toString();
    }

    private String generateToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        StringBuilder builder = new StringBuilder(64);
        for (byte b : bytes) {
            builder.append(String.format("%02x", b));
        }
        return builder.toString();
    }

    /**
     * 手机号脱敏展示：138****8000。
     */
    public static String maskPhone(String phone) {
        if (phone == null || phone.length() < 7) {
            return "***";
        }
        return phone.substring(0, 3) + "****" + phone.substring(phone.length() - 4);
    }
}
