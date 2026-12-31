package com.yunshangxiang.controller;

import com.yunshangxiang.common.ClientIdInterceptor;
import com.yunshangxiang.common.Responses;
import com.yunshangxiang.common.Validators;
import com.yunshangxiang.service.CenserService;
import com.yunshangxiang.service.OfferingService;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/offerings")
public class OfferingController {

    private final OfferingService offeringService;
    private final CenserService censerService;

    public OfferingController(OfferingService offeringService, CenserService censerService) {
        this.offeringService = offeringService;
        this.censerService = censerService;
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId,
            @RequestBody(required = false) Map<String, Object> body) {
        // 先校验再分配香炉：无效请求不应产生分配副作用；同时保证分配在业务事务之外自动提交
        Validators.validateOfferingInput(Validators.ensureBody(body));
        censerService.ensureAllocated(clientId);
        Map<String, Object> result = offeringService.createOffering(clientId, body);
        return ResponseEntity.status(HttpStatus.CREATED).body(Responses.ok(result));
    }

    @PostMapping("/{id}/wish")
    public Map<String, Object> wish(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId,
            @PathVariable("id") String idRaw,
            @RequestBody(required = false) Map<String, Object> body) {
        return Responses.ok(offeringService.submitWish(clientId, idRaw, body));
    }

    @GetMapping
    public Map<String, Object> list(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId,
            @RequestParam(value = "page", required = false) String page,
            @RequestParam(value = "pageSize", required = false) String pageSize,
            @RequestParam(value = "filter", required = false) String filter) {
        return Responses.ok(offeringService.listOfferings(clientId, page, pageSize, filter));
    }
}
