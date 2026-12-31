package com.yunshangxiang.service;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;

@Service
public class DeityService {

    private final JdbcTemplate jdbc;

    public DeityService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> listActive() {
        return jdbc.query(
                "SELECT id, slug, name, title, description, blessing, category, emblem, theme, tags, sort_order "
                        + "FROM deities WHERE is_active = 1 ORDER BY sort_order ASC, id ASC",
                new RowMapper<Map<String, Object>>() {
                    @Override
                    public Map<String, Object> mapRow(ResultSet rs, int rowNum) throws SQLException {
                        String tags = rs.getString("tags");
                        List<String> tagList = new ArrayList<String>();
                        if (tags != null && !tags.trim().isEmpty()) {
                            for (String tag : tags.split(",")) {
                                if (!tag.trim().isEmpty()) {
                                    tagList.add(tag.trim());
                                }
                            }
                        }
                        Map<String, Object> item = new LinkedHashMap<String, Object>();
                        item.put("id", rs.getLong("id"));
                        item.put("slug", rs.getString("slug"));
                        item.put("name", rs.getString("name"));
                        item.put("title", rs.getString("title"));
                        item.put("description", rs.getString("description"));
                        item.put("blessing", rs.getString("blessing"));
                        item.put("category", rs.getString("category"));
                        item.put("emblem", rs.getString("emblem"));
                        item.put("theme", rs.getString("theme"));
                        item.put("tags", tagList);
                        return item;
                    }
                });
    }
}
