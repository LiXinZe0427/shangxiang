package com.yunshangxiang.common;

import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * 校验 X-Client-Id，并把通过校验的设备标识放入 request attribute，供 Controller 读取。
 */
@Component
public class ClientIdInterceptor implements HandlerInterceptor {

    public static final String CLIENT_ID_ATTR = "clientId";
    public static final String HEADER = "X-Client-Id";

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        String clientId = Validators.requireClientId(request.getHeader(HEADER));
        request.setAttribute(CLIENT_ID_ATTR, clientId);
        return true;
    }
}
