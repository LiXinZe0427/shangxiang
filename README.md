# 香云柱 · 电子上香小程序

一款面向手机端的庄重、简洁的线上祈福小程序：为 **财神、福禄寿三星、观音菩萨、关圣帝君、妈祖、土地公** 六位祈福角色分别设计独立插画形象、角色介绍与专属主题的电子香炉交互区；支持为已故亲友添加自定义纪念对象。用户完成 **弹窗写祈愿 → 点香 → 上香**（祈愿随上香一并保存，可暂不留言），上香后香炉进入真实时长（默认 30 分钟）的燃烧中状态；**持续敲木鱼** 期间燃烧加速，停手立即回落 1×，不累积永久加速。**香燃尽后** 才开放求签入口，选择求签方向（姻缘 / 事业 / 财运 / 健康 / 学业 / 出行）后抽取 **今日幸运签**（待领取 → 已领取）。

- 小程序端：原生微信小程序（WXML / WXSS / JS），无第三方 UI 框架
- 服务端：**Java 8（1.8）+ Spring Boot 2.7.18 + Spring MVC + JdbcTemplate + MySQL Connector/J 8**，Maven 构建，MySQL 8.0+（兼容 MariaDB 10.6+）；不使用 ORM
- 后台管理：**RuoYi 4.8.1（Java 8 兼容版）**，`admin-server/` 独立工程，Spring Boot + MyBatis + Shiro + Thymeleaf，与小程序 API 共用同一个 MySQL 库，提供用户、角色、菜单、上香角色管理与日志审计
- 数据归属：匿名设备标识 `X-Client-Id` 隔离不同账号的数据，无需登录即可体验
- 角色资产：6 张 640×420 原创写实工笔重彩插画（`miniprogram/assets/roles/*.jpg`，合计约 415KB），首页 / 角色选择 / 香炉页统一使用；每个角色对应七套主题色中的一套，香炉场景底色随角色主题变化
- 视觉基调：宣纸米白 `#f4efe6` + 墨绿 `#1f3f38` + 古铜金 `#b89558`，宋体标题、印章式徽记、CSS 绘制的香炉 / 木鱼 / 签筒，保持肃穆与克制

> 线上祭拜是文化表达与情感寄托，请理性看待；幸运签为文化娱乐内容，不构成任何现实决策依据。

---

## 一、页面结构

`miniprogram/app.json` 注册 5 个页面；首页 / 祭拜 / 记录为原生 tabBar（纯文字标签），自定义对象页与香炉页为二级页。

| 页面 | 路由 | 主要内容 | 状态与交互 |
|---|---|---|---|
| 首页 | `pages/index/index` | 墨绿首屏、我的香火统计、常用祭拜对象横滑（角色插画 + 印章徽记 + 分类 + 称号 + 祝祷语）、近日心愿、三步流程 | 下拉刷新；骨架屏；错误重试；点击角色插画卡携带 `slug` 直达香炉 |
| 祭拜对象选择 | `pages/deities/deities` | 预设对象 / 我的对象切换、本地搜索；预设双列卡片显示角色插画、印章、名称、称号、祝祷语、标签 | 搜索空态；无自定义对象空态；自定义对象编辑 / 二次确认删除；从自定义页返回自动定位「我的对象」 |
| 自定义对象 | `pages/custom/custom` | 纪念牌实时预览、姓名或称呼、关系九宫格、生卒年份、生平短句（120 字） | 新建 / 编辑；字段级校验；年份先后校验；底部固定「仅保存 / 保存并去敬香」 |
| 电子香炉（祈福台） | `pages/altar/altar` | ①**角色专属区**：3D 视差场景（背景光晕层 / 角色插画层 / 香炉层，随手指倾斜产生纵深）+ Canvas 粒子环境特效、徽记、名称、称号、简介、祝祷语；②**香炉区**：三支清香（香体 + 香灰）、火星、炉烟、燃烧进度卡与倒计时；③**仪式面板**：点香 → 上香 → 祈愿 / 完成（无步骤条）；④**香炉左右入口**：左「木鱼」右「求签」，点击或左右滑动切换下方互动面板；⑤**左右滑动面板**：木鱼（仅燃烧中出现，倍率、次数、阶梯与按钮）/ 今日幸运签（仅预设角色，未解锁 / 可抽签 / 待领取 / 已领取） | 香炉加载 / 错误 / 空闲 / 燃烧中；上香后倒计时并触发角色专属爆发粒子（财神撒元宝、观音莲光等）；木鱼连续点击合并提交；燃尽自动回到点香；抽签资格由服务端判定，抽中后待领取，领取后置为已领取 |
| 祭拜记录 | `pages/records/records` | 统计头图、全部 / 有祈愿 / 未留言筛选（带数量）、记录卡片、祈愿引文、对象快照、「再敬一炷」入口 | 分页上滑加载；骨架屏；空态区分全部为空与筛选为空；下拉刷新；点「再敬一炷」回香炉页仍受香炉与抽签规则约束 |

### 1.1 角色视觉与专属香炉主题

| `slug` | 角色 | 名称介绍 | 插画视觉元素 | 主题色 / 香炉场景底色 |
|---|---|---|---|---|
| `caishen` | 财神 | 玄坛赵公明 · 招财进宝。民间信仰中的财富守护者，寄寓勤劳致富、取财有道的朴素愿望。 | 红袍金冠、黑须、金元宝、铜钱、金光环与祥云 | `amber` 琥珀暖金 / 暖棕金 |
| `fulushou` | 福禄寿三星 | 福星 · 禄星 · 寿星。分别象征幸福、禄位与长寿。 | 三星并列：福星持如意、禄星持笏板、寿星高额持寿桃，三道光环 | `jade` 松石青绿 / 墨绿 |
| `guanyin` | 观音菩萨 | 大慈大悲观世音。以慈悲与闻声救苦著称，寄托平安、宽容与内心澄明的愿望。 | 白衣宝冠、莲花座、净瓶杨柳枝、紫粉光晕 | `lotus` 藕荷紫 / 暮紫 |
| `guansheng` | 关圣帝君 | 忠义仁勇 · 武财神。后世尊为忠义与诚信的化身。 | 绿袍金甲、赤面长髯、青龙偃月刀、忠义肩甲 | `crimson` 朱砂红 / 暗红 |
| `mazu` | 妈祖 | 天上圣母 · 护海佑民。沿海百姓心中护佑出行平安的守护神。 | 红袍冕冠珠旒、如意、海浪、远山与月 | `ocean` 海青蓝 / 靛蓝 |
| `tudigong` | 土地公 | 福德正神 · 护佑乡土。承载着对安宁与丰足的期盼。 | 褐袍白须、拐杖、金元宝、田垄、小屋与树 | `earth` 土地赭 / 橄榄褐 |
| 自定义 | 先人纪念牌 | 姓名、关系、生卒年份、生平短句 | 无角色插画，使用庄重徽记牌（印章 + 光环 + 名称 / 关系 + 备注） | `ink` 墨青 / 墨绿 |

- 插画全部为原创写实工笔重彩风格（柔光立体、圆形背光、浮雕祥云、无文字水印），文件位于 `miniprogram/assets/roles/{slug}.jpg`；后续新增角色时，在 `seed.sql` 增加一条 `deities` 记录、按 `slug` 放入同名插画即可（未匹配插画时自动退回徽记牌，不影响功能）。
- 角色简介、标签、名称、称号、祝祷语由 `loadRoleProfile()` 在进入香炉页时从服务端 `GET /api/deities` 回填；即使路由快照缺少这些字段（如旧记录进入），也能正常补全；接口失败时保留路由携带的名称、称号与祝祷语，不阻塞上香。

### 1.2 3D 场景与角色专属特效

香炉场景分为三层 3D 景深（`utils/scene-fx.js` + `altar.wxss`）：背景光晕层 `translateZ(-200rpx)`、角色插画层 `translateZ(0)`、香炉层 `translateZ(110rpx)`，容器 `perspective: 1400rpx` + `transform-style: preserve-3d`。手指在场景上滑动时按位移倾斜（最大 ±7°，灵敏度 0.045°/px），松手回正。

环境特效由 Canvas 2D 粒子系统绘制（`utils/scene-fx.js`，无第三方依赖；帧循环走 `canvas.requestAnimationFrame`，页面 `onHide` 停止、`onShow` 恢复、`onUnload` 销毁）。上香成功触发一次爆发粒子：

