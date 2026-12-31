package com.yunshangxiang.controller;

import com.yunshangxiang.common.ClientIdInterceptor;
import com.yunshangxiang.common.Responses;
import com.yunshangxiang.common.Validators;
import com.yunshangxiang.service.FortuneService;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/fortune")
public class FortuneController {

    private final FortuneService fortuneService;

    public FortuneController(FortuneService fortuneService) {
        this.fortuneService = fortuneService;
    }

    @GetMapping
    public Map<String, Object> overview(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId,
            @RequestParam(value = "deityId", required = false) String deityId) {
        long id = Validators.parseId(deityId, "祈福角色");
        return Responses.ok(fortuneService.getOverview(clientId, id));
    }

    @PostMapping("/draw")
    public ResponseEntity<Map<String, Object>> draw(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId,
            @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> drawBody = Validators.ensureBody(body);
        long deityId = Validators.parseId(drawBody.get("deityId"), "祈福角色");
        Map<String, Object> result = fortuneService.draw(clientId, deityId, drawBody.get("direction"));
        return ResponseEntity.status(HttpStatus.CREATED).body(Responses.ok(result));
    }

    @PostMapping("/claim")
    public Map<String, Object> claim(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId,
            @RequestBody(required = false) Map<String, Object> body) {
        long deityId = Validators.parseId(Validators.ensureBody(body).get("deityId"), "祈福角色");
        return Responses.ok(fortuneService.claim(clientId, deityId));
    }
}
