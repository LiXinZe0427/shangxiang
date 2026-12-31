package com.yunshangxiang.service;

import static com.yunshangxiang.common.Responses.map;

import com.yunshangxiang.common.ApiException;
import com.yunshangxiang.common.TimeUtil;
import com.yunshangxiang.common.Validators;
import com.yunshangxiang.config.AppProperties;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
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

@Service
public class OfferingService {

    private static final String COLUMNS = "id, target_type, deity_id, custom_deity_id, deity_name, deity_title, "
            + "emblem, theme, incense_count, status, wish_content, wished_at, burn_finished_at, offered_at";

    private static final RowMapper<Map<String, Object>> OFFERING_MAPPER = new RowMapper<Map<String, Object>>() {
        @Override
        public Map<String, Object> mapRow(ResultSet rs, int rowNum) throws SQLException {
            Object deity = rs.getObject("deity_id");
            Object custom = rs.getObject("custom_deity_id");
            Long targetId = null;
            if (deity != null) {
                targetId = ((Number) deity).longValue();
            }
            if (custom != null) {
                targetId = ((Number) custom).longValue();
            }
            String deityTitle = rs.getString("deity_title");
            String wish = rs.getString("wish_content");
            Map<String, Object> item = new LinkedHashMap<String, Object>();
            item.put("id", rs.getLong("id"));
            item.put("targetType", rs.getString("target_type"));
            item.put("targetId", targetId);
            item.put("deityName", rs.getString("deity_name"));
            item.put("deityTitle", deityTitle == null ? "" : deityTitle);
            item.put("emblem", rs.getString("emblem"));
            item.put("theme", rs.getString("theme"));
            item.put("incenseCount", rs.getInt("incense_count"));
            item.put("status", rs.getString("status"));
            item.put("wishContent", wish == null ? "" : wish);
            item.put("wishedAt", TimeUtil.toIso(rs.getObject("wished_at", LocalDateTime.class)));
            item.put("burnFinishedAt", TimeUtil.toIso(rs.getObject("burn_finished_at", LocalDateTime.class)));
            item.put("offeredAt", TimeUtil.toIso(rs.getObject("offered_at", LocalDateTime.class)));
            return item;
        }
    };

    private final JdbcTemplate jdbc;
    private final AppProperties properties;
    private final CenserService censerService;
    private final AshService ashService;

    public OfferingService(JdbcTemplate jdbc, AppProperties properties, CenserService censerService,
                           AshService ashService) {
        this.jdbc = jdbc;
        this.properties = properties;
        this.censerService = censerService;
        this.ashService = ashService;
    }

