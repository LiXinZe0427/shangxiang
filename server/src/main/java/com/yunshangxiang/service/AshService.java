package com.yunshangxiang.service;

import com.yunshangxiang.common.ApiException;
import com.yunshangxiang.common.TimeUtil;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 香灰累积：按「自上次清理以来燃尽的香数」(0-50) 驱动香炉与供桌的香灰表现。
 * - 1-9：香灰落在炉内，随次数增多；
 * - 10-49：炉内满，香灰开始落到供桌，随次数增多；
 * - 50：供桌铺满，锁定上香，必须清理后才能继续。
 * 燃尽由 CenserService 结算触发 increment()，清理由 clean() 归零，均在同一事务的行锁内完成。
 */
@Service
public class AshService {

    /** 香灰上限：达到后强制清理 */
    public static final int MAX_ASH = 50;
    /** 香灰开始落到供桌的燃尽次数（第 10 次燃尽起） */
    public static final int TABLE_THRESHOLD = 10;

    private final JdbcTemplate jdbc;

    public AshService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 供前端展示的香灰视图：级别 0-1，供桌级别 0-1，是否锁定、是否已满。 */
    public Map<String, Object> view(int count) {
        int n = Math.max(0, Math.min(MAX_ASH, count));
        double censerLevel;
        double tableLevel;
        if (n == 0) {
            censerLevel = 0d;
            tableLevel = 0d;
        } else if (n < TABLE_THRESHOLD) {
            censerLevel = n / (double) (TABLE_THRESHOLD - 1);
            tableLevel = 0d;
        } else {
            censerLevel = 1d;
            tableLevel = (n - TABLE_THRESHOLD + 1) / (double) (MAX_ASH - TABLE_THRESHOLD + 1);
        }
        boolean full = n >= MAX_ASH;
        String stage = n == 0 ? "empty"
                : (n < TABLE_THRESHOLD ? "in_censer" : (full ? "full" : "on_table"));
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("count", n);
        result.put("max", MAX_ASH);
        result.put("stage", stage);
        result.put("censerLevel", round(censerLevel));
        result.put("tableLevel", round(tableLevel));
        result.put("full", full);
        result.put("needClean", full);
        return result;
    }

    private static double round(double value) {
        return Math.round(value * 1000d) / 1000d;
    }

    /** 读取当前累计次数（调用方按需在事务内使用）。 */
    public int count(String clientId) {
        Integer value = jdbc.queryForObject(
                "SELECT ash_count FROM censers WHERE client_id = ?", Integer.class, clientId);
        return value == null ? 0 : value;
    }

    /**
     * 一炷香燃尽后累加香灰（调用方须持有香炉行锁并处于事务中）。
     * 已达上限时不再增加，避免溢出；返回累加后的次数。
     */
    public int incrementLocked(long censerId, String clientId) {
        jdbc.update("UPDATE censers SET ash_count = LEAST(?, ash_count + 1) WHERE id = ? AND client_id = ?",
                MAX_ASH, censerId, clientId);
        return count(clientId);
    }

    /** 上香前校验：香灰铺满时禁止上香。 */
    public void assertNotFull(String clientId, Map<String, Object> censerResponse) {
        int current = count(clientId);
        if (current >= MAX_ASH) {
            throw new ApiException(409, "ASH_FULL", "供桌香灰已满，请先清理香灰后再敬香",
                    censerResponse);
        }
    }

    /** 清理香灰：行锁内归零并记录清理时刻，返回清理后的香灰视图。 */
    @Transactional
    public Map<String, Object> clean(String clientId) {
        // 行锁串行化，避免与燃尽累加/上香并发
        List<Integer> rows = jdbc.query(
                "SELECT ash_count FROM censers WHERE client_id = ? FOR UPDATE",
                (rs, rowNum) -> rs.getInt("ash_count"), clientId);
        if (rows.isEmpty()) {
            throw new ApiException(404, "CENSER_NOT_FOUND", "尚未分配香炉，无法清理香灰");
        }
        Instant now = Instant.now();
        jdbc.update("UPDATE censers SET ash_count = 0, ash_cleaned_at = ? WHERE client_id = ?",
                TimeUtil.toUtcLocal(now), clientId);
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("ash", view(0));
        result.put("cleanedAt", TimeUtil.toIso(now));
        return result;
    }
}
