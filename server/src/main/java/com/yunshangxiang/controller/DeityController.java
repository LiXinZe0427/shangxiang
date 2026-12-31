package com.yunshangxiang.controller;

import com.yunshangxiang.common.Responses;
import com.yunshangxiang.service.DeityService;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/deities")
public class DeityController {

    private final DeityService deityService;

    public DeityController(DeityService deityService) {
        this.deityService = deityService;
    }

    @GetMapping
    public Map<String, Object> list() {
        return Responses.ok(Responses.map("items", deityService.listActive()));
    }
}
