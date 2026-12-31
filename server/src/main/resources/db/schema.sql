-- 香云柱数据库表结构（MySQL 8.0+ / MariaDB 10.6+）
-- 字符集统一 utf8mb4，时间统一按 UTC 写入。

CREATE TABLE IF NOT EXISTS deities (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  slug VARCHAR(40) NOT NULL COMMENT '稳定英文标识，供扩展与幂等初始化使用',
  name VARCHAR(40) NOT NULL COMMENT '祭拜对象名称',
  title VARCHAR(80) NOT NULL COMMENT '称号 / 简介短语',
  description VARCHAR(300) NOT NULL COMMENT '对象说明',
  blessing VARCHAR(120) NOT NULL COMMENT '祝祷语',
  category VARCHAR(30) NOT NULL DEFAULT '民俗信仰' COMMENT '分类',
  emblem VARCHAR(4) NOT NULL COMMENT '徽记单字',
  theme VARCHAR(20) NOT NULL DEFAULT 'amber' COMMENT '前端配色主题',
  tags VARCHAR(120) DEFAULT NULL COMMENT '标签，英文逗号分隔',
  sort_order INT NOT NULL DEFAULT 100 COMMENT '排序，越小越靠前',
  is_active TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否上架：1 上架 0 下架',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_deities_slug (slug),
  KEY idx_deities_active_sort (is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='预设祭拜对象';

CREATE TABLE IF NOT EXISTS custom_deities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  client_id VARCHAR(64) NOT NULL COMMENT '匿名设备标识，用于隔离不同用户的数据',
  name VARCHAR(20) NOT NULL COMMENT '姓名或称呼',
  relation VARCHAR(12) NOT NULL COMMENT '与用户的关系',
  birth_year SMALLINT UNSIGNED DEFAULT NULL COMMENT '出生年份（选填）',
  death_year SMALLINT UNSIGNED DEFAULT NULL COMMENT '逝世年份（选填）',
  note VARCHAR(120) DEFAULT NULL COMMENT '生平短句 / 备注（选填）',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_custom_client_time (client_id, created_at),
  CONSTRAINT chk_custom_years CHECK (
    (birth_year IS NULL OR (birth_year BETWEEN 1800 AND 2100)) AND
    (death_year IS NULL OR (death_year BETWEEN 1800 AND 2100)) AND
    (birth_year IS NULL OR death_year IS NULL OR death_year >= birth_year)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户自定义祭拜对象';

CREATE TABLE IF NOT EXISTS offerings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  client_id VARCHAR(64) NOT NULL COMMENT '匿名设备标识',
  target_type ENUM('preset', 'custom') NOT NULL COMMENT '对象类型：预设 / 自定义',
  deity_id INT UNSIGNED DEFAULT NULL COMMENT '预设对象 ID',
  custom_deity_id BIGINT UNSIGNED DEFAULT NULL COMMENT '自定义对象 ID',
  deity_name VARCHAR(40) NOT NULL COMMENT '敬香时的对象名称快照',
  deity_title VARCHAR(80) NOT NULL DEFAULT '' COMMENT '敬香时的称号 / 关系快照',
  emblem VARCHAR(4) NOT NULL COMMENT '敬香时的徽记快照',
  theme VARCHAR(20) NOT NULL DEFAULT 'ink' COMMENT '敬香时的主题快照',
  incense_count TINYINT UNSIGNED NOT NULL DEFAULT 3 COMMENT '敬香支数',
  status ENUM('offered', 'wished') NOT NULL DEFAULT 'offered' COMMENT '状态：已敬香 / 已祈愿',
  wish_content VARCHAR(200) DEFAULT NULL COMMENT '祈愿留言',
  wished_at DATETIME(3) DEFAULT NULL COMMENT '祈愿时间（UTC）',
  burn_finished_at DATETIME(3) DEFAULT NULL COMMENT '该记录对应的清香燃尽时刻（UTC）；求签资格要求当日该角色已有燃尽的香',
  offered_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '敬香时间（UTC）',
  PRIMARY KEY (id),
  KEY idx_offerings_client_time (client_id, offered_at, id),
  KEY idx_offerings_custom (custom_deity_id),
  KEY idx_offerings_deity (deity_id),
  KEY idx_offerings_deity_burn (client_id, deity_id, burn_finished_at),
  CONSTRAINT fk_offerings_deity FOREIGN KEY (deity_id) REFERENCES deities (id) ON DELETE SET NULL,
  CONSTRAINT fk_offerings_custom FOREIGN KEY (custom_deity_id) REFERENCES custom_deities (id) ON DELETE SET NULL,
  CONSTRAINT chk_offerings_incense CHECK (incense_count BETWEEN 1 AND 9)
  -- 说明：target_type 与两个外键的对应关系由应用层保证；自定义对象删除后 custom_deity_id 置空，记录依靠快照字段保留。
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='祭拜记录（保存对象快照，删除自定义对象后记录仍可读）';

CREATE TABLE IF NOT EXISTS censers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  client_id VARCHAR(64) NOT NULL COMMENT '匿名设备标识；每位用户初始分配合一尊香炉，唯一约束保证一人一炉',
  status ENUM('idle', 'burning') NOT NULL DEFAULT 'idle' COMMENT '香炉状态：idle 可用 / burning 燃烧中',
  current_offering_id BIGINT UNSIGNED DEFAULT NULL COMMENT '当前正在炉中燃烧的清香对应的祭拜记录',
  burn_duration_seconds INT UNSIGNED NOT NULL DEFAULT 1800 COMMENT '本次 / 下一炷香的真实燃烧时长（秒），默认 30 分钟',
  burning_started_at DATETIME(3) DEFAULT NULL COMMENT '本次燃烧开始时间（UTC），即上香时间',
  burning_ends_at DATETIME(3) DEFAULT NULL COMMENT '本次燃烧结束时间（UTC）= 定期按剩余工作量与当前倍率重算的预计结束时刻',
  remaining_ms INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '剩余燃烧工作量（毫秒，按 1× 速率计）；仅敲击活跃窗口内按倍率扣减',
  last_settled_at DATETIME(3) DEFAULT NULL COMMENT '上次结算剩余工作量的时刻（UTC）',
  last_knock_at DATETIME(3) DEFAULT NULL COMMENT '最近一次敲击时刻（UTC）；超过活跃窗口后倍率自动回落 1×',
  woodfish_taps SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '当前连续敲击次数（0-40）；停手超过活跃窗口后归零，不累积永久加速',
  ash_count SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '自上次清理以来燃尽的香数（0-50）；1-9 炉内积灰、10-49 香灰落到供桌、50 铺满强制清理',
  ash_cleaned_at DATETIME(3) DEFAULT NULL COMMENT '上次清理香灰的时刻（UTC）',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '香炉分配时间',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_censers_client (client_id),
  KEY idx_censers_status_end (status, burning_ends_at),
  KEY idx_censers_offering (current_offering_id),
  CONSTRAINT fk_censers_offering FOREIGN KEY (current_offering_id) REFERENCES offerings (id) ON DELETE SET NULL,
  CONSTRAINT chk_censers_burn CHECK (
    (status = 'idle' AND burning_started_at IS NULL AND burning_ends_at IS NULL) OR
    (status = 'burning' AND burning_started_at IS NOT NULL AND burning_ends_at IS NOT NULL
      AND burning_ends_at > burning_started_at AND burn_duration_seconds > 0)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户香炉（初始分配一尊；上香后进入燃烧中，燃尽自动恢复空闲后才能再次上香）';

CREATE TABLE IF NOT EXISTS fortune_slips (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  code VARCHAR(24) NOT NULL COMMENT '签文稳定标识，用于幂等种子与扩展',
  level VARCHAR(12) NOT NULL COMMENT '签级：上上签 / 上签 / 中吉签 / 小吉签',
  title VARCHAR(30) NOT NULL COMMENT '签题，如「云开月明」',
  poem VARCHAR(200) NOT NULL COMMENT '四句签诗，以竖线 | 分隔',
  interpretation VARCHAR(300) NOT NULL COMMENT '解签',
  advice VARCHAR(160) NOT NULL COMMENT '行事建议（宜 / 忌）',
  lucky_color VARCHAR(20) NOT NULL COMMENT '幸运色名称',
  lucky_color_hex CHAR(7) NOT NULL COMMENT '幸运色色值 #RRGGBB',
  lucky_number TINYINT UNSIGNED NOT NULL COMMENT '幸运数字 1-9',
  lucky_direction VARCHAR(12) NOT NULL COMMENT '幸运方位',
  weight SMALLINT UNSIGNED NOT NULL DEFAULT 10 COMMENT '抽取权重，越大越容易出现',
  sort_order INT NOT NULL DEFAULT 100 COMMENT '排序 / 展示顺序',
  is_active TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否在签筒中启用',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_fortune_slips_code (code),
  KEY idx_fortune_slips_active (is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='幸运签签文库（由种子维护，可增删签文）';

CREATE TABLE IF NOT EXISTS daily_fortunes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  client_id VARCHAR(64) NOT NULL COMMENT '账号 / 匿名设备标识',
  deity_id INT UNSIGNED NOT NULL COMMENT '角色 ID（仅预设祈福角色可抽签）',
  deity_name VARCHAR(40) NOT NULL COMMENT '抽签时的角色名称快照',
  fortune_day VARCHAR(10) NOT NULL COMMENT '北京时间自然日 YYYY-MM-DD（服务端计算，不信任客户端）',
  slip_id INT UNSIGNED NOT NULL COMMENT '签文 ID',
  slip_code VARCHAR(24) NOT NULL COMMENT '签文 code 快照',
  level VARCHAR(12) NOT NULL COMMENT '签级快照',
  title VARCHAR(30) NOT NULL COMMENT '签题快照',
  poem VARCHAR(200) NOT NULL COMMENT '签诗快照（| 分隔）',
  interpretation VARCHAR(300) NOT NULL COMMENT '解签快照',
  advice VARCHAR(160) NOT NULL COMMENT '建议快照',
  lucky_color VARCHAR(20) NOT NULL,
  lucky_color_hex CHAR(7) NOT NULL,
  lucky_number TINYINT UNSIGNED NOT NULL,
  lucky_direction VARCHAR(12) NOT NULL,
  direction VARCHAR(20) NOT NULL DEFAULT '' COMMENT '求签方向 code（love/career/...），抽签时用户所选',
  direction_label VARCHAR(20) NOT NULL DEFAULT '' COMMENT '求签方向中文名快照',
  claim_status ENUM('unclaimed', 'claimed') NOT NULL DEFAULT 'unclaimed' COMMENT '领取状态：待领取 / 已领取',
  drawn_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '抽签时间（UTC）',
  claimed_at DATETIME(3) DEFAULT NULL COMMENT '领取时间（UTC）',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_daily_fortunes_account_role_day (client_id, deity_id, fortune_day),
  KEY idx_daily_fortunes_deity (deity_id),
  KEY idx_daily_fortunes_slip (slip_id),
  KEY idx_daily_fortunes_client_day (client_id, fortune_day),
  CONSTRAINT fk_daily_fortunes_deity FOREIGN KEY (deity_id) REFERENCES deities (id) ON DELETE RESTRICT,
  CONSTRAINT fk_daily_fortunes_slip FOREIGN KEY (slip_id) REFERENCES fortune_slips (id) ON DELETE RESTRICT,
  CONSTRAINT chk_daily_fortunes_claim CHECK (
    (claim_status = 'unclaimed' AND claimed_at IS NULL) OR
    (claim_status = 'claimed' AND claimed_at IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='账号每日幸运签：按账号×角色×北京时间自然日唯一，抽签结果保存快照';

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  openid VARCHAR(64) DEFAULT NULL COMMENT '微信 openid（小程序免登标识）',
  phone VARCHAR(20) DEFAULT NULL COMMENT '注册手机号（备用登录方式）',
  phone_masked VARCHAR(20) DEFAULT NULL COMMENT '脱敏手机号，仅用于展示',
  nickname VARCHAR(40) DEFAULT NULL COMMENT '用户昵称（用户自填，选填）',
  avatar_url VARCHAR(500) DEFAULT NULL COMMENT '用户头像地址（可选）',
  token VARCHAR(64) DEFAULT NULL COMMENT '登录令牌；Authorization: Bearer <token>',
  token_expires_at DATETIME(3) DEFAULT NULL COMMENT '令牌过期时间（UTC）',
  last_login_at DATETIME(3) NOT NULL COMMENT '最近登录时间（UTC）',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '注册时间（UTC）',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_users_phone (phone),
  UNIQUE KEY uk_users_openid (openid),
  UNIQUE KEY uk_users_token (token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='小程序用户（微信 openid 免登 / 手机号备用登录）';

CREATE TABLE IF NOT EXISTS sms_codes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '主键',
  phone VARCHAR(20) NOT NULL COMMENT '接收手机号',
  code VARCHAR(10) NOT NULL COMMENT '验证码',
  expires_at DATETIME(3) NOT NULL COMMENT '过期时间（UTC）',
  consumed TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否已使用：1 已使用 / 0 未使用',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '发送时间（UTC）',
  PRIMARY KEY (id),
  KEY idx_sms_codes_phone (phone, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='短信验证码记录';
