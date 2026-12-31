package com.yunshangxiang.service;

import com.yunshangxiang.common.ApiException;
import com.yunshangxiang.common.TimeUtil;
import java.security.SecureRandom;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 今日幸运签：按「账号 × 角色 × 北京时间自然日」记录；
 * 当日为该预设角色敬的香已燃尽后才可抽签，抽签前须选择求签方向；
 * 抽后待领取（unclaimed），领取后已领取（claimed，幂等）。
 */
@Service
public class FortuneService {

    /** 求签方向白名单：code -> 中文名（服务端权威，前端仅展示）。 */
    private static final Map<String, String> DIRECTIONS = new LinkedHashMap<String, String>();
    static {
        DIRECTIONS.put("love", "姻缘");
        DIRECTIONS.put("career", "事业");
        DIRECTIONS.put("peace", "平安");
        DIRECTIONS.put("wealth", "财运");
        DIRECTIONS.put("study", "学业");
        DIRECTIONS.put("family", "家宅");
    }

    private static final RowMapper<Map<String, Object>> FORTUNE_MAPPER = new RowMapper<Map<String, Object>>() {
        @Override
        public Map<String, Object> mapRow(ResultSet rs, int rowNum) throws SQLException {
            Map<String, Object> slip = new LinkedHashMap<String, Object>();
            slip.put("id", rs.getLong("slip_id"));
            slip.put("code", rs.getString("slip_code"));
            slip.put("level", rs.getString("level"));
            slip.put("title", rs.getString("title"));
            List<String> poem = new ArrayList<String>();
            String poemRaw = rs.getString("poem");
            if (poemRaw != null) {
                for (String line : poemRaw.split("\\|")) {
                    if (!line.isEmpty()) {
                        poem.add(line);
                    }
                }
            }
            slip.put("poem", poem);
            slip.put("interpretation", rs.getString("interpretation"));
            slip.put("advice", rs.getString("advice"));
            slip.put("luckyColor", rs.getString("lucky_color"));
            slip.put("luckyColorHex", rs.getString("lucky_color_hex"));
            slip.put("luckyNumber", rs.getInt("lucky_number"));
            slip.put("luckyDirection", rs.getString("lucky_direction"));

            Map<String, Object> fortune = new LinkedHashMap<String, Object>();
            fortune.put("id", rs.getLong("id"));
            fortune.put("deityId", rs.getLong("deity_id"));
            fortune.put("deityName", rs.getString("deity_name"));
            fortune.put("fortuneDate", rs.getString("fortune_day"));
            fortune.put("direction", rs.getString("direction"));
            fortune.put("directionLabel", rs.getString("direction_label"));
            fortune.put("claimStatus", rs.getString("claim_status"));
            fortune.put("drawnAt", TimeUtil.toIso(rs.getObject("drawn_at", LocalDateTime.class)));
            fortune.put("claimedAt", TimeUtil.toIso(rs.getObject("claimed_at", LocalDateTime.class)));
            fortune.put("slip", slip);
            return fortune;
        }
    };

    private final JdbcTemplate jdbc;
    private final CenserService censerService;
    private final SecureRandom random = new SecureRandom();

    public FortuneService(JdbcTemplate jdbc, CenserService censerService) {
        this.jdbc = jdbc;
        this.censerService = censerService;
    }

    private Map<String, Object> readActiveDeity(long deityId, boolean forUpdate) {
        String sql = "SELECT id, slug, name FROM deities WHERE id = ? AND is_active = 1 LIMIT 1"
                + (forUpdate ? " FOR UPDATE" : "");
        List<Map<String, Object>> rows = jdbc.query(sql, (rs, rowNum) -> {
            Map<String, Object> deity = new LinkedHashMap<String, Object>();
            deity.put("id", rs.getLong("id"));
            deity.put("slug", rs.getString("slug"));
            deity.put("name", rs.getString("name"));
            return deity;
        }, deityId);
        if (rows.isEmpty()) {
            throw new ApiException(404, "DEITY_NOT_FOUND", "未找到这位祈福角色，请返回列表重新选择");
        }
        return rows.get(0);
    }