| `slug` | 背景氛围 | 持续环境粒子 | 上香爆发 |
|---|---|---|---|
| `caishen` 财神 | 自上而下金色光柱 | 金色光点上升 | **撒金元宝**（26 枚，抛射、翻转、落地弹跳后淡出） |
| `guanyin` 观音菩萨 | 庄严背光圆相（呼吸 + 双层细环） | 莲花瓣飘落 | **莲光**：18 片花瓣 + 16 颗金色光点 |
| `fulushou` 福禄寿 | 三层流动祥云 | 暖金光点 | 金色光点迸发 |
| `guansheng` 关圣帝君 | 赤金光柱 | 火星上升 | 火星迸发 |
| `mazu` 妈祖 | 双层海浪 | 淡蓝光点 | 光点迸发 |
| `tudigong` 土地公 | 暖金光柱 | 麦穗叶片飘落 | 叶片迸发 |

- 未匹配到角色时使用默认主题（金色光点 + 暖金光柱），自定义纪念对象同样适用；
- 画布覆盖整个场景且 `pointer-events: none`，不拦截点击；`dpr` 取 `min(3, pixelRatio)`；
- 新增角色特效：在 `scene-fx.js` 的 `THEMES` 增加一项（`ambient` / `burst` / `backdrop`）即可，无需改动页面。

### 1.3 左右滑动互动面板

- 香炉左右两侧各有一个悬浮入口：左「木鱼」（状态：可敲 / 加速中 ×N / 待燃）、右「求签」（可抽 / 待领 / 已领 / 未启），点击即切换下方面板；
- 下方为 `swiper` 左右滑动面板（`current` 与 `activeTab` 双向同步）：左屏木鱼、右屏求签，滑动与点击入口等效；
- 面板高度按两侧内容自适应（`measureSidePanel()` 测量 `.side-content` 取较高者，360–1400rpx），内容超出时面板内独立滚动，切换不跳动；
- 木鱼未燃烧时显示「木鱼待清香入炉」占位，自定义纪念对象在求签屏显示「纪念对象不设签筒」；
- 仪式面板已移除步骤条与「第 N 步」文案，改为简洁的阶段标题。

---

## 二、数据结构（MySQL）

建表与种子：`server/src/main/resources/db/schema.sql`、`seed.sql`（6 个角色 + 12 支幸运签，按唯一键幂等更新）；初始化：执行带 `--app.db.init=true` 的 Java 启动命令（见 5.1）。

### 2.1 表关系

```text
deities (角色, 1) ──< offerings (祭拜记录) >── (N, 0..1) custom_deities (自定义对象)
      │                    │  ▲
      │                    │  └── censers.current_offering_id（当前炉中正在燃烧的记录）
      │                    ▼
      │               censers (用户香炉, UNIQUE(client_id)：每位账号一尊)
      │
      ├──< fortune_slips (签文库) ──< daily_fortunes (账号每日幸运签)
      └───────────────────────────────┘  UNIQUE(client_id, deity_id, fortune_day)
```

- 账号（`client_id`）× 角色 × 北京时间自然日，唯一确定一条 `daily_fortunes`；
- 上香记录保存对象快照；删除自定义对象时 `offerings.custom_deity_id` 与 `censers.current_offering_id` 走外键 `ON DELETE SET NULL`，历史不丢；
- 香炉燃烧、木鱼次数、抽签与领取状态全部落库，不依赖内存定时器，服务重启、切后台、换页面后仍按时间戳恢复。

### 2.2 `censers` 用户香炉与木鱼状态

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT UNSIGNED PK AI | 香炉 ID |
| `client_id` | VARCHAR(64) UNIQUE | 所属账号；唯一约束保证当前「一人一炉」，首次访问香炉/上香时幂等分配 |
| `status` | ENUM('idle','burning') | 可用 / 燃烧中 |
| `current_offering_id` | BIGINT UNSIGNED NULL | 当前炉中正在燃烧的记录（FK → `offerings.id`，ON DELETE SET NULL） |
| `burn_duration_seconds` | INT UNSIGNED | 本次燃烧时长（秒）；配置项 `INCENSE_BURN_SECONDS` 默认 1800，上香时写入，空闲时同步最新配置 |
| `burning_started_at` | DATETIME(3) NULL | 本次燃烧开始时间（UTC） |
| `burning_ends_at` | DATETIME(3) NULL | 按当前倍率重算的预计结束时间（UTC）；倍率回落后自动后移 |
| `remaining_ms` | INT UNSIGNED DEFAULT 0 | 剩余燃烧工作量（毫秒，按 1× 计）；只有敲击活跃窗口内才按倍率扣减 |
| `last_settled_at` | DATETIME(3) NULL | 上次结算 `remaining_ms` 的时刻（UTC） |
| `last_knock_at` | DATETIME(3) NULL | 最近一次敲击时刻（UTC）；超过 1 秒活跃窗口即清空，倍率回落 1× |
| `woodfish_taps` | SMALLINT UNSIGNED DEFAULT 0 | 当前连续敲击次数（0–40）；停手超过活跃窗口归零，不累积永久加速 |
| `ash_count` | SMALLINT UNSIGNED DEFAULT 0 | 自上次清理以来燃尽的香数（0–50）；1–9 炉内积灰、10–49 香灰落到供桌、50 铺满锁定上香 |
| `ash_cleaned_at` | DATETIME(3) NULL | 上次清理香灰的时刻（UTC） |
| `created_at` / `updated_at` | DATETIME(3) | 分配 / 更新时间 |

约束 `chk_censers_burn`：`idle` 时起止时间为空；`burning` 时起止时间非空、`burning_ends_at > burning_started_at` 且 `burn_duration_seconds > 0`。

### 2.3 `fortune_slips` 签文库与 `daily_fortunes` 每日幸运签

`fortune_slips`：`id`、`code`(唯一)、`level`(上上签/上签/中吉签/小吉签)、`title`、`poem`（四句，`|` 分隔）、`interpretation`、`advice`（宜/忌）、`lucky_color`、`lucky_color_hex`、`lucky_number`(1–9)、`lucky_direction`、`weight`（抽取权重）、`sort_order`、`is_active`。当前种子 12 支（每级 3 支，权重 8–16）。

`daily_fortunes`（抽签结果保存完整快照，后续修改签文库不影响已抽结果）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT UNSIGNED PK AI | 记录 ID |
| `client_id` | VARCHAR(64) | 账号标识 |
| `deity_id` / `deity_name` | INT UNSIGNED / VARCHAR(40) | 角色 ID 与抽签时名称快照（FK → `deities.id`，ON DELETE RESTRICT） |
| `fortune_day` | VARCHAR(10) | 北京时间自然日 `YYYY-MM-DD`（服务端计算） |
| `slip_id` / `slip_code` | INT UNSIGNED / VARCHAR(24) | 签文 ID 与 code 快照（FK → `fortune_slips.id`） |
| `level` / `title` / `poem` / `interpretation` / `advice` / `lucky_color` / `lucky_color_hex` / `lucky_number` / `lucky_direction` | 快照列 | 与 `fortune_slips` 对应，抽中即固定 |
| `direction` / `direction_label` | VARCHAR(20) | 用户所选求签方向 code / 中文名快照（love 姻缘、career 事业、peace 平安、wealth 财运、study 学业、family 家宅） |
| `claim_status` | ENUM('unclaimed','claimed') | 领取状态：待领取 / 已领取 |
| `drawn_at` | DATETIME(3) | 抽签时间（UTC） |
| `claimed_at` | DATETIME(3) NULL | 领取时间（UTC）；`chk_daily_fortunes_claim` 约束与 `claim_status` 一致 |
| `created_at` / `updated_at` | DATETIME(3) | 审计时间 |

唯一键 `uk_daily_fortunes_account_role_day (client_id, deity_id, fortune_day)` 从数据库层兜底「同账号同角色同日只能抽一次」。

### 2.4 其余既有表

- `deities`：角色档案（`slug` / `name` / `title` / `description` / `blessing` / `category` / `emblem` / `theme` / `tags` / `sort_order` / `is_active`）。
- `custom_deities`：自定义纪念对象（`client_id` / `name` / `relation` / `birth_year` / `death_year` / `note`）。
- `offerings`：祭拜记录（`client_id` / `target_type` / `deity_id` / `custom_deity_id` / 对象名称·称号·徽记·主题快照 / `incense_count` / `status` offered|wished / `wish_content` / `wished_at` / `burn_finished_at` / `offered_at`）；`burn_finished_at` 由香炉结算写入，是求签资格依据。

### 2.5 接口清单

