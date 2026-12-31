package com.yunshangxiang.db;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.stereotype.Component;

/**
 * 数据库初始化命令：仅在 `--app.db.init=true` 时执行。
 * <p>
 * 全新库：建表（schema.sql）→ 写入角色与签文种子（seed.sql）。
 * 旧库升级：schema.sql 的 CREATE TABLE IF NOT EXISTS 不破坏旧表，再检查并补齐木鱼瞬时加速、
 * 燃尽时刻与求签方向等新增列。
 * 命令示例：
 * java -jar target/shangxiang-server.jar --app.db.init=true --spring.main.web-application-type=none
 */
@Component
@ConditionalOnProperty(name = "app.db.init", havingValue = "true")
public class DbInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DbInitializer.class);

    private final DataSource dataSource;

    public DbInitializer(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @Override
    public void run(ApplicationArguments args) throws Exception {
        try (Connection connection = dataSource.getConnection()) {
            connection.setAutoCommit(true);
            log.info("[db:init] 开始初始化数据库结构…");
            runScript(connection, "db/schema.sql");
            migrate(connection);
            runScript(connection, "db/seed.sql");

            long deityCount = queryCount(connection, "SELECT COUNT(*) FROM deities");
            long activeDeityCount = queryCount(connection, "SELECT COUNT(*) FROM deities WHERE is_active = 1");
            long slipCount = queryCount(connection, "SELECT COUNT(*) FROM fortune_slips WHERE is_active = 1");
            log.info("[db:init] 表结构已创建/更新，预设对象 {} 个（共 {} 条记录），幸运签 {} 支",
                    activeDeityCount, deityCount, slipCount);
            log.info("[db:init] 初始化完成");
        }
    }

    private void runScript(Connection connection, String classpathLocation) throws Exception {
        EncodedResource resource = new EncodedResource(new ClassPathResource(classpathLocation), StandardCharsets.UTF_8);
        ScriptUtils.executeSqlScript(connection, resource);
    }

    private void migrate(Connection connection) throws Exception {
        // 微信免登：openid / 昵称 / 头像
        if (!hasColumn(connection, "users", "openid")) {
            execute(connection, "ALTER TABLE users "
                    + "ADD COLUMN openid VARCHAR(64) DEFAULT NULL "
                    + "COMMENT '微信 openid（小程序免登标识）' AFTER id", "users.openid");
        }
        if (!hasColumn(connection, "users", "nickname")) {
            execute(connection, "ALTER TABLE users "
                    + "ADD COLUMN nickname VARCHAR(40) DEFAULT NULL "
                    + "COMMENT '用户昵称（用户自填，选填）' AFTER phone_masked", "users.nickname");
        }
        if (!hasColumn(connection, "users", "avatar_url")) {
            execute(connection, "ALTER TABLE users "
                    + "ADD COLUMN avatar_url VARCHAR(500) DEFAULT NULL "
                    + "COMMENT '用户头像地址（可选）' AFTER nickname", "users.avatar_url");
        }
        // 微信免登不再强制手机号：旧库的 phone / phone_masked 为 NOT NULL，需放开为可空
        if (!isNullable(connection, "users", "phone")) {
            execute(connection, "ALTER TABLE users "
                    + "MODIFY COLUMN phone VARCHAR(20) DEFAULT NULL "
                    + "COMMENT '注册手机号（备用登录方式）'", "users.phone 改为可空");
        }
        if (!isNullable(connection, "users", "phone_masked")) {
            execute(connection, "ALTER TABLE users "
                    + "MODIFY COLUMN phone_masked VARCHAR(20) DEFAULT NULL "
                    + "COMMENT '脱敏手机号，仅用于展示'", "users.phone_masked 改为可空");
        }
        if (!hasIndex(connection, "users", "uk_users_openid")) {
            execute(connection, "CREATE UNIQUE INDEX uk_users_openid ON users (openid)", "users.uk_users_openid");
        }
        if (!hasColumn(connection, "censers", "woodfish_taps")) {
            execute(connection, "ALTER TABLE censers "
                    + "ADD COLUMN woodfish_taps SMALLINT UNSIGNED NOT NULL DEFAULT 0 "
                    + "COMMENT '当前连续敲击次数（0-40）；停手超过活跃窗口后归零' "
                    + "AFTER burning_ends_at", "censers.woodfish_taps");
        }
        // 瞬时加速模型：以「剩余工作量」替代固定结束时刻，敲击仅在活跃窗口内按倍率扣减
        if (!hasColumn(connection, "censers", "remaining_ms")) {
            execute(connection, "ALTER TABLE censers "
                    + "ADD COLUMN remaining_ms INT UNSIGNED NOT NULL DEFAULT 0 "
                    + "COMMENT '剩余燃烧工作量（毫秒，按 1x 速率计）' AFTER burning_ends_at",
                    "censers.remaining_ms");
        }
        if (!hasColumn(connection, "censers", "last_settled_at")) {
            execute(connection, "ALTER TABLE censers "
                    + "ADD COLUMN last_settled_at DATETIME(3) DEFAULT NULL "
                    + "COMMENT '上次结算剩余工作量的时刻（UTC）' AFTER remaining_ms",
                    "censers.last_settled_at");
        }
        if (!hasColumn(connection, "censers", "last_knock_at")) {
            execute(connection, "ALTER TABLE censers "
                    + "ADD COLUMN last_knock_at DATETIME(3) DEFAULT NULL "
                    + "COMMENT '最近一次敲击时刻（UTC）；超过活跃窗口后倍率回落 1x' AFTER last_settled_at",
                    "censers.last_knock_at");
        }
        // 香灰累积：燃尽计数（0-50）与上次清理时刻
        if (!hasColumn(connection, "censers", "ash_count")) {
            execute(connection, "ALTER TABLE censers "
                    + "ADD COLUMN ash_count SMALLINT UNSIGNED NOT NULL DEFAULT 0 "
                    + "COMMENT '自上次清理以来燃尽的香数（0-50）' AFTER woodfish_taps",
                    "censers.ash_count");
        }
        if (!hasColumn(connection, "censers", "ash_cleaned_at")) {
            execute(connection, "ALTER TABLE censers "
                    + "ADD COLUMN ash_cleaned_at DATETIME(3) DEFAULT NULL "
                    + "COMMENT '上次清理香灰的时刻（UTC）' AFTER ash_count",
                    "censers.ash_cleaned_at");
        }
        if (!hasColumn(connection, "daily_fortunes", "direction")) {
            execute(connection, "ALTER TABLE daily_fortunes "
                    + "ADD COLUMN direction VARCHAR(20) NOT NULL DEFAULT '' "
                    + "COMMENT '求签方向 code' AFTER lucky_direction", "daily_fortunes.direction");
        }
        if (!hasColumn(connection, "daily_fortunes", "direction_label")) {
            execute(connection, "ALTER TABLE daily_fortunes "
                    + "ADD COLUMN direction_label VARCHAR(20) NOT NULL DEFAULT '' "
                    + "COMMENT '求签方向中文名快照' AFTER direction", "daily_fortunes.direction_label");
        }
        if (!hasColumn(connection, "offerings", "burn_finished_at")) {
            execute(connection, "ALTER TABLE offerings "
                    + "ADD COLUMN burn_finished_at DATETIME(3) DEFAULT NULL "
                    + "COMMENT '清香燃尽时刻（UTC）；求签资格要求当日该角色已有燃尽的香' AFTER wished_at",
                    "offerings.burn_finished_at");
        }
        // 旧库中的燃烧中记录补齐新字段：以 burning_ends_at - now 作为剩余工作量起点
        try (PreparedStatement statement = connection.prepareStatement(
                "UPDATE censers SET remaining_ms = GREATEST(0, TIMESTAMPDIFF(MICROSECOND, UTC_TIMESTAMP(3), burning_ends_at) / 1000), "
                        + "last_settled_at = UTC_TIMESTAMP(3) "
                        + "WHERE status = 'burning' AND remaining_ms = 0 AND burning_ends_at IS NOT NULL")) {
            int affected = statement.executeUpdate();
            if (affected > 0) {
                log.info("[db:init] 已回填 {} 条燃烧中记录的剩余工作量", affected);
            }
        }
        // 旧库中已结束的历史香：按当时香炉配置的燃烧时长补一个近似燃尽时刻；炉中燃烧的那炷留给结算逻辑写入。
        try (PreparedStatement statement = connection.prepareStatement(
                "UPDATE offerings o INNER JOIN censers c ON c.client_id = o.client_id "
                        + "SET o.burn_finished_at = DATE_ADD(o.offered_at, INTERVAL c.burn_duration_seconds SECOND) "
                        + "WHERE o.burn_finished_at IS NULL AND o.id <> COALESCE(c.current_offering_id, 0)")) {
            int affected = statement.executeUpdate();
            if (affected > 0) {
                log.info("[db:init] 已回填 {} 条历史祭拜记录的燃尽时刻", affected);
            }
        }
    }

    private void execute(Connection connection, String sql, String label) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
            statement.execute();
        }
        log.info("[db:init] 已迁移：{}", label);
    }

    private boolean isNullable(Connection connection, String table, String column) throws Exception {
        String sql = "SELECT IS_NULLABLE FROM information_schema.COLUMNS "
                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?";
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
            statement.setString(1, table);
            statement.setString(2, column);
            try (ResultSet rs = statement.executeQuery()) {
                return rs.next() && "YES".equalsIgnoreCase(rs.getString(1));
            }
        }
    }

    private boolean hasIndex(Connection connection, String table, String index) throws Exception {
        String sql = "SELECT COUNT(*) FROM information_schema.STATISTICS "
                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?";
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
            statement.setString(1, table);
            statement.setString(2, index);
            try (ResultSet rs = statement.executeQuery()) {
                return rs.next() && rs.getLong(1) > 0;
            }
        }
    }

    private boolean hasColumn(Connection connection, String table, String column) throws Exception {
        String sql = "SELECT COUNT(*) FROM information_schema.COLUMNS "
                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?";
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
            statement.setString(1, table);
            statement.setString(2, column);
            try (ResultSet rs = statement.executeQuery()) {
                return rs.next() && rs.getLong(1) > 0;
            }
        }
    }

    private long queryCount(Connection connection, String sql) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(sql);
             ResultSet rs = statement.executeQuery()) {
            return rs.next() ? rs.getLong(1) : 0L;
        }
    }
}
