package com.yunshangxiang.service;

import com.yunshangxiang.common.ApiException;
import com.yunshangxiang.common.TimeUtil;
import com.yunshangxiang.config.AppProperties;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 香炉状态机：一人一炉、上香进入燃烧中、木鱼瞬时加速、燃尽惰性恢复、行锁串行化。
 *
 * 计时模型（剩余工作量 + 活跃窗口）：
 * - remaining_ms 保存按 1× 速率计的剩余燃烧工作量；
 * - 每次读/敲都在行锁内结算：窗口内按连击倍率扣减，窗口外按 1× 扣减；
 * - 停手超过 ACTIVE_WINDOW_MS，连击归零、倍率立即回落 1×，不累积永久加速；
 * - burning_ends_at 是「按当前倍率重算的预计结束时刻」，随倍率变化前后移动。
 */
@Service
public class CenserService {

    private final JdbcTemplate jdbc;
    private final AppProperties properties;
    private final AshService ashService;

    public CenserService(JdbcTemplate jdbc, AppProperties properties, AshService ashService) {
        this.jdbc = jdbc;
        this.properties = properties;
        this.ashService = ashService;
    }

    private static final RowMapper<CenserRow> CENSER_ROW_MAPPER = new RowMapper<CenserRow>() {
        @Override
        public CenserRow mapRow(ResultSet rs, int rowNum) throws SQLException {
            CenserRow row = new CenserRow();
            row.id = rs.getLong("id");
            row.status = rs.getString("status");
            Object current = rs.getObject("current_offering_id");
            row.currentOfferingId = current == null ? null : ((Number) current).longValue();
            row.burnDurationSeconds = rs.getInt("burn_duration_seconds");
            row.burningStartedAt = rs.getObject("burning_started_at", LocalDateTime.class);
            row.burningEndsAt = rs.getObject("burning_ends_at", LocalDateTime.class);
            row.remainingMs = rs.getLong("remaining_ms");
            row.lastSettledAt = rs.getObject("last_settled_at", LocalDateTime.class);
            row.lastKnockAt = rs.getObject("last_knock_at", LocalDateTime.class);
            row.woodfishTaps = rs.getInt("woodfish_taps");
            return row;
        }
    };

    private static final RowMapper<CenserViewRow> CENSER_VIEW_MAPPER = new RowMapper<CenserViewRow>() {
        @Override
        public CenserViewRow mapRow(ResultSet rs, int rowNum) throws SQLException {
            CenserViewRow row = new CenserViewRow();
            row.id = rs.getLong("id");
            row.status = rs.getString("status");
            Object current = rs.getObject("current_offering_id");
            row.currentOfferingId = current == null ? null : ((Number) current).longValue();
            row.burnDurationSeconds = rs.getInt("burn_duration_seconds");
            row.burningStartedAt = rs.getObject("burning_started_at", LocalDateTime.class);
            row.burningEndsAt = rs.getObject("burning_ends_at", LocalDateTime.class);
            row.remainingMs = rs.getLong("remaining_ms");
            row.lastSettledAt = rs.getObject("last_settled_at", LocalDateTime.class);
            row.lastKnockAt = rs.getObject("last_knock_at", LocalDateTime.class);
            row.woodfishTaps = rs.getInt("woodfish_taps");
            row.currentOfferingName = rs.getString("current_offering_name");
            row.currentOfferingEmblem = rs.getString("current_offering_emblem");
            row.currentOfferingTheme = rs.getString("current_offering_theme");
            return row;
        }
    };

    private static final String VIEW_SELECT =
            "SELECT c.id, c.status, c.current_offering_id, c.burn_duration_seconds, "
                    + "c.burning_started_at, c.burning_ends_at, c.remaining_ms, c.last_settled_at, "
                    + "c.last_knock_at, c.woodfish_taps, "
                    + "o.deity_name AS current_offering_name, "
                    + "o.emblem AS current_offering_emblem, "
                    + "o.theme AS current_offering_theme "
                    + "FROM censers c LEFT JOIN offerings o ON o.id = c.current_offering_id ";

    /**
     * 惰性分配香炉：在业务事务之外自动提交，避免并发首访时事务内 INSERT IGNORE 的锁升级死锁。
     */
    public void ensureAllocated(String clientId) {
        jdbc.update("INSERT IGNORE INTO censers (client_id, burn_duration_seconds) VALUES (?, ?)",
                clientId, properties.getIncenseBurnSeconds());
    }

    /**
     * 读取数据库 UTC 当前时间；连接会话时区已固定 UTC，LocalDateTime 即 UTC 墙上时间。
     */
    public Instant readDbNow() {
        return jdbc.queryForObject("SELECT UTC_TIMESTAMP(3)", (rs, rowNum) -> {
            LocalDateTime now = rs.getObject(1, LocalDateTime.class);
            return now.toInstant(java.time.ZoneOffset.UTC);
        });
    }

