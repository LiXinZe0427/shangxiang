package com.yunshangxiang.controller;

import com.yunshangxiang.common.Responses;
import com.yunshangxiang.common.TimeUtil;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class HealthController {

    private final JdbcTemplate jdbc;

    public HealthController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        try {
            jdbc.queryForObject("SELECT 1", Integer.class);
            Map<String, Object> data = new LinkedHashMap<String, Object>();
            data.put("status", "ok");
            data.put("database", "connected");
            data.put("time", TimeUtil.toIso(Instant.now()));
            return ResponseEntity.ok(Responses.ok(data));
        } catch (DataAccessException ex) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Responses.error("DATABASE_UNAVAILABLE", "数据库暂时无法连接，请稍后再试", null));
        }
    }
}
