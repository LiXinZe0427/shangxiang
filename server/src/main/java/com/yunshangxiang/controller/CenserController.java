package com.yunshangxiang.controller;

import com.yunshangxiang.common.ClientIdInterceptor;
import com.yunshangxiang.common.Responses;
import com.yunshangxiang.common.Validators;
import com.yunshangxiang.service.AshService;
import com.yunshangxiang.service.CenserService;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/censer")
public class CenserController {

    private final CenserService censerService;
    private final AshService ashService;

    public CenserController(CenserService censerService, AshService ashService) {
        this.censerService = censerService;
        this.ashService = ashService;
    }

    @GetMapping
    public Map<String, Object> get(@RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId) {
        censerService.ensureAllocated(clientId);
        return Responses.ok(censerService.getCenserState(clientId));
    }

    @PostMapping("/knock")
    public Map<String, Object> knock(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId,
            @RequestBody(required = false) Map<String, Object> body) {
        int count = Validators.validateKnockCount(Validators.ensureBody(body));
        censerService.ensureAllocated(clientId);
        return Responses.ok(censerService.knock(clientId, count));
    }

    /** 清理香灰：归零燃尽计数，清理后恢复上香能力。 */
    @PostMapping("/clean-ash")
    public Map<String, Object> cleanAsh(
            @RequestAttribute(ClientIdInterceptor.CLIENT_ID_ATTR) String clientId) {
        censerService.ensureAllocated(clientId);
        return Responses.ok(ashService.clean(clientId));
    }
}