    private Map<String, Object> findOffering(long id, String clientId) {
        List<Map<String, Object>> rows = jdbc.query(
                "SELECT " + COLUMNS + " FROM offerings WHERE id = ? AND client_id = ?",
                OFFERING_MAPPER, id, clientId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    /**
     * 上香：事务内锁香炉 -> 校验空闲（燃烧中 409 CENSER_BURNING）-> 写记录 -> 香炉进入燃烧中并归零木鱼次数。
     */
    @Transactional
    public Map<String, Object> createOffering(String clientId, Map<String, Object> body) {
        final Validators.OfferingInput input =
                Validators.validateOfferingInput(Validators.ensureBody(body));
        CenserService.CenserSnapshot snapshot = censerService.lockAndRefreshForUpdate(clientId);
        Instant now = snapshot.now;
        Map<String, Object> censerNow = censerService.mapCenser(snapshot.view, now);
        if ("burning".equals(censerNow.get("status"))) {
            throw censerService.burningError(snapshot.view, now, clientId);
        }
        // 香灰铺满（50 次）时禁止上香，必须先清理
        ashService.assertNotFull(clientId, censerService.buildCenserResponse(snapshot.view, now, clientId));

        Long deityId = null;
        Long customDeityId = null;
        String name;
        String title;
        String emblem;
        String theme;
        if ("preset".equals(input.getTargetType())) {
            List<Map<String, Object>> rows = jdbc.query(
                    "SELECT id, name, title, emblem, theme FROM deities WHERE id = ? AND is_active = 1 LIMIT 1",
                    (rs, rowNum) -> {
                        Map<String, Object> deity = new LinkedHashMap<String, Object>();
                        deity.put("id", rs.getLong("id"));
                        deity.put("name", rs.getString("name"));
                        deity.put("title", rs.getString("title"));
                        deity.put("emblem", rs.getString("emblem"));
                        deity.put("theme", rs.getString("theme"));
                        return deity;
                    }, input.getTargetId());
            if (rows.isEmpty()) {
                throw new ApiException(404, "DEITY_NOT_FOUND", "未找到这个祭拜对象，请返回列表重新选择");
            }
            Map<String, Object> deity = rows.get(0);
            deityId = (Long) deity.get("id");
            name = (String) deity.get("name");
            title = (String) deity.get("title");
            emblem = (String) deity.get("emblem");
            theme = (String) deity.get("theme");
        } else {
            List<Map<String, Object>> rows = jdbc.query(
                    "SELECT id, name, relation FROM custom_deities WHERE id = ? AND client_id = ? LIMIT 1",
                    (rs, rowNum) -> {
                        Map<String, Object> custom = new LinkedHashMap<String, Object>();
                        custom.put("id", rs.getLong("id"));
                        custom.put("name", rs.getString("name"));
                        custom.put("relation", rs.getString("relation"));
                        return custom;
                    }, input.getTargetId(), clientId);
            if (rows.isEmpty()) {
                throw new ApiException(404, "CUSTOM_DEITY_NOT_FOUND", "未找到这个祭拜对象，可能已被删除");
            }
            Map<String, Object> custom = rows.get(0);
            customDeityId = (Long) custom.get("id");
            name = (String) custom.get("name");
            title = (String) custom.get("relation");
            emblem = name.codePointCount(0, name.length()) > 0
                    ? new String(Character.toChars(name.codePointAt(0))) : "念";
            theme = "ink";
        }

        final Long deityIdValue = deityId;
        final Long customDeityIdValue = customDeityId;
        final String deityNameValue = name;
        final String deityTitleValue = title;
        final String emblemValue = emblem;
        final String themeValue = theme;
        final int incenseCount = input.getIncenseCount();
        final LocalDateTime startedAt = TimeUtil.toUtcLocal(now);
        final LocalDateTime endsAt = TimeUtil.toUtcLocal(now.plusSeconds(properties.getIncenseBurnSeconds()));

        final String wishContent = input.getWishContent();
        final LocalDateTime wishedAt = wishContent == null ? null : startedAt;
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO offerings (client_id, target_type, deity_id, custom_deity_id, deity_name, "
                            + "deity_title, emblem, theme, incense_count, status, wish_content, wished_at, offered_at) "
                            + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    Statement.RETURN_GENERATED_KEYS);
            ps.setString(1, clientId);
            ps.setString(2, input.getTargetType());
            if (deityIdValue == null) {
                ps.setNull(3, Types.INTEGER);
            } else {
                ps.setLong(3, deityIdValue);
            }
            if (customDeityIdValue == null) {
                ps.setNull(4, Types.BIGINT);
            } else {
                ps.setLong(4, customDeityIdValue);
            }
            ps.setString(5, deityNameValue);
            ps.setString(6, deityTitleValue);
            ps.setString(7, emblemValue);
            ps.setString(8, themeValue);
            ps.setInt(9, incenseCount);
            ps.setString(10, wishContent == null ? "offered" : "wished");
            ps.setString(11, wishContent);
            ps.setObject(12, wishedAt);
            ps.setObject(13, startedAt);
            return ps;
        }, keyHolder);

        long offeringId = keyHolder.getKey().longValue();
        jdbc.update("UPDATE censers SET status = 'burning', current_offering_id = ?, burn_duration_seconds = ?, "
                        + "burning_started_at = ?, burning_ends_at = ?, remaining_ms = ?, last_settled_at = ?, "
                        + "last_knock_at = NULL, woodfish_taps = 0 WHERE id = ?",
                offeringId, properties.getIncenseBurnSeconds(), startedAt, endsAt,
                (long) properties.getIncenseBurnSeconds() * 1000L, startedAt, snapshot.locked.id);

        Map<String, Object> item = findOffering(offeringId, clientId);
        CenserService.CenserViewRow view = censerService.readCenserView(clientId);
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("item", item);
        result.putAll(censerService.buildCenserResponse(view, now, clientId));
        return result;
    }

