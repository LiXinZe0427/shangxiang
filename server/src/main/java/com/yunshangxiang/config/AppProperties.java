package com.yunshangxiang.config;

import javax.annotation.PostConstruct;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 业务配置。
 * <p>
 * 默认一炷香燃烧 1800 秒（30 分钟），可通过 INCENSE_BURN_SECONDS 覆盖；
 * 短信验证码通道默认写日志（log），生产环境请切换为 http 网关或实现 SmsSender 接入云短信。
 */
@ConfigurationProperties(prefix = "app")
public class AppProperties {

    private int incenseBurnSeconds = 1800;
    private final Sms sms = new Sms();
    private final Auth auth = new Auth();
    private final Wx wx = new Wx();

    public int getIncenseBurnSeconds() {
        return incenseBurnSeconds;
    }

    public void setIncenseBurnSeconds(int incenseBurnSeconds) {
        this.incenseBurnSeconds = incenseBurnSeconds;
    }

    public Sms getSms() {
        return sms;
    }

    public Auth getAuth() {
        return auth;
    }

    public Wx getWx() {
        return wx;
    }

    @PostConstruct
    public void validate() {
        if (incenseBurnSeconds < 1 || incenseBurnSeconds > 86400) {
            throw new IllegalStateException("app.incense-burn-seconds / INCENSE_BURN_SECONDS 必须在 1 至 86400 之间");
        }
        if (sms.getCodeLength() < 4 || sms.getCodeLength() > 8) {
            throw new IllegalStateException("app.sms.code-length 必须在 4 至 8 之间");
        }
        if (sms.getCodeTtlSeconds() < 60 || sms.getCodeTtlSeconds() > 1800) {
            throw new IllegalStateException("app.sms.code-ttl-seconds 必须在 60 至 1800 之间");
        }
        if (sms.getResendIntervalSeconds() < 10 || sms.getResendIntervalSeconds() > 600) {
            throw new IllegalStateException("app.sms.resend-interval-seconds 必须在 10 至 600 之间");
        }
        if (auth.getTokenTtlDays() < 1 || auth.getTokenTtlDays() > 3650) {
            throw new IllegalStateException("app.auth.token-ttl-days 必须在 1 至 3650 之间");
        }
    }

    /**
     * 短信验证码通道配置。
     */
    public static class Sms {
        /** 通道类型：log（写日志）/ http（自建短信网关）。 */
        private String provider = "log";
        /** http 通道的网关地址。 */
        private String httpEndpoint = "";
        /** http 通道的 Bearer 鉴权令牌。 */
        private String httpToken = "";
        /** 开发/体验环境把验证码直接回传给前端，便于无短信通道时自测。 */
        private boolean exposeCode = false;
        /** 验证码位数。 */
        private int codeLength = 6;
        /** 验证码有效期（秒）。 */
        private int codeTtlSeconds = 300;
        /** 同一手机号两次发送的最小间隔（秒）。 */
        private int resendIntervalSeconds = 60;
        /** 同一手机号每天最多发送次数。 */
        private int dailyLimitPerPhone = 10;

        public String getProvider() {
            return provider;
        }

        public void setProvider(String provider) {
            this.provider = provider;
        }

        public String getHttpEndpoint() {
            return httpEndpoint;
        }

        public void setHttpEndpoint(String httpEndpoint) {
            this.httpEndpoint = httpEndpoint;
        }

        public String getHttpToken() {
            return httpToken;
        }

        public void setHttpToken(String httpToken) {
            this.httpToken = httpToken;
        }

        public boolean isExposeCode() {
            return exposeCode;
        }

        public void setExposeCode(boolean exposeCode) {
            this.exposeCode = exposeCode;
        }

        public int getCodeLength() {
            return codeLength;
        }

        public void setCodeLength(int codeLength) {
            this.codeLength = codeLength;
        }

        public int getCodeTtlSeconds() {
            return codeTtlSeconds;
        }

        public void setCodeTtlSeconds(int codeTtlSeconds) {
            this.codeTtlSeconds = codeTtlSeconds;
        }

        public int getResendIntervalSeconds() {
            return resendIntervalSeconds;
        }

        public void setResendIntervalSeconds(int resendIntervalSeconds) {
            this.resendIntervalSeconds = resendIntervalSeconds;
        }

        public int getDailyLimitPerPhone() {
            return dailyLimitPerPhone;
        }

        public void setDailyLimitPerPhone(int dailyLimitPerPhone) {
            this.dailyLimitPerPhone = dailyLimitPerPhone;
        }
    }

    /**
     * 微信小程序配置：AppSecret 只允许配置在服务端。
     */
    public static class Wx {
        /** 小程序 AppID。 */
        private String appid = "";
        /** 小程序 AppSecret（严禁下发到客户端）。 */
        private String secret = "";
        /** 测试模式：跳过微信接口，用 code 生成稳定标识。 */
        private boolean mock = false;

        public String getAppid() {
            return appid;
        }

        public void setAppid(String appid) {
            this.appid = appid;
        }

        public String getSecret() {
            return secret;
        }

        public void setSecret(String secret) {
            this.secret = secret;
        }

        public boolean isMock() {
            return mock;
        }

        public void setMock(boolean mock) {
            this.mock = mock;
        }
    }

    /**
     * 登录态配置。
     */
    public static class Auth {
        /** 登录令牌有效期（天）。 */
        private int tokenTtlDays = 30;

        public int getTokenTtlDays() {
            return tokenTtlDays;
        }

        public void setTokenTtlDays(int tokenTtlDays) {
            this.tokenTtlDays = tokenTtlDays;
        }
    }
}
