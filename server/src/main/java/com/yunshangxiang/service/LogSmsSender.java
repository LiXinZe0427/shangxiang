package com.yunshangxiang.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * 默认短信通道：把验证码写入服务端日志，用于本地开发、内网演示与自测。
 * <p>
 * 生产环境请配置 {@code app.sms.provider=http} 并提供短信网关地址，或实现 {@link SmsSender}
 * 接入云短信服务；未接入真实通道时日志通道仍可完成注册流程，但用户需从服务端日志取码。
 */
@Component
@ConditionalOnProperty(name = "app.sms.provider", havingValue = "log", matchIfMissing = true)
public class LogSmsSender implements SmsSender {

    private static final Logger log = LoggerFactory.getLogger(LogSmsSender.class);

    @Override
    public void send(String phone, String code, int ttlSeconds) {
        log.info("[sms] 验证码已生成：手机号 {}，验证码 {}，{} 秒内有效", mask(phone), code, ttlSeconds);
    }

    /**
     * 日志中的手机号脱敏，仅保留前 3 位与后 4 位。
     */
    static String mask(String phone) {
        if (phone == null || phone.length() < 7) {
            return "***";
        }
        return phone.substring(0, 3) + "****" + phone.substring(phone.length() - 4);
    }
}
