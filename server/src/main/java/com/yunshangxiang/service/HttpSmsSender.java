package com.yunshangxiang.service;

import com.yunshangxiang.config.AppProperties;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * 通用 HTTP 短信网关通道：把验证码以 JSON POST 到自建短信网关（或云短信代理服务）。
 * <p>
 * 请求体：{@code {"phone":"13800000000","code":"123456","ttlSeconds":300}}；
 * 网关返回 2xx 视为发送成功，否则按失败处理。
 */
@Component
@ConditionalOnProperty(name = "app.sms.provider", havingValue = "http")
public class HttpSmsSender implements SmsSender {

    private static final Logger log = LoggerFactory.getLogger(HttpSmsSender.class);
    private static final int TIMEOUT_MS = 8000;

    private final AppProperties properties;

    public HttpSmsSender(AppProperties properties) {
        this.properties = properties;
    }

    @Override
    public void send(String phone, String code, int ttlSeconds) {
        String endpoint = properties.getSms().getHttpEndpoint();
        if (endpoint == null || endpoint.trim().isEmpty()) {
            throw new SmsSendException("短信网关地址未配置");
        }
        String payload = "{\"phone\":\"" + phone + "\",\"code\":\"" + code + "\",\"ttlSeconds\":" + ttlSeconds + "}";
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(endpoint).openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            String token = properties.getSms().getHttpToken();
            if (token != null && !token.trim().isEmpty()) {
                connection.setRequestProperty("Authorization", "Bearer " + token.trim());
            }
            byte[] body = payload.getBytes(StandardCharsets.UTF_8);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body);
            }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) {
                throw new SmsSendException("短信网关返回状态码 " + status);
            }
            log.info("[sms] 验证码已提交至短信网关：手机号 {}", LogSmsSender.mask(phone));
        } catch (SmsSendException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new SmsSendException("调用短信网关失败：" + ex.getMessage(), ex);
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }
}