    /**
     * 祈愿：行锁当前记录，同一炷香只允许写入一次祈愿；燃烧中仍可祈愿。
     */
    @Transactional
    public Map<String, Object> submitWish(String clientId, Object offeringIdRaw, Map<String, Object> body) {
        long id = Validators.parseId(offeringIdRaw, "祭拜记录");
        String content = Validators.validateWishInput(Validators.ensureBody(body));
        Instant now = censerService.readDbNow();

        List<Map<String, Object>> rows = jdbc.query(
                "SELECT " + COLUMNS + " FROM offerings WHERE id = ? AND client_id = ? FOR UPDATE",
                OFFERING_MAPPER, id, clientId);
        if (rows.isEmpty()) {
            throw new ApiException(404, "OFFERING_NOT_FOUND", "未找到这条祭拜记录");
        }
        Object existing = rows.get(0).get("wishContent");
        if (existing != null && !String.valueOf(existing).isEmpty()) {
            throw new ApiException(409, "WISH_ALREADY_SET", "这一炷香已完成祈愿，可再敬一炷香留下新的心愿");
        }
        jdbc.update("UPDATE offerings SET wish_content = ?, status = 'wished', wished_at = ? "
                        + "WHERE id = ? AND client_id = ?",
                content, TimeUtil.toUtcLocal(now), id, clientId);
        Map<String, Object> item = findOffering(id, clientId);
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("item", item);
        return result;
    }

    public Map<String, Object> listOfferings(String clientId, String pageRaw, String pageSizeRaw, String filterRaw) {
        Validators.ListQuery query = Validators.parseListQuery(pageRaw, pageSizeRaw, filterRaw);
        StringBuilder where = new StringBuilder("client_id = ?");
        List<Object> params = new ArrayList<Object>();
        params.add(clientId);
        if ("wish".equals(query.getFilter())) {
            where.append(" AND wish_content IS NOT NULL");
        } else if ("nowish".equals(query.getFilter())) {
            where.append(" AND wish_content IS NULL");
        }

        long total = jdbc.queryForObject(
                "SELECT COUNT(*) FROM offerings WHERE " + where, Long.class, params.toArray());

        Map<String, Object> stats = jdbc.queryForObject(
                "SELECT COUNT(*) AS offering_count, "
                        + "COALESCE(SUM(CASE WHEN wish_content IS NOT NULL THEN 1 ELSE 0 END), 0) AS wish_count "
                        + "FROM offerings WHERE client_id = ?",
                (rs, rowNum) -> {
                    Map<String, Object> value = new LinkedHashMap<String, Object>();
                    value.put("offeringCount", rs.getLong("offering_count"));
                    value.put("wishCount", rs.getLong("wish_count"));
                    return value;
                }, clientId);

        long offset = (long) (query.getPage() - 1) * query.getPageSize();
        List<Object> listParams = new ArrayList<Object>(params);
        listParams.add(query.getPageSize());
        listParams.add(offset);
        List<Map<String, Object>> items = jdbc.query(
                "SELECT " + COLUMNS + " FROM offerings WHERE " + where
                        + " ORDER BY offered_at DESC, id DESC LIMIT ? OFFSET ?",
                OFFERING_MAPPER, listParams.toArray());

        long totalPages = total == 0 ? 0L : (total + query.getPageSize() - 1) / query.getPageSize();
        Map<String, Object> pagination = new LinkedHashMap<String, Object>();
        pagination.put("page", query.getPage());
        pagination.put("pageSize", query.getPageSize());
        pagination.put("total", total);
        pagination.put("totalPages", totalPages);
        pagination.put("hasMore", offset + items.size() < total);

        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("items", items);
        result.put("pagination", pagination);
        result.put("stats", stats);
        return result;
    }
}