    private long countTodayOfferings(String clientId, long deityId, TimeUtil.FortuneDay day) {
        Long count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM offerings WHERE client_id = ? AND target_type = 'preset' "
                        + "AND deity_id = ? AND offered_at >= ? AND offered_at < ?",
                Long.class, clientId, deityId,
                TimeUtil.toUtcLocal(day.getStartUtc()), TimeUtil.toUtcLocal(day.getEndUtc()));
        return count == null ? 0L : count;
    }

    /** 求签资格只认「当日该角色已有燃尽的香」，不认刚上香但仍在燃烧的记录。 */
    private long countTodayBurnedOfferings(String clientId, long deityId, TimeUtil.FortuneDay day) {
        Long count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM offerings WHERE client_id = ? AND target_type = 'preset' "
                        + "AND deity_id = ? AND burn_finished_at IS NOT NULL "
                        + "AND burn_finished_at >= ? AND burn_finished_at < ?",
                Long.class, clientId, deityId,
                TimeUtil.toUtcLocal(day.getStartUtc()), TimeUtil.toUtcLocal(day.getEndUtc()));
        return count == null ? 0L : count;
    }

    private static String normalizeDirection(Object raw) {
        if (raw == null) {
            return "";
        }
        String code = String.valueOf(raw).trim().toLowerCase();
        return DIRECTIONS.containsKey(code) ? code : "";
    }

    private static String directionLabel(String code) {
        String label = DIRECTIONS.get(code);
        return label == null ? "" : label;
    }

    private static List<Map<String, Object>> directionOptions() {
        List<Map<String, Object>> options = new ArrayList<Map<String, Object>>();
        for (Map.Entry<String, String> entry : DIRECTIONS.entrySet()) {
            Map<String, Object> option = new LinkedHashMap<String, Object>();
            option.put("code", entry.getKey());
            option.put("label", entry.getValue());
            options.add(option);
        }
        return options;
    }

    private Map<String, Object> readDailyRecord(String clientId, long deityId, String fortuneDay, boolean forUpdate) {
        String sql = "SELECT * FROM daily_fortunes WHERE client_id = ? AND deity_id = ? AND fortune_day = ? LIMIT 1"
                + (forUpdate ? " FOR UPDATE" : "");
        List<Map<String, Object>> rows = jdbc.query(sql, FORTUNE_MAPPER, clientId, deityId, fortuneDay);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private Map<String, Object> readDailyById(long id) {
        List<Map<String, Object>> rows = jdbc.query("SELECT * FROM daily_fortunes WHERE id = ? LIMIT 1",
                FORTUNE_MAPPER, id);
        return rows.isEmpty() ? null : rows.get(0);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> buildStatePayload(Map<String, Object> deity, TimeUtil.FortuneDay day, Instant now,
                                                  boolean hasOfferedToday, long offeringCountToday,
                                                  boolean hasBurnedToday, long burnedTodayCount,
                                                  String censerStatus, Map<String, Object> record) {
        String state;
        if (record != null) {
            String claimStatus = (String) record.get("claimStatus");
            state = "claimed".equals(claimStatus) ? "claimed" : "unclaimed";
        } else {
            state = hasBurnedToday ? "available" : "not_eligible";
        }
        Map<String, Object> data = new LinkedHashMap<String, Object>();
        data.put("deityId", ((Number) deity.get("id")).longValue());
        data.put("deitySlug", deity.get("slug"));
        data.put("deityName", deity.get("name"));
        data.put("fortuneDate", day.getDay());
        data.put("serverTime", TimeUtil.toIso(now));
        data.put("hasOfferedToday", hasOfferedToday);
        data.put("offeringCountToday", offeringCountToday);
        data.put("hasBurnedToday", hasBurnedToday);
        data.put("burnedTodayCount", burnedTodayCount);
        data.put("censerStatus", censerStatus);
        data.put("directions", directionOptions());
        data.put("state", state);
        data.put("eligible", "available".equals(state));
        data.put("canDraw", "available".equals(state));
        data.put("canClaim", "unclaimed".equals(state));
        data.put("fortune", record);
        return data;
    }

    @Transactional
    public Map<String, Object> getOverview(String clientId, long deityId) {
        // 与香炉读取共用结算：若香已到时燃尽，先写入 burn_finished_at，再判断今日求签资格。
        CenserService.CenserSnapshot censer = censerService.lockAndRefreshForUpdate(clientId);
        Instant now = censer.now;
        TimeUtil.FortuneDay day = TimeUtil.shanghaiDay(now);
        Map<String, Object> deity = readActiveDeity(deityId, false);
        long count = countTodayOfferings(clientId, deityId, day);
        long burned = countTodayBurnedOfferings(clientId, deityId, day);
        Map<String, Object> record = readDailyRecord(clientId, deityId, day.getDay(), false);
        String censerStatus = censer.view == null ? "idle" : censer.view.status;
        return buildStatePayload(deity, day, now, count > 0, count, burned > 0, burned, censerStatus, record);
    }

    @Transactional
    public Map<String, Object> draw(String clientId, long deityId, Object directionRaw) {
        String direction = normalizeDirection(directionRaw);
        if (direction.isEmpty()) {
            throw new ApiException(422, "INVALID_DIRECTION", "请先选择求签方向",
                    mapOf("field", "direction", "reason", "required", "directions", directionOptions()));
        }
        // 先结算香炉：香已燃尽但尚未被任何接口结算时，这里也会补写 burn_finished_at。
        CenserService.CenserSnapshot censer = censerService.lockAndRefreshForUpdate(clientId);
        Instant now = censer.now;
        TimeUtil.FortuneDay day = TimeUtil.shanghaiDay(now);
        // 锁定角色行：同一角色的并发抽签串行化（含同一账号双击），再由唯一键兜底。
        // 锁顺序与 OfferingService 保持一致：香炉 → 角色，避免死锁。
        Map<String, Object> deity = readActiveDeity(deityId, true);
        long burnedTodayCount = countTodayBurnedOfferings(clientId, deityId, day);
        if (burnedTodayCount <= 0) {
            String censerStatus = censer.view == null ? "idle" : censer.view.status;
            throw new ApiException(409, "FORTUNE_NOT_ELIGIBLE",
                    "这一炷香燃尽后才可求签，请静候清香燃尽",
                    mapOf("deityId", deityId, "fortuneDate", day.getDay(),
                            "hasBurnedToday", false, "censerStatus", censerStatus, "state", "not_eligible"));
        }
        Map<String, Object> existing = readDailyRecord(clientId, deityId, day.getDay(), true);
        if (existing != null) {
            throw new ApiException(409, "FORTUNE_ALREADY_DRAWN",
                    "今日已为这位角色抽过幸运签，明日再来",
                    mapOf("state", existing.get("claimStatus"), "fortune", existing,
                            "fortuneDate", day.getDay()));
        }

        List<SlipRow> slips = jdbc.query(
                "SELECT * FROM fortune_slips WHERE is_active = 1 ORDER BY sort_order ASC, id ASC",
                new RowMapper<SlipRow>() {
                    @Override
                    public SlipRow mapRow(ResultSet rs, int rowNum) throws SQLException {
                        SlipRow slip = new SlipRow();
                        slip.id = rs.getLong("id");
                        slip.code = rs.getString("code");
                        slip.level = rs.getString("level");
                        slip.title = rs.getString("title");
                        slip.poem = rs.getString("poem");
                        slip.interpretation = rs.getString("interpretation");
                        slip.advice = rs.getString("advice");
                        slip.luckyColor = rs.getString("lucky_color");
                        slip.luckyColorHex = rs.getString("lucky_color_hex");
                        slip.luckyNumber = rs.getInt("lucky_number");
                        slip.luckyDirection = rs.getString("lucky_direction");
                        int weight = rs.getInt("weight");
                        slip.weight = Math.max(1, weight);
                        return slip;
                    }
                });
        if (slips.isEmpty()) {
            throw new ApiException(503, "FORTUNE_POOL_EMPTY", "签筒暂未备好，请稍后再试");
        }
        int totalWeight = 0;
        for (SlipRow slip : slips) {
            totalWeight += slip.weight;
        }
        int roll = random.nextInt(totalWeight);
        SlipRow chosen = slips.get(slips.size() - 1);
        for (SlipRow slip : slips) {
            roll -= slip.weight;
            if (roll < 0) {
                chosen = slip;
                break;
            }
        }

        final SlipRow picked = chosen;
        final String deityName = (String) deity.get("name");
        final String directionLabel = directionLabel(direction);
        final LocalDateTime drawnAt = TimeUtil.toUtcLocal(now);
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO daily_fortunes (client_id, deity_id, deity_name, fortune_day, slip_id, slip_code, "
                            + "level, title, poem, interpretation, advice, lucky_color, lucky_color_hex, "
                            + "lucky_number, lucky_direction, direction, direction_label, claim_status, drawn_at) "
                            + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unclaimed', ?)",
                    Statement.RETURN_GENERATED_KEYS);
            ps.setString(1, clientId);
            ps.setLong(2, deityId);
            ps.setString(3, deityName);
            ps.setString(4, day.getDay());
            ps.setLong(5, picked.id);
            ps.setString(6, picked.code);
            ps.setString(7, picked.level);
            ps.setString(8, picked.title);
            ps.setString(9, picked.poem);
            ps.setString(10, picked.interpretation);
            ps.setString(11, picked.advice);
            ps.setString(12, picked.luckyColor);
            ps.setString(13, picked.luckyColorHex);
            ps.setInt(14, picked.luckyNumber);
            ps.setString(15, picked.luckyDirection);
            ps.setString(16, direction);
            ps.setString(17, directionLabel);
            ps.setObject(18, drawnAt);
            return ps;
        }, keyHolder);
        long dailyId = keyHolder.getKey().longValue();
        Map<String, Object> record = readDailyById(dailyId);

        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("state", "unclaimed");
        result.put("fortuneDate", day.getDay());
        result.put("serverTime", TimeUtil.toIso(now));
        result.put("direction", direction);
        result.put("directionLabel", directionLabel);
        result.put("canClaim", true);
        result.put("alreadyDrawn", false);
        result.put("fortune", record);
        return result;
    }

    @Transactional
    public Map<String, Object> claim(String clientId, long deityId) {
        Instant now = censerService.readDbNow();
        TimeUtil.FortuneDay day = TimeUtil.shanghaiDay(now);
        readActiveDeity(deityId, false);
        Map<String, Object> record = readDailyRecord(clientId, deityId, day.getDay(), true);
        if (record == null) {
            throw new ApiException(409, "FORTUNE_NOT_DRAWN", "今日尚未抽取幸运签，请先等香燃尽并选择方向抽签");
        }
        boolean alreadyClaimed = "claimed".equals(record.get("claimStatus"));
        if (!alreadyClaimed) {
            jdbc.update("UPDATE daily_fortunes SET claim_status = 'claimed', claimed_at = ? "
                            + "WHERE id = ? AND claim_status = 'unclaimed'",
                    TimeUtil.toUtcLocal(now), ((Number) record.get("id")).longValue());
            record = readDailyById(((Number) record.get("id")).longValue());
        }
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("state", "claimed");
        result.put("fortuneDate", day.getDay());
        result.put("serverTime", TimeUtil.toIso(now));
        result.put("canClaim", false);
        result.put("alreadyClaimed", alreadyClaimed);
        result.put("fortune", record);
        return result;
    }

    private static Map<String, Object> mapOf(Object... kv) {
        Map<String, Object> map = new LinkedHashMap<String, Object>();
        for (int i = 0; i < kv.length; i += 2) {
            map.put(String.valueOf(kv[i]), kv[i + 1]);
        }
        return map;
    }

    private static final class SlipRow {
        long id;
        String code;
        String level;
        String title;
        String poem;
        String interpretation;
        String advice;
        String luckyColor;
        String luckyColorHex;
        int luckyNumber;
        String luckyDirection;
        int weight;
    }
}