统一响应 `{ ok: true, data }` / `{ ok: false, error: { code, message, details? } }`；除健康检查与 `GET /api/deities` 外均需请求头 `X-Client-Id`（12–64 位字母数字 `_ -`）。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查（含数据库 ping） |
| GET | `/api/deities` | 角色列表（含插画 `slug`、名称、称号、简介、祝祷语、标签、主题） |
| GET/POST/PUT/DELETE | `/api/custom-deities[/:id]` | 自定义对象 CRUD（按账号隔离） |
| GET | `/api/censer` | 查询 / 惰性分配香炉，到期自动恢复空闲；返回 `{ censer, ash, serverTime, woodfishRule }`（`ash` 为香灰视图） |
| POST | `/api/offerings` | 上香：锁香炉 → 校验空闲与香灰未满 → 写记录（可选 `wishContent` 1–200 字随香一并保存）→ 置 `burning`、归零木鱼次数；返回 `201 { item, censer, ash, serverTime, woodfishRule }`；燃烧中 `409 CENSER_BURNING`、香灰满 `409 ASH_FULL` |
| POST | `/api/censer/knock` | 敲木鱼：`{ count?: 1..40 }`；返回 `{ censer, ash, serverTime, woodfishRule, appliedCount, requestedCount, capped, burnSpeedBefore, burnSpeedAfter, nextMultiplierAtTaps }`；未燃烧 `409 CENSER_NOT_BURNING` |
| POST | `/api/censer/clean-ash` | 清理香灰：行锁内把 `ash_count` 归零并写 `ash_cleaned_at`；返回 `{ ash, cleanedAt }` |
| POST | `/api/offerings/:id/wish` | 祈愿留言 1–200 字（燃烧中仍可祈愿）；重复 `409 WISH_ALREADY_SET` |
| GET | `/api/offerings` | 记录分页 / 筛选 / 统计 |
| GET | `/api/fortune?deityId=` | 今日抽签状态：`{ deityId, deitySlug, deityName, fortuneDate, serverTime, hasOfferedToday, offeringCountToday, hasBurnedToday, burnedTodayCount, censerStatus, directions, eligible, canDraw, canClaim, state, fortune }` |
| POST | `/api/fortune/draw` | 抽签 `{ deityId, direction }`（方向必填，服务端白名单校验）；香未燃尽 `409 FORTUNE_NOT_ELIGIBLE`，未选方向 `422 INVALID_DIRECTION`，已抽 `409 FORTUNE_ALREADY_DRAWN`（details 带原签）；成功 `201 { state:'unclaimed', direction, directionLabel, fortune, ... }` |
| POST | `/api/fortune/claim` | 领取 `{ deityId }`；今日未抽 `409 FORTUNE_NOT_DRAWN`；成功 `{ state:'claimed', alreadyClaimed, fortune, ... }`；重复领取幂等 |

`censer` 对象字段：`id`、`status`、`burnDurationSeconds`、`burningStartedAt`、`burningEndsAt`、`remainingSeconds`、`remainingMs`、`currentOfferingId`、`currentOfferingName`、`currentOfferingEmblem`、`currentOfferingTheme`、`woodfishTaps`、`burnSpeedMultiplier`、`knockActive`、`knockActiveUntil`、`woodfishMaxTaps`、`woodfishTapsToNext`、`nextBurnSpeedMultiplier`、`woodfishCapped`。`knockActive` 表示仍在 1 秒敲击活跃窗口内；false 时 `woodfishTaps=0`、倍率 1×、下一档提示为空。

`fortune` 对象字段：`id`、`deityId`、`deityName`、`fortuneDate`、`direction`、`directionLabel`、`claimStatus`、`drawnAt`、`claimedAt`、`slip{ code, level, title, poem[4], interpretation, advice, luckyColor, luckyColorHex, luckyNumber, luckyDirection }`。

---

## 三、规则设计

### 3.1 木鱼瞬时加速：活跃窗口与剩余工作量

> **只有持续敲击时燃烧才加速；停手超过 1 秒，连击立即归零、倍率回落 1×。历史敲击不会永久折算剩余时间。**

| 当前连续敲击次数（仅活跃窗口内有效） | 燃烧倍率 | 说明 |
|---|---|---|
| 0–9 | 1.0× | 基础速度 |
| 10–19 | 1.5× | 第 10 次起生效 |
| 20–29 | 2.0× | 第 20 次起生效 |
| 30–39 | 2.5× | 第 30 次起生效 |
| 40 | 3.0× | 封顶；继续敲返回 `appliedCount: 0, capped: true` |

**状态切换**：

1. 上香：`remaining_ms = burn_seconds × 1000`、`last_settled_at = now`、`last_knock_at = NULL`、`woodfish_taps = 0`，按 1× 起步。
2. 敲击：在香炉行锁内先结算到 `now`；若距上次敲击不超过 `ACTIVE_WINDOW_MS=1000ms`，连击 +count（最多 40），写入 `last_knock_at=now` 与 `last_settled_at=now`。倍率只影响**之后**处于活跃窗口的结算。
3. 停手：下一次读取 / 敲击 / 抽签状态查询时，`now - last_knock_at > 1000ms` 即把 `woodfish_taps` 归零、`last_knock_at` 清空，倍率立即回落 1×；客户端也在活跃窗口到期时本地回落，不必等下一次轮询。
4. 燃尽：`remaining_ms <= 0` 时香炉恢复 `idle`，写 `offerings.burn_finished_at`，清空木鱼字段；下一炷香重新从 1× 开始。

**计时逻辑**（`settle()`，调用方持有行锁）：

```text
settledMs  = last_settled_at（无则 now）
elapsed    = now - settledMs
windowEnd  = last_knock_at + 1000ms（无敲击则 -∞）
activeMs   = clamp(min(now, windowEnd) - settledMs, 0, elapsed)
normalMs   = elapsed - activeMs
remaining -= round(activeMs × multiplier) + normalMs
burning_ends_at = now + remaining / 当前倍率（1× 按 1000 计）
```

- `remaining_ms` 始终按 1× 工作量保存；窗口内按倍率扣减，窗口外只按 1× 扣减，**不累积永久加速**；
- `burning_ends_at` 是随倍率前后移动的预计完成时刻，1× 回落时自动后移，不再用「旧倍率 ÷ 新倍率」永久折算；
- 批量敲击跨档与逐次敲击等价；非法 `count`（非整数、≤0、>40）返回 `422`，未燃烧返回 `409 CENSER_NOT_BURNING`；
- 客户端交互：点击木鱼或「敲一下 / 虔心十连」乐观显示活跃倍率，约 160ms 防抖后批量提交；活跃窗口到期立即把次数归零、倍率回落 1×；`onHide/onUnload` 清理定时器与未发送计数，重新进入页面由 `GET /api/censer` 校准。

### 3.2 今日幸运签：状态机与展示内容

**抽签资格**：按「账号 × 角色 × 北京时间自然日」记录。仅当该账号当日（北京时间 00:00–24:00）为**该预设角色**敬的香已燃尽（`offerings.target_type='preset' AND deity_id=角色 AND burn_finished_at IS NOT NULL AND burn_finished_at ∈ [当日开始, 次日开始)`）时，才能抽取该角色的今日幸运签。**香仍在燃烧时不显示任何求签入口**；燃尽后才开放，并要求先选择求签方向（姻缘 / 事业 / 平安 / 财运 / 学业 / 家宅），服务端白名单校验并持久化 `direction` 与 `direction_label`。每个角色每日一次；自定义纪念对象不提供抽签。

| `state` | 含义 | 进入条件 | 页面展示 / 可用操作 |
|---|---|---|---|
| `burning_locked` | 燃烧中锁定 | 当前香炉 `status='burning'` | 锁形插画 +「清香未尽，签筒未启」，**无签筒、无方向、无抽签按钮** |
| `not_eligible` | 未解锁 | 今日没有该角色已燃尽的香，且今日未抽过 | 锁形插画 +「先敬一炷香，再抽今日签」+ 状态标签「未解锁」，无抽签按钮 |
| `available` | 可抽签 | 今日有该角色已燃尽的香，且今日未抽 | 签筒插画 + 6 个方向选择 +「诚心抽签」按钮（未选方向时禁用，`canDraw=true`） |
| `unclaimed` | 待领取 | 今日已抽到签，`claim_status='unclaimed'` | 签级 / 签题、签诗四句、解签、宜忌、幸运色 / 数字 / 方位、所求方向、状态标签「待领取」、「领取今日福签」按钮 |
| `claimed` | 已领取 | 已点击领取，`claim_status='claimed'` | 同上签文信息，状态标签「已领取」+ 领取时间与「明日 00:00 后可再次求签」，无领取按钮 |

**边界与并发处理**：

