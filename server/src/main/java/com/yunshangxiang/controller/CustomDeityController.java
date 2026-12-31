package com.yunshangxiang.controller;

import com.yunshangxiang.common.ClientIdInterceptor;
import com.yunshangxiang.common.Responses;
import com.yunshangxiang.common.Validators;
import com.yunshangxiang.service.CustomDeityService;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/custom-deities")
public class CustomDeityController {

    private final CustomDeityService customDeityService;

    public CustomDeityController(CustomDeityService customDeityService) {
        this.customDeityService = customDeityService;
    }

    @GetMapping
    public Map<String, Object> list(@RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId) {
        return Responses.ok(Responses.map("items", customDeityService.list(clientId)));
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId,
            @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> item = customDeityService.create(clientId, body);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Responses.ok(Responses.map("item", item)));
    }

    @PutMapping("/{id}")
    public Map<String, Object> update(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId,
            @PathVariable("id") String idRaw,
            @RequestBody(required = false) Map<String, Object> body) {
        long id = Validators.parseId(idRaw, "祭拜对象");
        Map<String, Object> item = customDeityService.update(clientId, id, body);
        return Responses.ok(Responses.map("item", item));
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId,
            @PathVariable("id") String idRaw) {
        long id = Validators.parseId(idRaw, "祭拜对象");
        long deletedId = customDeityService.delete(clientId, id);
        return Responses.ok(Responses.map("id", deletedId));
    }
}
