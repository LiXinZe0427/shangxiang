package com.yunshangxiang.service;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 敲木鱼加速规则（服务端唯一权威）。
 *
 * 核心变化：加速只在「敲击活跃窗口」内有效，不累积永久加速。
 * - 连续敲击：每 10 次 +0.5×，最多 40 次 / 3.0×；
 * - 停手超过 ACTIVE_WINDOW_MS 后，连击归零、倍率立即回落 1.0×；
 * - 窗口内按当前倍率扣减剩余工作量，窗口外按 1× 扣减。
 */
public final class WoodfishRule {

    /** 敲击活跃窗口：距上次敲击不超过该时长时倍率生效，超时立即回落 1×。 */
    public static final long ACTIVE_WINDOW_MS = 1000L;

    public static final int TAPS_PER_STEP = 10;
    public static final double BASE_MULTIPLIER = 1.0;
    public static final double MULTIPLIER_STEP = 0.5;
    public static final double MAX_MULTIPLIER = 3.0;
    public static final int MAX_TAPS = 40;

    private WoodfishRule() {
    }

    public static int normalizeTaps(Object value) {
        if (value == null) {
            return 0;
        }
        int taps;
        if (value instanceof Number) {
            taps = ((Number) value).intValue();
        } else {
            try {
                taps = Integer.parseInt(String.valueOf(value));
            } catch (NumberFormatException ex) {
                taps = 0;
            }
        }
        if (taps <= 0) {
            return 0;
        }
        return Math.min(MAX_TAPS, taps);
    }

    private static int normalize(int taps) {
        if (taps <= 0) {
            return 0;
        }
        return Math.min(MAX_TAPS, taps);
    }

    public static double multiplierForTaps(int taps) {
        int normalized = normalize(taps);
        int steps = normalized / TAPS_PER_STEP;
        int maxSteps = (int) Math.round((MAX_MULTIPLIER - BASE_MULTIPLIER) / MULTIPLIER_STEP);
        double value = BASE_MULTIPLIER + Math.min(steps, maxSteps) * MULTIPLIER_STEP;
        return Math.round(value * 10.0) / 10.0;
    }

    /**
     * 下一次提升倍率所需的累计敲击次数（如 0→10、10→20）；已封顶返回 null。
     */
    public static Integer nextMultiplierAtTaps(int taps) {
        int normalized = normalize(taps);
        if (normalized >= MAX_TAPS) {
            return null;
        }
        return (normalized / TAPS_PER_STEP + 1) * TAPS_PER_STEP;
    }

    /**
     * 判断在下一次敲击时刻 nowMs 之前，连击是否仍处于活跃窗口内。
     * 超时返回 true 表示应当把连击归零（即时回落 1×）。
     */
    public static boolean isComboExpired(Long lastKnockAtMs, long nowMs) {
        return lastKnockAtMs == null || nowMs - lastKnockAtMs > ACTIVE_WINDOW_MS;
    }

    public static Map<String, Object> toMap() {
        Map<String, Object> map = new LinkedHashMap<String, Object>();
        map.put("activeWindowMs", ACTIVE_WINDOW_MS);
        map.put("tapsPerStep", TAPS_PER_STEP);
        map.put("multiplierStep", MULTIPLIER_STEP);
        map.put("baseMultiplier", BASE_MULTIPLIER);
        map.put("maxMultiplier", MAX_MULTIPLIER);
        map.put("maxTaps", MAX_TAPS);
        return map;
    }
}