1. **日界**：`fortune_day` 与上香时间窗口均由服务端按 UTC+8 计算（UTC 16:00 切换自然日），不信任客户端日期 / 时区；设备时区变化不影响资格与重置。
2. **重复抽签**：抽签事务先查当日记录；并发双击由唯一键兜底，冲突时返回 `409 FORTUNE_ALREADY_DRAWN`，`details.fortune` 携带已抽到的原签，不覆盖、不重复生成。
3. **领取幂等**：首次领取写入 `claimed_at`；重复领取返回 `200` 且 `alreadyClaimed=true`，保留首次领取时间；未抽先领返回 `409 FORTUNE_NOT_DRAWN`。
4. **跨日**：昨日记录不进入今日查询；昨日未领取的签今日不能补领（`FORTUNE_NOT_DRAWN`），需重新为该角色上香并等这一炷香燃尽后再抽签；今日已领取后不可重抽。
5. **角色下架 / 不存在**：不存在或已下架角色返回 `404 DEITY_NOT_FOUND`；已抽记录与签文快照仍保存在库中（仅按今日查询展示）。
6. **账号隔离**：A 账号上香 / 抽签 / 领取状态不影响 B 账号；本产品当前以匿名 `X-Client-Id` 作为账号标识，生产化可替换为微信登录会话。
7. **签文随机**：服务端 `crypto.randomInt` 按权重抽取启用签文；签文不足时返回 `503 FORTUNE_POOL_EMPTY`。
8. **求签方向**：抽签接口必须带 `direction`；空值或不在白名单返回 `422 INVALID_DIRECTION`。方向只影响记录与展示，不改变签池权重；签文展示会带上用户所选方向。
9. **展示**：签文包含签级、签题、四句签诗、解签、宜忌建议、幸运色（含色块）、幸运数字、幸运方位；页面同时显示「香燃尽后开启」的解锁说明、所求方向、抽签时间与领取状态。

### 3.3 香炉状态机与木鱼、抽签的关系

- 香炉仍为**一人一尊**（`UNIQUE(client_id)`），与角色切换无关：上香后必须等这一炷香燃尽恢复空闲，才能再次上香；角色专属体现在插画、介绍、祝祷语、场景底色与「账号×角色」的抽签记录上。
- 木鱼只在 `burning` 状态出现，仅在 1 秒活跃窗口内按倍率扣减剩余工作量；停手后倍率立即回落 1×，不会绕过「一人一尊、同时只能燃一炷」的限制。
- 抽签以「今日该角色已有燃尽的香」判定：**燃烧中完全隐藏求签入口**，燃尽后才显示方向选择与抽签按钮；抽签与领取不影响香炉状态。
- 香炉结算与幸运签状态查询使用同一把香炉行锁（锁顺序：香炉 → 角色），香到时燃尽但尚未被其他接口结算时，查询/抽签接口也会先补写 `burn_finished_at`，避免资格判断落后于时间流逝。
- 并发上香 / 并发敲木鱼 / 并发抽签分别由香炉行锁、唯一键与事务保证幂等与一致；分配香炉的 `INSERT IGNORE` 在业务事务外自动提交，避免事务内锁升级死锁。

### 3.4 主流程

```text
首页 / 祭拜对象 / 记录「再敬一炷」
   │ 携带 type、id、name、title、emblem、theme、blessing、slug（自定义附带 note）进入香炉页
   ▼
onLoad：并行 loadCenser() + loadRoleProfile() + loadFortune()（仅预设角色）
   │
   ├─ 角色区：插画 / 徽记 / 名称 / 称号 / 角色简介 / 祝祷语；场景底色随角色主题
   ├─ 香炉 loading / error → 空闲或燃烧中（上一炷）
   └─ 幸运签 loading / error / burning_locked / not_eligible / available / unclaimed / claimed
   ▼
空闲：点香（本地）→ 上香 POST /api/offerings
   ├─ 成功：记录 offered，香炉 burning（木鱼次数 0），开始 500ms 倒计时与燃烧动画
   │        预设角色同时刷新幸运签 → burning_locked（燃烧中不显示求签）
   ├─ 409 CENSER_BURNING：按 details.censer 同步为等待面板
   ▼
燃烧中：
   ├─ 祈愿留言（同一条记录，1–200 字）或暂不留言 → done（燃烧中「再敬一炷香」禁用）
   ├─ 敲木鱼：前端合并 pending → POST /api/censer/knock → 活跃窗口内按倍率扣减 → 重算预计结束时间
   │        停手 1 秒：连击归零、倍率回落 1×，预计结束时间后移
   ├─ 求签入口：燃烧中 burning_locked；燃尽后 available → 选择方向 → onDrawFortune → unclaimed → onClaimFortune → claimed
   └─ 倒计时归零：停表 → GET /api/censer 校验 → idle → 写 burn_finished_at → 自动回到第一步并提示；木鱼与燃烧进度归零
   ▼
祭拜记录：倒序展示、筛选、统计；再敬入口仍受香炉与抽签规则约束
```

---

## 四、目录结构

```text
shangxiang/
├── miniprogram/                      # 原生微信小程序工程
│   ├── app.js / app.json / app.wxss
│   ├── project.config.json / sitemap.json / package.json
│   ├── assets/roles/                 # 6 张角色插画 JPG（caishen / fulushou / guanyin / guansheng / mazu / tudigong）
│   ├── pages/
│   │   ├── index/                    # 首页（角色插画卡）
│   │   ├── deities/                  # 角色选择（插画卡）
│   │   ├── custom/                   # 自定义纪念对象
│   │   ├── altar/                    # 角色祈福台：香炉 / 木鱼 / 今日幸运签
│   │   └── records/                  # 祭拜记录
│   └── utils/                        # config / api / demo-store / route / format / ui
├── server/                              # Java 8 + Spring Boot 2.7.18 + Maven 工程
│   ├── pom.xml                          # Java 1.8、Spring Boot 2.7.18、MySQL Connector/J、JUnit 5
│   ├── .env.example                     # 启动时由 application.yml 自动读取（PORT / DB_* / INCENSE_BURN_SECONDS）
│   └── src/
│       ├── main/resources/
│       │   ├── application.yml          # 端口、数据源、HikariCP、.env 导入、木鱼燃烧时长
│       │   └── db/schema.sql, seed.sql  # 6 张表 + 6 个角色 + 12 支幸运签
│       ├── main/java/com/yunshangxiang/
│       │   ├── ShangxiangApplication.java
│       │   ├── config/                  # AppProperties、WebConfig（CORS + 拦截器）
│       │   ├── common/                  # ApiException、GlobalExceptionHandler、Validators、TimeUtil、ClientIdInterceptor、PayloadLimitFilter、Responses
│       │   ├── db/DbInitializer.java    # --app.db.init=true：建表 + 旧库补列 + 种子
│       │   ├── service/                 # CenserService（香炉/木鱼行锁）、WoodfishRule、OfferingService、FortuneService、DeityService、CustomDeityService
│       │   └── controller/              # Health / Deity / CustomDeity / Censer / Offering / Fortune
│       └── test/java/com/yunshangxiang/ApiIntegrationTest.java   # JUnit 5 接口集成测试（真实 MySQL）
├── admin-server/                        # RuoYi 4.8.1 后台管理系统（Java 8，与 server 共库）
│   ├── pom.xml                          # 多模块：admin / framework / system / common / generator / quartz
│   ├── .env.example                     # ADMIN_PORT / ADMIN_UPLOAD_PATH / DB_* 环境变量样例
│   ├── sql/shangxiang_admin.sql         # 业务表 + RuoYi 官方表 + Quartz 表一体化幂等初始化脚本
│   ├── ruoyi-admin/src/main/resources/
│   │   ├── application.yml              # 端口 8080、项目名、.env 导入、/xiang/* XSS 白名单、关闭 Swagger
│   │   ├── application-druid.yml        # 数据源指向 shangxiang 库，Druid 监控页默认关闭
│   │   └── templates/
│   │       ├── main.html                # 香云柱业务概览首页（角色 / 上香 / 幸运签 / 燃烧中香炉）
│   │       └── xiang/deity/             # 上香角色管理列表 / 新增 / 编辑页
│   └── ruoyi-system/src/main/...        # XiangDeity 实体 / Mapper / Service（含删除保护）
├── scripts/
│   ├── validate-miniprogram.mjs      # 小程序静态校验
│   ├── test-client-flow.mjs          # 小程序 API 层 → 真实后端 / 演示模式联调
│   └── test-pages.mjs                # 页面 JS 全流程测试
└── README.md
```

---

## 五、运行、迁移与发布

### 5.1 启动后端与旧库迁移

