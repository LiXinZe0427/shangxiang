package com.yunshangxiang.service;

import com.yunshangxiang.common.ApiException;
import com.yunshangxiang.common.TimeUtil;
import com.yunshangxiang.common.Validators;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CustomDeityService {

    private final JdbcTemplate jdbc;

    public CustomDeityService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static final String BASE_SELECT =
            "SELECT c.id, c.name, c.relation, c.birth_year, c.death_year, c.note, c.created_at, c.updated_at, "
                    + "(SELECT COUNT(*) FROM offerings o WHERE o.custom_deity_id = c.id AND o.client_id = c.client_id) "
                    + "AS offering_count FROM custom_deities c ";

    private static final RowMapper<Map<String, Object>> MAPPER = new RowMapper<Map<String, Object>>() {
        @Override
        public Map<String, Object> mapRow(ResultSet rs, int rowNum) throws SQLException {
            Map<String, Object> item = new java.util.LinkedHashMap<String, Object>();
            item.put("id", rs.getLong("id"));
            item.put("name", rs.getString("name"));
            item.put("relation", rs.getString("relation"));
            Object birth = rs.getObject("birth_year");
            item.put("birthYear", birth == null ? null : ((Number) birth).intValue());
            Object death = rs.getObject("death_year");
            item.put("deathYear", death == null ? null : ((Number) death).intValue());
            String note = rs.getString("note");
            item.put("note", note == null ? "" : note);
            item.put("offeringCount", rs.getLong("offering_count"));
            item.put("createdAt", TimeUtil.toIso(rs.getObject("created_at", java.time.LocalDateTime.class)));
            item.put("updatedAt", TimeUtil.toIso(rs.getObject("updated_at", java.time.LocalDateTime.class)));
            return item;
        }
    };

    public List<Map<String, Object>> list(String clientId) {
        return jdbc.query(BASE_SELECT + "WHERE c.client_id = ? ORDER BY c.created_at DESC, c.id DESC",
                MAPPER, clientId);
    }

    private Map<String, Object> findOwned(long id, String clientId) {
        List<Map<String, Object>> rows = jdbc.query(
                BASE_SELECT + "WHERE c.id = ? AND c.client_id = ? LIMIT 1", MAPPER, id, clientId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private ApiException notFound() {
        return new ApiException(404, "CUSTOM_DEITY_NOT_FOUND", "未找到这个祭拜对象，可能已被删除");
    }

    @Transactional
    public Map<String, Object> create(String clientId, Map<String, Object> body) {
        final Validators.CustomDeityInput input =
                Validators.validateCustomDeityInput(Validators.ensureBody(body));
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "INSERT INTO custom_deities (client_id, name, relation, birth_year, death_year, note) "
                            + "VALUES (?, ?, ?, ?, ?, ?)", Statement.RETURN_GENERATED_KEYS);
            ps.setString(1, clientId);
            ps.setString(2, input.getName());
            ps.setString(3, input.getRelation());
            if (input.getBirthYear() == null) {
                ps.setNull(4, Types.INTEGER);
            } else {
                ps.setInt(4, input.getBirthYear());
            }
            if (input.getDeathYear() == null) {
                ps.setNull(5, Types.INTEGER);
            } else {
                ps.setInt(5, input.getDeathYear());
            }
            if (input.getNote() == null) {
                ps.setNull(6, Types.VARCHAR);
            } else {
                ps.setString(6, input.getNote());
            }
            return ps;
        }, keyHolder);
        long id = keyHolder.getKey().longValue();
        return findOwned(id, clientId);
    }

    @Transactional
    public Map<String, Object> update(String clientId, long id, Map<String, Object> body) {
        final Validators.CustomDeityInput input =
                Validators.validateCustomDeityInput(Validators.ensureBody(body));
        if (findOwned(id, clientId) == null) {
            throw notFound();
        }
        jdbc.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                    "UPDATE custom_deities SET name = ?, relation = ?, birth_year = ?, death_year = ?, note = ? "
                            + "WHERE id = ? AND client_id = ?");
            ps.setString(1, input.getName());
            ps.setString(2, input.getRelation());
            if (input.getBirthYear() == null) {
                ps.setNull(3, Types.INTEGER);
            } else {
                ps.setInt(3, input.getBirthYear());
            }
            if (input.getDeathYear() == null) {
                ps.setNull(4, Types.INTEGER);
            } else {
                ps.setInt(4, input.getDeathYear());
            }
            if (input.getNote() == null) {
                ps.setNull(5, Types.VARCHAR);
            } else {
                ps.setString(5, input.getNote());
            }
            ps.setLong(6, id);
            ps.setString(7, clientId);
            return ps;
        });
        return findOwned(id, clientId);
    }

    @Transactional
    public long delete(String clientId, long id) {
        if (findOwned(id, clientId) == null) {
            throw notFound();
        }
        // offerings.custom_deity_id 与 censers.current_offering_id 外键 ON DELETE SET NULL，历史记录依靠快照保留
        jdbc.update("DELETE FROM custom_deities WHERE id = ? AND client_id = ?", id, clientId);
        return id;
    }
}