    private CenserRow lockCenser(String clientId) {
        List<CenserRow> rows = jdbc.query(
                "SELECT * FROM censers WHERE client_id = ? FOR UPDATE", CENSER_ROW_MAPPER, clientId);
        if (!rows.isEmpty()) {
            return rows.get(0);
        }
        jdbc.update("INSERT IGNORE INTO censers (client_id, burn_duration_seconds) VALUES (?, ?)",
                clientId, properties.getIncenseBurnSeconds());
        rows = jdbc.query("SELECT * FROM censers WHERE client_id = ? FOR UPDATE", CENSER_ROW_MAPPER, clientId);
        if (rows.isEmpty()) {
            throw new ApiException(500, "CENSER_ALLOCATE_FAILED", "香炉分配失败，请稍后再试");
        }
        return rows.get(0);
    }

    public CenserViewRow readCenserView(String clientId) {
        List<CenserViewRow> rows = jdbc.query(VIEW_SELECT + "WHERE c.client_id = ? LIMIT 1",
                CENSER_VIEW_MAPPER, clientId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /**
     * 结算剩余工作量：调用方须持有行锁且处于事务中。
     * 结算区间 [last_settled_at, now] 按活跃窗口切分：
     * - 窗口内部分按当前连击倍率扣减；
     * - 窗口外部分按 1× 扣减；
     * - 若 now 已越过窗口，连击归零、last_knock_at 清空（倍率即时回落）。
     */
    private void settle(CenserRow row, Instant now, String clientId) {
        if (!"burning".equals(row.status)) {
            return;
        }
        long nowMs = now.toEpochMilli();
        long settledMs = row.lastSettledAt == null
                ? nowMs : TimeUtil.fromUtcLocal(row.lastSettledAt).toEpochMilli();
        long elapsed = Math.max(0L, nowMs - settledMs);
        if (elapsed == 0L) {
            return;
        }

        long remaining = Math.max(0L, row.remainingMs);
        Long knockMs = row.lastKnockAt == null
                ? null : TimeUtil.fromUtcLocal(row.lastKnockAt).toEpochMilli();
        long windowEnd = knockMs == null ? Long.MIN_VALUE : knockMs + WoodfishRule.ACTIVE_WINDOW_MS;
        int taps = WoodfishRule.normalizeTaps(row.woodfishTaps);
        double multiplier = WoodfishRule.multiplierForTaps(taps);

        boolean expired = WoodfishRule.isComboExpired(knockMs, nowMs);
        long activeMs = 0L;
        if (windowEnd > settledMs) {
            activeMs = Math.min(nowMs, windowEnd) - settledMs;
            activeMs = Math.max(0L, Math.min(activeMs, elapsed));
        }
        long normalMs = elapsed - activeMs;
        remaining -= Math.round(activeMs * multiplier) + normalMs;

        if (remaining <= 0L) {
            // 燃尽：恢复空闲并清空连击；保留 current_offering_id 供记录快照与完成时刻使用
            jdbc.update("UPDATE censers SET status = 'idle', current_offering_id = NULL, "
                            + "burning_started_at = NULL, burning_ends_at = NULL, remaining_ms = 0, "
                            + "last_settled_at = NULL, last_knock_at = NULL, woodfish_taps = 0, "
                            + "burn_duration_seconds = ? WHERE id = ? AND status = 'burning'",
                    properties.getIncenseBurnSeconds(), row.id);
            if (row.currentOfferingId != null) {
                jdbc.update("UPDATE offerings SET burn_finished_at = ? WHERE id = ? AND burn_finished_at IS NULL",
                        TimeUtil.toUtcLocal(now), row.currentOfferingId);
            }
            // 一炷香燃尽，香灰 +1（同一事务、已持有香炉行锁）
            ashService.incrementLocked(row.id, clientId);
            row.status = "idle";
            row.remainingMs = 0L;
            row.woodfishTaps = 0;
            row.lastKnockAt = null;
            row.lastSettledAt = null;
            return;
        }

        int nextTaps = expired ? 0 : taps;
        LocalDateTime nextKnock = expired ? null : row.lastKnockAt;
        // 预计结束时刻：若当前仍在窗口内按倍率折算，否则按 1×
        // 以「毫秒工作量 / 倍率千分数」换算真实剩余毫秒；1× 对应 1000，而不是 1。
        long effectiveMultiplierMs = expired ? 1000L : Math.round(multiplier * 1000L);
        long projectedEndMs = nowMs + Math.round(remaining * 1000L / effectiveMultiplierMs);
        jdbc.update("UPDATE censers SET remaining_ms = ?, last_settled_at = ?, last_knock_at = ?, "
                        + "woodfish_taps = ?, burning_ends_at = ? WHERE id = ? AND status = 'burning'",
                remaining, TimeUtil.toUtcLocal(now), nextKnock, nextTaps,
                TimeUtil.toUtcLocal(Instant.ofEpochMilli(projectedEndMs)), row.id);
        row.remainingMs = remaining;
        row.lastSettledAt = TimeUtil.toUtcLocal(now);
        row.burningEndsAt = TimeUtil.toUtcLocal(Instant.ofEpochMilli(projectedEndMs));
        row.woodfishTaps = nextTaps;
        row.lastKnockAt = nextKnock;
    }

    /** 结算并重新读取视图（调用方须处于事务中）。 */
    private CenserViewRow settleAndRead(String clientId, CenserRow row, Instant now) {
        settle(row, now, clientId);
        return readCenserView(clientId);
    }

    /**
     * 空闲态同步最新燃烧时长配置；燃烧态由 settle 处理。
     */
    private CenserViewRow refreshCenser(String clientId, Instant now, CenserRow row) {
        if ("burning".equals(row.status)) {
            return settleAndRead(clientId, row, now);
        }
        if (row.burnDurationSeconds != properties.getIncenseBurnSeconds()) {
            jdbc.update("UPDATE censers SET burn_duration_seconds = ? WHERE id = ? AND status = 'idle'",
                    properties.getIncenseBurnSeconds(), row.id);
        }
        return readCenserView(clientId);
    }

    public Map<String, Object> mapCenser(CenserViewRow row, Instant now) {
        boolean isBurning = "burning".equals(row.status);
        long remainingMs = 0L;
        long remainingSeconds = 0L;
        int taps = 0;
        double multiplier = WoodfishRule.BASE_MULTIPLIER;
        boolean active = false;
        Long activeUntilMs = null;

        if (isBurning) {
            remainingMs = Math.max(0L, row.remainingMs);
            remainingSeconds = (remainingMs + 999L) / 1000L;
            Long knockMs = row.lastKnockAt == null
                    ? null : TimeUtil.fromUtcLocal(row.lastKnockAt).toEpochMilli();
            active = !WoodfishRule.isComboExpired(knockMs, now.toEpochMilli());
            taps = active ? WoodfishRule.normalizeTaps(row.woodfishTaps) : 0;
            multiplier = active ? WoodfishRule.multiplierForTaps(taps) : WoodfishRule.BASE_MULTIPLIER;
            if (active && knockMs != null) {
                activeUntilMs = knockMs + WoodfishRule.ACTIVE_WINDOW_MS;
            }
        }
        Integer nextAt = WoodfishRule.nextMultiplierAtTaps(taps);
        boolean capped = !isBurning || !active || nextAt == null;

        Map<String, Object> censer = new LinkedHashMap<String, Object>();
        censer.put("id", row.id);
        censer.put("status", isBurning ? "burning" : "idle");
        censer.put("burnDurationSeconds", properties.getIncenseBurnSeconds());
        censer.put("burningStartedAt", isBurning ? TimeUtil.toIso(row.burningStartedAt) : null);
        censer.put("burningEndsAt", isBurning ? TimeUtil.toIso(row.burningEndsAt) : null);
        censer.put("remainingSeconds", remainingSeconds);
        censer.put("remainingMs", remainingMs);
        censer.put("currentOfferingId", isBurning ? row.currentOfferingId : null);
        censer.put("currentOfferingName", isBurning && row.currentOfferingName != null ? row.currentOfferingName : "");
        censer.put("currentOfferingEmblem", isBurning && row.currentOfferingEmblem != null ? row.currentOfferingEmblem : "");
        censer.put("currentOfferingTheme",
                isBurning && row.currentOfferingTheme != null ? row.currentOfferingTheme : "ink");
        censer.put("woodfishTaps", taps);
        censer.put("burnSpeedMultiplier", multiplier);
        censer.put("knockActive", active);
        censer.put("knockActiveUntil", activeUntilMs == null ? null : TimeUtil.toIso(Instant.ofEpochMilli(activeUntilMs)));
        censer.put("woodfishMaxTaps", WoodfishRule.MAX_TAPS);
        censer.put("woodfishTapsToNext", isBurning && active && nextAt != null ? nextAt - taps : 0);
        censer.put("nextBurnSpeedMultiplier",
                isBurning && active && nextAt != null ? WoodfishRule.multiplierForTaps(nextAt) : null);
        censer.put("woodfishCapped", capped);
        return censer;
    }

    public Map<String, Object> buildCenserResponse(CenserViewRow view, Instant now, String clientId) {
        Map<String, Object> data = new LinkedHashMap<String, Object>();
        data.put("censer", mapCenser(view, now));
        data.put("ash", ashService.view(ashService.count(clientId)));
        data.put("serverTime", TimeUtil.toIso(now));
        data.put("woodfishRule", WoodfishRule.toMap());
        return data;
    }

    public ApiException burningError(CenserViewRow view, Instant now, String clientId) {
        return new ApiException(409, "CENSER_BURNING", "香炉中的清香尚未燃尽，请等香完全烧完后再敬下一炷",
                buildCenserResponse(view, now, clientId));
    }

    public ApiException idleError(CenserViewRow view, Instant now, String clientId) {
        return new ApiException(409, "CENSER_NOT_BURNING", "这一炷香已经燃尽，无需再敲木鱼",
                buildCenserResponse(view, now, clientId));
    }

    @Transactional
    public Map<String, Object> getCenserState(String clientId) {
        CenserRow locked = lockCenser(clientId);
        Instant now = readDbNow();
        CenserViewRow view = refreshCenser(clientId, now, locked);
        return buildCenserResponse(view, now, clientId);
    }

    /**
     * 敲木鱼：行锁内结算 → 校验燃烧中 → 连击窗口内累加（封顶 40）→ 记录 last_knock_at。
     * 不再永久折算结束时间；倍率只在后续活跃窗口的结算中生效。
     */
    @Transactional
    public Map<String, Object> knock(String clientId, int count) {
        CenserRow locked = lockCenser(clientId);
        Instant now = readDbNow();
        CenserViewRow view = settleAndRead(clientId, locked, now);
        Map<String, Object> current = mapCenser(view, now);
        if (!"burning".equals(current.get("status"))) {
            throw idleError(view, now, clientId);
        }

        int oldTaps = ((Number) current.get("woodfishTaps")).intValue();
        int allowed = Math.max(0, WoodfishRule.MAX_TAPS - oldTaps);
        int applied = Math.min(count, allowed);
        int newTaps = oldTaps + applied;
        double oldMultiplier = WoodfishRule.multiplierForTaps(oldTaps);
        double newMultiplier = WoodfishRule.multiplierForTaps(newTaps);

        if (applied > 0) {
            // 结算后视图已重算 burning_ends_at；敲击只刷新连击与最近敲击时刻，倍率随下次结算生效
            long remaining = view.remainingMs;
            long projectedEndMs = now.toEpochMilli() + Math.round(remaining * 1000L / Math.round(newMultiplier * 1000L));
            jdbc.update("UPDATE censers SET woodfish_taps = ?, last_knock_at = ?, last_settled_at = ?, "
                            + "burning_ends_at = ? WHERE id = ? AND client_id = ? AND status = 'burning'",
                    newTaps, TimeUtil.toUtcLocal(now), TimeUtil.toUtcLocal(now),
                    TimeUtil.toUtcLocal(Instant.ofEpochMilli(projectedEndMs)), locked.id, clientId);
        }

        CenserViewRow updated = readCenserView(clientId);
        Map<String, Object> result = buildCenserResponse(updated, now, clientId);
        result.put("appliedCount", applied);
        result.put("requestedCount", count);
        result.put("capped", applied < count);
        result.put("burnSpeedBefore", oldMultiplier);
        result.put("burnSpeedAfter", newMultiplier);
        result.put("nextMultiplierAtTaps", WoodfishRule.nextMultiplierAtTaps(newTaps));
        return result;
    }

    /**
     * 供上香事务复用：同一事务内锁香炉并完成到期恢复。调用方必须处于事务中。
     */
    public CenserSnapshot lockAndRefreshForUpdate(String clientId) {
        CenserRow locked = lockCenser(clientId);
        Instant now = readDbNow();
        CenserViewRow view = refreshCenser(clientId, now, locked);
        return new CenserSnapshot(locked, view, now);
    }

    public static final class CenserRow {
        public long id;
        public String clientId;
        public String status;
        public Long currentOfferingId;
        public int burnDurationSeconds;
        public LocalDateTime burningStartedAt;
        public LocalDateTime burningEndsAt;
        public long remainingMs;
        public LocalDateTime lastSettledAt;
        public LocalDateTime lastKnockAt;
        public int woodfishTaps;
    }

    public static final class CenserViewRow {
        public long id;
        public String status;
        public Long currentOfferingId;
        public int burnDurationSeconds;
        public LocalDateTime burningStartedAt;
        public LocalDateTime burningEndsAt;
        public long remainingMs;
        public LocalDateTime lastSettledAt;
        public LocalDateTime lastKnockAt;
        public int woodfishTaps;
        public String currentOfferingName;
        public String currentOfferingEmblem;
        public String currentOfferingTheme;
    }

    public static final class CenserSnapshot {
        public final CenserRow locked;
        public final CenserViewRow view;
        public final Instant now;

        public CenserSnapshot(CenserRow locked, CenserViewRow view, Instant now) {
            this.locked = locked;
            this.view = view;
            this.now = now;
        }
    }
}
