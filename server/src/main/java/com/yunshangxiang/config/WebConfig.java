package com.yunshangxiang.config;

import com.yunshangxiang.common.AuthInterceptor;
import com.yunshangxiang.common.ClientIdInterceptor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final ClientIdInterceptor clientIdInterceptor;
    private final AuthInterceptor authInterceptor;

    public WebConfig(ClientIdInterceptor clientIdInterceptor, AuthInterceptor authInterceptor) {
        this.clientIdInterceptor = clientIdInterceptor;
        this.authInterceptor = authInterceptor;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(clientIdInterceptor)
                .addPathPatterns("/api/**")
                .excludePathPatterns("/api/health", "/api/deities");
        // 登录态校验：除健康检查、预设角色列表与登录注册接口外，其余接口一律要求有效令牌
        registry.addInterceptor(authInterceptor)
                .addPathPatterns("/api/**")
                .excludePathPatterns("/api/health", "/api/deities",
                        "/api/auth/sms-code", "/api/auth/login", "/api/auth/wx-login");
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOrigins("*")
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("*")
                .maxAge(3600);
    }
}
