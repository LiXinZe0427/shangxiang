package com.yunshangxiang.controller;

import com.yunshangxiang.common.AuthInterceptor;
import com.yunshangxiang.common.Responses;
import com.yunshangxiang.common.Validators;
import com.yunshangxiang.service.AuthService;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 手机号注册登录接口。
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    /**
     * 发送短信验证码。
     */
    @PostMapping("/sms-code")
    public Map<String, Object> sendSmsCode(@RequestBody(required = false) Map<String, Object> body) {
        String phone = Validators.requirePhone(body == null ? null : body.get("phone"));
        return Responses.ok(authService.sendSmsCode(phone));
    }

    /**
     * 验证码登录：手机号未注册时自动创建账号。
     */
    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody(required = false) Map<String, Object> body) {
        String phone = Validators.requirePhone(body == null ? null : body.get("phone"));
        String code = Validators.requireSmsCode(body == null ? null : body.get("code"));
        return Responses.ok(authService.login(phone, code));
    }

    /**
     * 微信免登：wx.login 的 code 换 openid 并签发令牌。
     */
    @PostMapping("/wx-login")
    public Map<String, Object> wxLogin(
            @RequestHeader(value = "X-WX-OPENID", required = false) String headerOpenid,
            @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> payload = body == null ? new java.util.LinkedHashMap<String, Object>() : body;
        Object code = payload.get("code");
        Object nickname = payload.get("nickname");
        return Responses.ok(authService.wxLogin(
                code == null ? null : String.valueOf(code),
                nickname == null ? null : String.valueOf(nickname),
                headerOpenid));
    }

    /**
     * 当前登录账号信息。
     */
    @GetMapping("/profile")
    public Map<String, Object> profile(@RequestAttribute(AuthInterceptor.USER_ID_ATTR) Long userId) {
        return Responses.ok(authService.profile(userId));
    }

    /**
     * 退出登录。
     */
    @PostMapping("/logout")
    public Map<String, Object> logout(@RequestAttribute(AuthInterceptor.USER_ID_ATTR) Long userId) {
        authService.logout(userId);
        return Responses.ok(Responses.map("loggedOut", Boolean.TRUE));
    }
}
