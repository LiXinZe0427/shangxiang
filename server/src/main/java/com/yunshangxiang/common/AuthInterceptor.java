package com.yunshangxiang.common;

import com.yunshangxiang.service.AuthService;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * 登录态校验：解析 Authorization: Bearer &lt;token&gt;，令牌无效或缺失时返回 401 AUTH_REQUIRED。
 * <p>
 * 白名单（不要求登录）：健康检查、预设角色列表、登录注册相关接口。
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

    public static final String USER_ID_ATTR = "userId";
    public static final String HEADER = "Authorization";
    private static final String BEARER = "Bearer ";

    private final AuthService authService;

    public AuthInterceptor(AuthService authService) {
        this.authService = authService;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        Long userId = authService.authenticate(extractToken(request.getHeader(HEADER)));
        if (userId == null) {
            throw new ApiException(401, "AUTH_REQUIRED", "请先登录后再操作");
        }
        request.setAttribute(USER_ID_ATTR, userId);
        return true;
    }

    /**
     * 从 Authorization 头中取出 Bearer 令牌。
     */
    public static String extractToken(String header) {
        if (header == null) {
            return null;
        }
        String value = header.trim();
        if (value.regionMatches(true, 0, BEARER, 0, BEARER.length())) {
            return value.substring(BEARER.length()).trim();
        }
        return null;
    }
}
