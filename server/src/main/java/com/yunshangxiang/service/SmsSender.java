package com.yunshangxiang.service;

/**
 * 短信发送通道抽象。生产环境接入云短信服务时实现本接口并注册为 Spring Bean 即可，
 * 业务代码不感知具体服务商。
 */
public interface SmsSender {

    /**
     * 发送验证码短信。
     *
     * @param phone         接收手机号
     * @param code          验证码明文
     * @param ttlSeconds    验证码有效期（秒）
     * @throws SmsSendException 发送失败时抛出，由全局异常处理器转换为 5xx
     */
    void send(String phone, String code, int ttlSeconds);

    /**
     * 短信发送失败异常。
     */
    class SmsSendException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        public SmsSendException(String message) {
            super(message);
        }

        public SmsSendException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