```bash
# 环境要求：JDK 1.8（JAVA_HOME 指向 JDK 8，`mvn -version` 显示 Java 1.8）、Maven 3.6+、MySQL 8.0+
cd server
cp .env.example .env
# 编辑 .env：PORT / DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME
# INCENSE_BURN_SECONDS 默认 1800（30 分钟），可按真实香品调整（1–86400）

# 1) 编译打包（首次可跳过测试；JDK 8 编译产出 Java 8 字节码，major version 52）
mvn -B clean package -DskipTests

# 2) 初始化数据库（幂等；--spring.main.web-application-type=none 使命令执行完自动退出）
DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=root DB_PASSWORD=你的密码 DB_NAME=shangxiang \
  java -jar target/shangxiang-server.jar --app.db.init=true --spring.main.web-application-type=none

# 3) 启动服务（默认 0.0.0.0:3000，读取 server/.env，可被命令行环境变量覆盖）
java -jar target/shangxiang-server.jar
```

- 服务端核心：`ShangxiangApplication` 启动 Spring Boot 2.7.18；`application.yml` 配置端口、MySQL 数据源（HikariCP，`createDatabaseIfNotExist=true`，UTC 会话时区）与 `INCENSE_BURN_SECONDS`；也支持直接设置环境变量覆盖 `.env`。
- 数据库初始化由 `DbInitializer` 执行（仅 `--app.db.init=true` 时生效）：`schema.sql`（全部 `CREATE TABLE IF NOT EXISTS`）→ 检查并补齐 `censers.woodfish_taps` → `seed.sql`。可用于全新库或旧库升级，不覆盖已有业务记录。
- 接口实现使用 Spring MVC `@RestController` + `JdbcTemplate` 参数化 SQL（不使用 JPA / MyBatis）；`ClientIdInterceptor` 校验 `X-Client-Id`（仅 `/api/health`、`/api/deities` 免校验），`PayloadLimitFilter` 限制 32KB 请求体，`GlobalExceptionHandler` 统一输出 `{ok:false,error:{code,message,details?}}`。
- 若数据库账号没有建库权限，请先手工创建 `DB_NAME` 对应数据库（utf8mb4），再执行初始化命令。

健康检查：`curl http://127.0.0.1:3000/api/health` → `"database":"connected"`。

### 5.2 小程序端

`miniprogram/utils/config.js` 按运行环境自动切换接口地址（`wx.getAccountInfoSync().miniProgram.envVersion`）：

```js
const DEV_API_BASE_URL = 'http://111.229.194.201/api';   // develop：开发者工具 / 预览 / 真机调试
const PROD_API_BASE_URL = 'https://api.xiangyunzhu.example.com/api'; // trial / release：待替换为已备案 HTTPS 域名
// 导出：API_BASE_URL、ENV_VERSION、IS_PRODUCTION、REQUEST_TIMEOUT、ALLOW_DEMO_FALLBACK
```

| envVersion | 接口地址 | 演示回退 | 说明 |
|---|---|---|---|
| `develop` | `DEV_API_BASE_URL` | 允许 | 开发者工具 / 预览 / 真机调试；`urlCheck: false` 已关闭域名校验，可直接请求 http://IP |
| `trial` / `release` | `PROD_API_BASE_URL` | 禁止 | 体验版 / 正式版**必须**是已备案 HTTPS 域名，且已加入 request 合法域名 |

- 微信公众平台把 API 域名加入 **request 合法域名**（HTTPS、已备案）；`project.config.json` 的 `miniprogramRoot` 为 `./`，`urlCheck: false` 便于开发期联调；`packOptions.ignore` 已排除 `.workbuddy` 与 `node_modules`；
- **AppID**：`project.config.json` 已配置正式 AppID `wxf47d3c91e2e2aa18`（替换原 `touristappid`），可上传代码 / 预览 / 提审；
- 开发者工具导入 `miniprogram/`，`package.json` 已声明 `@tencent-ai/workbuddy-analytics`，在开发者工具「工具 → 构建 npm」后 `app.js` 中的访问统计生效；
- 命令行驱动开发者工具（需先在「设置 → 安全设置」开启**服务端口**）：`cli.bat open --project <miniprogram 绝对路径>`、`cli.bat preview --project ...`、`cli.bat upload --project ... -v <版本号> -d <描述>`；
- 真机预览请求 http://IP 时需在 vConsole 中打开「调试」跳过域名校验；提审前必须换成 HTTPS 域名。
- **演示模式**：`ALLOW_DEMO_FALLBACK=true` 且后端完全不可达（网络错误 / 超时 / 5xx）时，`api.js` 回退 `demo-store.js`；演示模式同步实现了香炉、木鱼瞬时加速、12 支签文与抽签 / 领取状态机（默认仍为 30 分钟），页面顶部显示「演示模式」提示。业务错误（4xx/409）不回退。**体验版 / 正式版自动关闭**。

### 5.3 WorkBuddy 应用卡

- 工作区已创建小程序应用「香云柱」（`appId: wbapp_lRcnAVjDziGI2STP9astbf`），当前状态**未发布**；点击应用卡片即可在 WorkBuddy 内预览。
- 未启动后端时预览自动进入演示模式；若让预览连接真实 MySQL：先启动 `server`（默认 `http://127.0.0.1:3000/api`），在预览中下拉刷新或点「重试连接」。
- 发布：在预览面板右上角点击「分享 / Share」，选择试用小程序或绑定已有小程序，上传、审核与发布均在 WorkBuddy 内完成。

### 5.4 后台管理系统（RuoYi 4.8.1）

项目**已包含**后台管理系统，目录为 `admin-server/`，基于 Java 8 兼容的 RuoYi 4.8.1，与小程序 API 共用同一个 MySQL 数据库 `shangxiang`。

**功能覆盖**

| 模块 | 路由 | 说明 |
|---|---|---|
| 用户管理 | `/system/user` | 后台账号增删改、密码重置、角色分配、启用/停用 |
| 角色管理 | `/system/role` | 角色增删改、菜单授权、数据权限 |
| 菜单管理 | `/system/menu` | 目录 / 菜单 / 按钮三级权限维护 |
| 上香角色管理 | `/xiang/deity` | 祈福角色 CRUD、图片预览、上架/下架、slug 唯一校验、导出；已有上香记录或抽签记录的角色禁止删除 |
| 操作日志 | `/monitor/operlog` | 增删改导出等写操作审计，含失败原因 |
| 登录日志 | `/monitor/logininfor` | 登录成功 / 失败记录与 IP |

**启动步骤**

```bash
# 环境要求：JDK 1.8、Maven 3.6+、MySQL 8.0+
cd admin-server

# 1) 初始化数据库（一体化幂等脚本：业务表 + RuoYi sys_* 表 + Quartz 表，可重复导入）
mysql -h127.0.0.1 -P3306 -uroot -p < sql/shangxiang_admin.sql

# 2) 配置环境变量（或直接编辑 .env，application.yml 会自动读取）
cp .env.example .env
# 编辑 .env：DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD / ADMIN_PORT

# 3) 编译打包
mvn -B clean package -DskipTests

# 4) 启动（默认 8080）
java -jar ruoyi-admin/target/ruoyi-admin.jar
# 本地联调可临时关闭验证码：追加 --shiro.user.captchaEnabled=false
```

- 默认管理员账号：`admin` / `admin123`（**上线后务必修改**）。
- 后台与小程序 API 共用 `shangxiang` 库：后台修改 `deities` 表后，小程序 `GET /api/deities` 立即可见；角色图片放在 `admin-server/ruoyi-admin/src/main/resources/static/xiang/roles/`，与小程序 `miniprogram/assets/roles/` 对应。
- 业务首页 `/system/main` 展示上架上香角色、累计上香记录、今日幸运签、燃烧中香炉四项统计。
- 权限：新增「祈福管理」菜单目录（menu_id 2000）及「上香角色管理」菜单（2001），普通角色默认只有查看 / 列表 / 详情 / 导出权限，写操作需单独授权。
- 审计：删除有业务引用的角色时抛 `ServiceException` 并向上传播，操作日志会记为失败并保留完整错误原因（验证示例：`status=1`，`error_msg=上香角色「财神」已有 1 条上香记录…不能删除`）。

---

## 六、测试与校验

