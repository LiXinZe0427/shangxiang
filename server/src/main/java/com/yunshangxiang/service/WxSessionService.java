package com.yunshangxiang.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yunshangxiang.common.ApiException;
import com.yunshangxiang.config.AppProperties;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 微信小程序免登：把 wx.login 拿到的 code 换成 openid。
 * <p>
 * 调用微信官方接口 {@code https://api.weixin.qq.com/sns/jscode2session}，
 * 需要小程序 AppID 与 AppSecret（AppSecret 只配置在服务端，绝不下发到客户端）。
 */
@Service
public class WxSessionService {

    private static final Logger log = LoggerFactory.getLogger(WxSessionService.class);
    private static final int TIMEOUT_MS = 8000;

    private final AppProperties properties;
    private final ObjectMapper mapper = new ObjectMapper();

    public WxSessionService(AppProperties properties) {
        this.properties = properties;
    }

    /**
     * 换取 openid；异常时抛出可读的业务错误。
     */
    public String resolveOpenid(String code) {
        if (code == null || code.trim().isEmpty()) {
            throw new ApiException(422, "VALIDATION_ERROR", "缺少登录凭证，请重新登录",
                    com.yunshangxiang.common.Responses.map("field", "code", "reason", "required"));
        }
        String appId = properties.getWx().getAppid();
        String secret = properties.getWx().getSecret();
        if (properties.getWx().isMock()) {
            // 测试模式：不调用微信接口，用 code 生成稳定标识
            return "mock_" + code.trim();
        }
        if (appId == null || appId.trim().isEmpty() || secret == null || secret.trim().isEmpty()) {
            throw new ApiException(503, "WX_CONFIG_MISSING", "微信登录未配置，请联系管理员");
        }
        String url = "https://api.weixin.qq.com/sns/jscode2session?appid=" + encode(appId.trim())
                + "&secret=" + encode(secret.trim())
                + "&js_code=" + encode(code.trim())
                + "&grant_type=authorization_code";
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setRequestProperty("Accept", "application/json");
            int status = connection.getResponseCode();
            InputStream stream = status >= 200 && status < 300
                    ? connection.getInputStream()
                    : connection.getErrorStream();
            if (stream == null) {
                throw new ApiException(502, "WX_LOGIN_FAILED", "微信登录服务暂时不可用，请稍后重试");
            }
            String body = readAll(stream);
            JsonNode json = mapper.readTree(body);
            if (json.hasNonNull("errcode")) {
                log.warn("[wx] jscode2session 返回错误：code={} msg={}", json.path("errcode").asText(),
                        json.path("errmsg").asText());
                throw new ApiException(401, "WX_LOGIN_FAILED", "微信登录失败，请重新进入小程序再试");
            }
            String openid = json.path("openid").asText(null);
            if (openid == null || openid.trim().isEmpty()) {
                throw new ApiException(401, "WX_LOGIN_FAILED", "微信登录失败，请重新进入小程序再试");
            }
            return openid.trim();
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("[wx] 调用 jscode2session 失败：{}", ex.getMessage());
            throw new ApiException(502, "WX_LOGIN_FAILED", "微信登录服务暂时不可用，请稍后重试");
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    private static String encode(String value) {
        try {
            return URLEncoder.encode(value, "UTF-8");
        } catch (Exception ex) {
            return value;
        }
    }

    private static String readAll(InputStream stream) throws Exception {
        java.io.ByteArrayOutputStream buffer = new java.io.ByteArrayOutputStream();
        byte[] chunk = new byte[4096];
        int read;
        while ((read = stream.read(chunk)) != -1) {
            buffer.write(chunk, 0, read);
        }
        return new String(buffer.toByteArray(), StandardCharsets.UTF_8);
    }
}
