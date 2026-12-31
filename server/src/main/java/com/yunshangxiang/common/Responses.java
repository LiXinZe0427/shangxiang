package com.yunshangxiang.common;

import java.util.LinkedHashMap;
import java.util.Map;

public final class Responses {

    private Responses() {
    }

    public static Map<String, Object> ok(Object data) {
        Map<String, Object> body = new LinkedHashMap<String, Object>();
        body.put("ok", true);
        body.put("data", data);
        return body;
    }

    public static Map<String, Object> error(String code, String message, Object details) {
        Map<String, Object> error = new LinkedHashMap<String, Object>();
        error.put("code", code);
        error.put("message", message);
        if (details != null) {
            error.put("details", details);
        }
        Map<String, Object> body = new LinkedHashMap<String, Object>();
        body.put("ok", false);
        body.put("error", error);
        return body;
    }

    /**
     * 便捷构造有序 Map：Maps.of("k1", v1, "k2", v2)。
     */
    public static Map<String, Object> map(Object... keyValues) {
        if (keyValues.length % 2 != 0) {
            throw new IllegalArgumentException("keyValues 必须成对出现");
        }
        Map<String, Object> map = new LinkedHashMap<String, Object>();
        for (int i = 0; i < keyValues.length; i += 2) {
            map.put(String.valueOf(keyValues[i]), keyValues[i + 1]);
        }
        return map;
    }
}