```bash
# 1) 小程序静态校验（JSON / pages / WXML / 表达式 / 事件 / WXSS / class / 引用）
node scripts/validate-miniprogram.mjs

# 2) 后端 JUnit 5 集成测试（真实 MySQL 独立 _test 库；测试夹具直接控制燃烧窗口，不依赖真实等待）
cd server
mvn -B clean package -DskipTests
DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=root DB_PASSWORD=你的密码 DB_NAME=shangxiang_test \
  java -jar target/shangxiang-server.jar --app.db.init=true --spring.main.web-application-type=none
DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=root DB_PASSWORD=你的密码 DB_NAME=shangxiang_test \
  mvn -B test

# 3) 启动联调测试服务：独立 flow 库 + 把一炷香缩短为 4 秒（页面测试断言 4 秒）
DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=root DB_PASSWORD=你的密码 DB_NAME=shangxiang_flow_test \
  java -jar target/shangxiang-server.jar --app.db.init=true --spring.main.web-application-type=none
DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=root DB_PASSWORD=你的密码 DB_NAME=shangxiang_flow_test \
  PORT=3010 INCENSE_BURN_SECONDS=4 java -jar target/shangxiang-server.jar

# 4) 另开终端执行真实后端联调与页面全流程（Node 仅作为测试驱动，不再作为后端运行时）
TEST_API_BASE=http://127.0.0.1:3010/api node scripts/test-client-flow.mjs
FLOW_MODE=real TEST_API_BASE=http://127.0.0.1:3010/api node scripts/test-pages.mjs
#    演示模式页面全流程（脚本内部把模拟燃烧设为 4 秒，不需要后端）
node scripts/test-pages.mjs
```

本次实际验证结果：

| 验证项 | 环境 | 结果 |
|---|---|---|
| Java 编译与字节码 | JDK 1.8.0_202 + Maven 3.6.3 | `mvn -B clean package` 成功；`javap -verbose` 确认 `major version: 52`（Java 8 字节码）；Spring Boot 2.7.18 |
| 后端 JUnit 5 集成测试 | Java 8 运行时（JDK 1.8.0_202 启动测试 JVM）+ 真实 MySQL 8.0.40（独立测试库） | **7 / 7 通过**：健康检查 / 角色列表 / X-Client-Id 边界；自定义对象 CRUD 与账号隔离；上香互斥、祈愿事务、分页 / 筛选 / 统计、删除保留快照；木鱼活跃窗口内倍率递进、停手后连击归零 / 倍率回落 1× / 预计结束时间按 1× 重算、40 次封顶与幂等、非法 count、燃尽恢复；幸运签燃烧中锁定、燃尽后开放、方向白名单校验、方向快照、重复抽签带原签、领取幂等、账号隔离、跨日旧签不可补领；并发上香 / 敲木鱼 / 抽签一致性；非法 JSON、未知接口、非法 ID、32KB 超限 |
| Java 旧库增量迁移 | 模拟旧库（删列并重跑初始化命令） | 补齐 `censers.remaining_ms / last_settled_at / last_knock_at`、`offerings.burn_finished_at`、`daily_fortunes.direction / direction_label`；燃烧中记录回填剩余工作量、历史记录回填近似燃尽时刻，业务数据未丢失 |
| 小程序 API 层联调 | **Java 8 Spring Boot 服务**（`java -jar`，PORT 3010，燃烧 4 秒）→ MySQL 8.0.40 + 演示模式 | **22 / 22 通过**：角色、自定义对象、香炉分配 / 燃烧 / 拒绝重复上香 / 燃尽恢复、木鱼持续敲击加速与停手回落、40 次封顶、祈愿、记录筛选统计、删除保留快照、幸运签燃尽后按方向抽签 / 重复抽签 / 领取 / 重复领取；演示模式同步验证 |
| 页面 JS 全流程 | 真实 Java 后端与演示模式各一遍（燃烧 4 秒） | **各 21 / 21 通过**：角色 slug 直传、香炉与幸运签并行加载、自定义对象简介回填且不显示抽签、木鱼十连活跃显示 → 停手回落 1×、香炉燃尽木鱼归零、**燃烧中求签区锁定 → 燃尽后开放 → 选择方向 → 抽签 → 待领取 → 领取 → 已领取**、重复点击空操作、状态保留
| 小程序静态校验 | 5 个页面 WXML / WXSS / JS / JSON 全量校验 | 5 个页面，0 错误，0 警告
| 微信开发者工具模拟器自动化 | 工具 2.02.2612010 + 基础库 3.18.1 + iPhone 12/13 (Pro)，`miniprogram-automator` 连接 `cli.bat auto --auto-port` | **通过**：编译成功（预览包 420.7 KB）；首页真实后端返回 6 个角色（非演示模式）；上香后 `fortuneState=burning_locked`、求签入口不渲染；连续敲 12 次 → 前端 12 次 / 1.5× / 活跃态、服务端 `woodfishTaps=11~12`、`burnSpeedMultiplier=1.5`、`knockActive=true`、`burningEndsAt` 提前；停手 2.5 秒 → 前端立即回落 1×；重新进入页面服务端惰性结算 `woodfishTaps=0`、倍率 1×、`knockActive=false`、`burningEndsAt` 按 1× 回退（不累积永久加速）；记录页正确展示 1 条记录 |

**未执行 / 无法覆盖**：

- **真机预览未执行**：模拟器（iPhone 12/13 Pro，基础库 3.18.1）已验证；真机扫码预览未测（预览二维码需在开发者工具内生成，请求 `http://111.229.194.201/api` 时真机需打开 vConsole 调试才能跳过域名校验）。
- **燃尽后求签未在模拟器实测**：真实燃烧时长 30 分钟，模拟器中只验证到燃烧中锁定（`burning_locked`）；燃尽解锁、方向选择、抽签 / 领取已在 JUnit、客户端数据层与页面流程测试中覆盖（短时长 4 秒）。
- 未在预览中人工等待完整 30 分钟；默认 1800 秒与测试用 4 秒共用同一套状态机、公式与接口，默认时长下的倒计时文本通过 `formatRemaining(1800) → 30:00`、`formatDuration(1800) → 30 分钟` 计算（页面用例已断言同函数在 4 秒下的等价行为）。
- `@tencent-ai/workbuddy-analytics` 预览运行时注入、WorkBuddy 应用卡内演示回退效果未做自动化断言。
- 生产仍需完成 HTTPS 域名备案、request 合法域名配置、MySQL 运维及内容合规审核。

---

## 七、实现与生产化说明

- **角色插画**：统一为写实工笔重彩风格（圆形背光 + 浮雕祥云 + 柔光立体），按角色主题色分别生成后裁切压缩为 640×420 JPG（单张 49–83KB），全量离线可用，不依赖网络图片与 CDN；旧版扁平插画备份于 `assets-backup/roles-flat-original/`。
- **木鱼反馈**：CSS 绘制木鱼、木槌与三档声波；每次点击/连敲触发木鱼回弹与木槌敲击动画并轻震；次数、倍率、阶梯、下一档提示即时更新，最终以服务端返回校准。
- **安全与一致性**：Spring MVC + JdbcTemplate 全参数化 SQL（无字符串拼接用户输入）；`PayloadLimitFilter` 限制请求体 32KB 并补充 `X-Content-Type-Options` / `X-Frame-Options` / `Referrer-Policy` 响应头；CORS 配置与 `X-Client-Id` 拦截器；手写 `Validators` 做字段长度 / 范围 / 枚举校验；香炉行锁（`SELECT ... FOR UPDATE`）、`@Transactional` 事务、外键、CHECK、唯一键多层约束；木鱼与抽签的随机 / 倍率 / 时间计算全部在 Java 服务端完成。
- **演示数据**：`demo-store.js` 内嵌与 `seed.sql` 一致的 6 个角色、12 支签文与同一套木鱼 / 抽签状态机；仅当配置允许且后端不可达时使用，不参与线上读写。
- **生产化建议**：
  1. 将匿名 `X-Client-Id` 替换为 `wx.login` 换取的服务端会话（openid / 业务用户 ID），实现真正跨设备账号；匿名缓存清理会丢失当前设备的历史与签运，这一点需在正式上线前解决；
  2. 对写接口加按账号/IP 的限流；祈愿留言与自定义对象备注属于用户生成内容，接入微信内容安全（`msgSecCheck`）并留存审核日志；
  3. 幸运签仅为文化娱乐内容：避免涉及医疗、投资、婚恋等确定性承诺；可在签文与页面上保留「仅供娱乐」提示；
  4. 角色插画、名称与介绍涉及民俗与宗教题材，正式提审前请按微信平台最新类目规则确认主体资质与内容表述，并尊重相关信仰文化；
  5. 数据库备份、慢查询监控、`.env` 密钥管理、HTTPS 证书与域名备案。

---

## 八、品牌改名与代码优化（云上香 → 云炷，历史记录）

因小程序上线审核需要，产品品牌名由「云上香」统一改为「云炷」，并完成一轮代码优化（后续再次更名为「香云柱」，见第十二节）：

### 8.1 改名范围

