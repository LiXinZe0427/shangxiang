package com.yunshangxiang.common;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import javax.servlet.FilterChain;
import javax.servlet.ServletException;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 与既有契约一致：JSON 请求体上限 32KB，超出返回 413 PAYLOAD_TOO_LARGE。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class PayloadLimitFilter extends OncePerRequestFilter {

    private static final long MAX_BODY_BYTES = 32L * 1024L;
    private final ObjectMapper objectMapper;

    public PayloadLimitFilter(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("X-Frame-Options", "DENY");
        response.setHeader("Referrer-Policy", "no-referrer");
        long length = request.getContentLengthLong();
        String path = request.getRequestURI();
        if (path != null && path.startsWith(request.getContextPath() + "/api/") && length > MAX_BODY_BYTES) {
            response.setStatus(413);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write(objectMapper.writeValueAsString(
                    Responses.error("PAYLOAD_TOO_LARGE", "请求内容过大", null)));
            return;
        }
        filterChain.doFilter(request, response);
    }
}