- 用户可见品牌：小程序标题栏（`app.json`、首页 `index.json`）、应用内名称（`app.js` 的 `appName`）、工程描述（`project.config.json` / `package.json` / `sitemap.json`）、全局样式注释；
- 后台管理：登录页、首页、业务概览页标题与品牌文案，后台配置 `ruoyi.name`；
- 文档与脚本注释：本 README、`deploy/README.md`、静态校验脚本、后端与 SQL 注释。

**刻意保持不变的技术标识**：目录名 `shangxiang/`、Java 包名 `com.yunshangxiang`、数据库名 `shangxiang`、JAR 名 `shangxiang-server.jar`、npm 包名 `shangxiang-miniprogram`。这些是内部依赖与部署契约，改名会影响已部署的后端、数据库与流水线，且与审核无关。

> 提示：微信小程序「名称」以公众平台提审填写为准；代码侧控制的是标题栏与应用内显示文案。若应用卡名称仍需显示旧名，需在 WorkBuddy 应用侧重命名。

### 8.2 代码优化

1. **木鱼规则单一来源**：新增 `miniprogram/utils/woodfish.js`，把敲击倍率、步数、封顶值集中定义；香炉页 `altar.js` 的乐观展示与演示模式 `demo-store.js` 共用同一份规则，消除原先两处重复的魔法数字，避免规则漂移。
2. **缓存匿名设备标识**：`utils/api.js` 中 `getClientId()` 加入模块级缓存，避免每次请求重复读取本地缓存，保持生成的标识在会话内稳定。
3. **工具函数去重**：`pad` 统一由 `utils/format.js` 导出，香炉页与演示模式不再各自实现 `pad2`。
4. **清理冗余逻辑**：移除 `altar.js` 中两分支相同的无效三元表达式。

### 8.3 回归验证

- 小程序静态校验：5 个页面，0 错误 0 警告；
- 页面流程测试：演示模式 21/21、真实 MySQL 后端 21/21；
- 客户端数据层联调：`test-client-flow` 22/22（真实 Java 8 后端 + 演示回退）；
- 品牌扫描：小程序代码、配置与运行文案中 `云上香` 残留 0 处（仅本节改名说明保留历史名称）。

---

## 九、木鱼瞬时加速与燃尽后求签（最新交互）

本轮按产品要求重构了木鱼、燃烧与求签的联动：

- **瞬时加速**：`WoodfishRule.ACTIVE_WINDOW_MS = 1000`。只有距上次敲击不超过 1 秒时才按倍率扣减 `remaining_ms`；停手后连击归零、倍率立即回落 1×，不再做「旧倍率 ÷ 新倍率」的永久折算。
- **工作量模型**：香炉新增 `remaining_ms / last_settled_at / last_knock_at`，`burning_ends_at` 随倍率前后移动；1× 回落时按 1000（而非 1）换算，避免预计结束时间被放大 1000 倍。
- **燃尽才求签**：`offerings.burn_finished_at` 在香炉结算燃尽时写入；求签资格只认当日该角色已燃尽的香。燃烧中前端状态为 `burning_locked`，**不显示签筒、方向或抽签按钮**。
- **方向选择**：抽签接口改为 `{ deityId, direction }`，方向白名单为姻缘 / 事业 / 平安 / 财运 / 学业 / 家宅；`daily_fortunes.direction / direction_label` 持久化用户选择并在签文中展示。
- **迁移**：`DbInitializer` 自动补齐新增列，并为旧库燃烧中记录回填剩余工作量、为历史记录回填近似燃尽时刻；服务重启后状态继续按时间戳恢复。
- **界面反馈**：木鱼区显示「当前倍率 / 已回落 1×」与活跃 / 归零提示；求签区显示「清香未尽，签筒未启」锁定态，燃尽后先选方向再抽签。

本轮回归：JUnit 7/7、客户端数据层 22/22、页面流程真实后端与演示模式各 21/21、静态校验 0 错 0 警，后端 JAR 已重建。

---

## 十、香灰累积与清理（最新交互）

按产品要求，香炉新增「香灰累积」玩法，香灰随燃尽的香数逐步堆积，铺满后必须清理才能继续上香。

- **计数口径**：`censers.ash_count` 记录自上次清理以来**燃尽的香数**（0–50），由 `CenserService` 在香燃尽结算时于行锁事务内 `+1`；`AshService` 负责阶段视图、`LEAST(50, …)` 封顶与清理归零。敲木鱼加速导致燃尽同样计数。
- **阶段视图**（`GET /api/censer` 等接口返回的 `ash`）：
  | 阶段 | 燃尽次数 | 表现 |
  |---|---|---|
  | `empty` | 0 | 无香灰 |
  | `in_censer` | 1–9 | 炉内香灰随次数增多（`censerLevel` 0→1） |
  | `on_table` | 10–49 | 炉内满，香灰落到供桌并渐多（`tableLevel` 0→1） |
  | `full` | 50 | 供桌铺满，`needClean=true`，锁定上香 |
- **锁定与清理**：`ash_count ≥ 50` 时 `POST /api/offerings` 返回 `409 ASH_FULL`；`POST /api/censer/clean-ash` 在行锁内归零并写 `ash_cleaned_at`，清理后恢复上香。前端香炉页显示「香炉香灰 N/50」进度条与清理按钮，满时按钮变红并提示锁定；清理带「扫走香灰」动画（灰堆向右滑出并淡出）。演示模式（`demo-store.js`）以 `ashView()` 同构实现全部规则。
- **观音专属 3D 场景**：观音页主视觉改用 `assets/roles/guanyin-scene.webp`（完整 3D 观音 + 供桌 + 香炉，暖金祥云背景），去掉了原紫色场景底色；动态三支香/烟从图中香炉口叠加，保留 3D 视差与 Canvas 粒子特效。图片为 1280×1754 WebP q98（约 322KB），高清源存于 `assets-backup/`。
- **迁移**：`DbInitializer` 自动为旧库补齐 `censers.ash_count / ash_cleaned_at` 两列，默认 0，不影响既有数据。

本轮回归：JUnit **9/9**（原 7 项 + 香灰燃尽累加/清理归零/供桌阶段/50 次锁定 2 项）、客户端数据层 22/22、页面流程真实后端与演示模式各 21/21、静态校验 0 错 0 警；后端 JAR 与前端均已重新构建，开发者工具截图确认香灰三阶段与清理动画。

---

## 十一、动态香炉重做与祈愿先行（最新交互）

按用户反馈「香炉与香位置不对、香炉不要静态、先弹窗写祈愿再点香」重做：

- **动态香炉统一组件**：`altar.wxml` 新增 `<template name="censer-rig">`，以**炉口中心为坐标原点**，三支香、炉烟、炉内灰、供桌灰、炉身覆灰与清扫光弧全部按同一坐标系定位；观音页用紧凑版（`.censer-rig--compact`，炉口锚定画面 74%、供桌 78%–82%），其余角色用常规舞台版。底图 `guanyin-scene.webp` 重新生成，去掉了原来烘死在画面里的静态香炉与三支香，只保留观音、供桌与暖金背景，动态香炉直接落在空桌面上；旧图备份于 `assets-backup/guanyin-scene-source.png`。
- **香灰动态变化**：`altar.js` 的 `decorateAsh()` 把 `ash.count`（0–50）映射为炉内灰堆宽高、供桌灰堆宽高/透明度、散落灰点与炉身覆灰；1–9 炉内渐满、10–49 溢出至供桌、50 满灰锁定上香。燃烧中炉身泛暖金火光，清理后短暂抛光；任意次数（含燃烧中）均可点击「清理香灰」，带清扫动画。香灰满 50 时页面锁定写祈愿/点香并显示红色清理入口，服务端 `409 ASH_FULL` 兜底。
- **祈愿先行**：空闲态点击「写祈愿，去点香」打开祈愿弹窗（1–200 字，可「暂不留言」），存下心愿后才出现「点香」；点香 → 上香时 `POST /api/offerings` 可选携带 `wishContent`，与祭拜记录在同一事务内落库（后端 `Validators.OfferingInput` / `OfferingService.createOffering`、演示模式 `demo-store.js` 同构），上香成功直接进入完成态，不再有上香后的单独祈愿步骤； `/api/offerings/:id/wish` 保留兼容。
- **演示模式修正**：`demo-store.js` 补齐 `getCenser` / `knockWoodfish` / `createOffering` 的顶层 `ash` 返回，并保留 `ashCount` 不被新燃烧覆盖，保证香灰累积与清理在离线模式同样准确。

本轮回归：JUnit **10/10**（新增随香保存祈愿与超长校验）、客户端数据层 22/22、页面流程演示模式 23/23 + 真实 MySQL 后端 22/22、静态校验 0 错 0 警；微信开发者工具模拟器截图确认空桌动态香炉、祈愿弹窗、点香/燃烧对齐、10 次与 50 次香灰及财神大香炉效果。

---

## 十二、品牌名称统一为「香云柱」

因「云炷」名称涉嫌违规，微信公众平台侧已更名为 **香云柱**，代码与文档侧同步做全量统一：

- **小程序**：`app.json` 与首页 `index.json` 导航栏标题、`app.js` 的 `appName`、全局样式注释、`project.config.json` / `package.json` / `sitemap.json` 工程描述；
- **后台管理**：`application.yml` 的 `ruoyi.name`、登录页 / 首页 / 业务概览页标题与版权文案、Java 注释、SQL 菜单与注释、`.env.example`；
- **后端与文档**：`server/pom.xml` 与启动类注释、SQL 注释、静态校验脚本注释、本 README、`deploy/README.md`、应用登记与预览卡；
- **占位接口域名**：`miniprogram/utils/config.js` 与本文档中的示例域名同步改为 `api.xiangyunzhu.example.com`（仍为占位符，正式上线需替换为已备案 HTTPS 域名）。

**保持不变的技术标识**：目录名 `shangxiang/`、Java 包名 `com.yunshangxiang`、数据库名 `shangxiang`、JAR 名 `shangxiang-server.jar`、npm 包名 `shangxiang-miniprogram`。这些属于内部依赖与部署契约，与审核显示名称无关。

> 微信小程序「名称」以公众平台提审填写为准；代码侧控制标题栏与应用内显示文案。若 WorkBuddy 应用卡仍显示旧名，需在应用侧重命名或重新创建应用卡。

验证：品牌扫描（排除本节与第八节历史说明）无「云炷 / 云上香 / 云烛」残留；小程序静态校验 5 页 0 错 0 警。

---

## 十三、手机号注册登录（首次进入强制登录）

按产品要求，小程序改为**首次进入必须手机号验证码登录**（未注册手机号自动创建账号），登录通过后才进入首页：

- **前端**：新增 `pages/login/login`（首个启动页）与 `pages/agreement/agreement`（隐私政策 / 用户协议）；`utils/api.js` 增加令牌读写、`Authorization: Bearer` 请求头、401 自动清理令牌并回到登录页；`app.js` 启动时恢复登录态；首页 / 祭拜 / 记录页在未登录时统一跳回登录页；开发版额外提供「离线体验」入口（走本机演示数据）。协议勾选为登录前置条件，登录页内可直接查看《隐私政策》《用户协议》。
- **后端**：新增 `users` / `sms_codes` 两张表与 `AuthController` / `AuthService` / `AuthInterceptor`；`POST /api/auth/sms-code` 发验证码（60 秒冷却、单号每日 10 次上限、5 分钟过期、一次性使用、错误 5 次锁定），`POST /api/auth/login` 校验后签发 30 天令牌，`GET /api/auth/profile`、`POST /api/auth/logout`；除健康检查、预设角色列表与登录注册接口外，所有 `/api/**` 接口都要求有效令牌，缺失返回 `401 AUTH_REQUIRED`。
- **短信通道**：抽象为 `SmsSender` 接口，默认 `LogSmsSender`（验证码写入后端日志，供自测），另提供 `HttpSmsSender`（POST 到自建短信网关）；生产环境接入云短信后，`SMS_EXPOSE_CODE` 必须保持 `false`。
- **数据归属**：按需求**不迁移**登录前的匿名数据；登录后仍以设备标识 `client_id` 隔离数据，账号与设备绑定关系记录在 `users` 表，后续如需跨设备同步可在其上扩展。

验证：后端 JUnit **14/14**（原 10 项 + 登录流程 4 项）；客户端数据层 23/23；页面流程演示模式 25/25、真实 MySQL 后端 24/24；小程序静态校验 7 页 0 错 0 警；微信开发者工具真机预览编译通过（主包 685KB）。


---

## 十四、微信一键登录（openid 免登，替代手机号登录）

按产品调整，登录方式由「手机号 + 短信验证码」改为**微信免登**：小程序调用 `wx.login` 拿 code，后端用 code 调微信官方 `jscode2session` 换取 openid，落库后签发令牌。

- **后端**：新增 `WxSessionService`（调用 `https://api.weixin.qq.com/sns/jscode2session`，AppSecret 只存服务端）与 `POST /api/auth/wx-login`；`users` 表新增 `openid`（唯一索引）、`nickname`、`avatar_url`，并将 `phone` / `phone_masked` 改为可空（微信免登不再强制手机号）。同一 openid 再次登录命中同一账号，不重复建号。
- **配置**：服务端 `.env` 增加 `WX_APPID`（小程序 AppID）、`WX_SECRET`（AppSecret，严禁下发客户端）、`WX_MOCK`（仅测试用，跳过微信接口换取 openid）。
- **前端**：登录页改为「微信一键登录」+ 可选昵称，去掉手机号与验证码输入；隐私政策与用户协议同步改为微信登录口径（不再声明收集手机号）。
- **短信通道**：后端短信验证码能力保留但前端已不启用（服务器 `SMS_EXPOSE_CODE` 已置为 false），可作为后续「手机号绑定/找回」备用。

验证：后端 JUnit **15/15**（新增微信免登建号与幂等用例）；客户端数据层 23/23；页面流程演示模式 24/24、真实 MySQL 后端 23/23；静态校验 7 页 0 错 0 警；开发者工具真机预览编译通过（主包 684KB）。线上已部署并实测：未登录业务接口 401、未配 AppSecret 时 `WX_CONFIG_MISSING`、配置后即可换取 openid 建号。

> ⚠️ 微信小程序 request 合法域名必须是**已备案域名 + HTTPS**，服务器未备案域名的访问会被云厂商拦截（实测未备案域名返回 302、IP 直连正常），因此上线前必须准备已备案域名并解析到服务器。

---

## 十五、微信云托管通道（备案未通过时的免备案上线路径）

因 ICP 备案尚未通过，而微信 `wx.request` 的 request 合法域名**强制要求已备案 + HTTPS**，改走**微信云托管（CloudBase Run）**：官方文档明确「小程序/公众号可使用 CallContainer，无需域名，因此不需要在 mp 管理后台配置服务器域名，从而一开始就无需申请域名，也无需备案」，且微信会在请求头注入 `X-WX-OPENID`，后端可直接取 openid 建号。

- **前端云托管通道已启用**：`utils/config.js` 的 `CLOUD_ENV_ID = 'shangxiang-api-d3gtzczxw592b96fa'`、`CLOUD_SERVICE_NAME = 'shangxiang-api'`；`app.js` 在 `onLaunch` 中调用 `wx.cloud.init({ env: CLOUD_ENV_ID })`；`utils/api.js` 走 `wx.cloud.callContainer` 时附带 `X-WX-SERVICE: shangxiang-api` 请求头，路径映射为 `/api/...`，GET 参数转 query（云环境 ID 留空时自动回退 `wx.request`）。登录统一入口 `api.loginByWeixin()`：云托管通道不传 code（后端读请求头 openid），普通环境仍走 `wx.login` + `jscode2session`。
- **后端**：`POST /api/auth/wx-login` 支持两种取 openid 的方式——请求体 `code`（`jscode2session`）或请求头 `X-WX-OPENID`（云托管注入）；两者都缺失才报错。
- **部署资产**：仓库根目录 `Dockerfile` 为多阶段构建（`maven:3.9-eclipse-temurin-8` 编译 → `eclipse-temurin:8-jre` 运行，监听 `PORT`，默认 80），供云托管代码部署直接使用；`deploy/cloudrun/` 另含 `Dockerfile`、`build.sh`（拷贝预构建 jar）与 `README.md`（控制台步骤、环境变量清单、上线检查表、安全提醒）。
- **服务器**：沿用现有 MySQL。轻量云 `docker-compose.yml` 已将 3306 暴露到宿主机，并新建**专用账号** `sx_app`（仅授权 `shangxiang.*`，非 root），密码保存在服务器 `.env` 的 `CLOUD_DB_PASSWORD`；`miniprogram/utils/config.js` 填入云环境 ID 后即可切换通道，无需在微信后台配置任何服务器域名。

验证：后端 JUnit 15/15；客户端数据层 23/23；页面流程演示 24/24、真实 MySQL 后端 23/23；静态校验 7 页 0 错 0 警；开发者工具真机预览编译通过（主包 685KB）；线上实测带 `X-WX-OPENID` 头的免登请求成功建号并签发令牌（令牌访问业务接口 200）。
