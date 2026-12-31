# 香云柱后端 Docker 部署说明

服务器：`111.229.194.201`（CentOS 7.6 x86_64，2C2G），部署目录 `/root/data/lxz/shangxiang`。

## 环境与版本

| 组件 | 版本 | 说明 |
|---|---|---|
| Docker CE | 26.1.4（el7 最后版本） | 安装源：mirrors.aliyun.com/docker-ce；数据目录 `/root/data/lxz/docker` |
| Docker Compose | v2.27.1（插件） | `docker compose` |
| MySQL | 8.0.40 容器 | 数据卷 `./mysql-data`，不对公网暴露端口 |
| Java 运行时 | Eclipse Temurin 8 JRE（Java 1.8.0_514） | 后端 jar 为 Java 8 字节码 |
| Spring Boot | 2.7.18 | `shangxiang-server:1.0.0` 镜像 |
| Nginx | 1.27-alpine 容器 | 监听 80，反向代理到 app:3000 |

## 目录结构

```text
/root/data/lxz/
├── docker/                 # Docker data-root（镜像、容器层）
└── shangxiang/
    ├── .env                # 端口、数据库密码等（chmod 600）
    ├── Dockerfile
    ├── docker-compose.yml
    ├── nginx/default.conf
    ├── shangxiang-server.jar
    └── mysql-data/         # MySQL 持久化数据
```

## 访问地址

- 后端 API：`http://111.229.194.201/api`（健康检查 `GET /api/health`）
- 仅服务器本机：`http://127.0.0.1:3000/api`

## 常用命令

```bash
cd /root/data/lxz/shangxiang
docker compose ps                 # 查看容器状态
docker compose logs -f app        # 后端日志
docker compose logs -f mysql      # 数据库日志
docker compose restart app        # 重启后端
docker compose down               # 停止（数据保留）
docker compose up -d              # 启动

# 更新后端 jar 后重新构建并启动
docker compose build app && docker compose up -d app

# 数据库备份
docker exec shangxiang-mysql sh -c 'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction --default-character-set=utf8mb4 shangxiang' > backup_$(date +%F).sql
```

## 首次/升级初始化数据库

正常启动会自动建表；如需重新执行表结构与种子初始化（幂等）：

```bash
cd /root/data/lxz/shangxiang
docker compose run --rm app --app.db.init=true --spring.main.web-application-type=none
```

## 上线前还需处理

- 微信小程序正式环境要求 HTTPS + 已备案域名：申请域名并备案 → 解析到 `111.229.194.201` → 在 Nginx 配置 443 证书（需在云安全组放行 443）→ 把 `miniprogram/utils/config.js` 的 `API_BASE_URL` 改为 `https://域名/api`，并在微信公众平台配置 request 合法域名。
- 修改 `.env` 中 `INCENSE_BURN_SECONDS` 可调整一炷香燃烧时长（默认 1800 秒），需 `docker compose up -d app` 生效。
- 数据库密码保存在服务器 `/root/data/lxz/shangxiang/.env`（root 权限 600）。

## 手机号注册登录（新增）

小程序首次进入需手机号验证码登录，未注册的手机号在首次登录时自动创建账号。后端新增：

- 数据表：`users`（手机号账号与登录令牌）、`sms_codes`（验证码记录，一次性使用、5 分钟过期）；
- 接口：`POST /api/auth/sms-code`（发送验证码）、`POST /api/auth/login`（校验并签发令牌）、`GET /api/auth/profile`（账号信息）、`POST /api/auth/logout`（退出登录）；
- 鉴权：除 `/api/health`、`/api/deities`、`/api/auth/sms-code`、`/api/auth/login` 外，所有 `/api/**` 接口都必须带 `Authorization: Bearer <token>`，缺失或失效返回 `401 AUTH_REQUIRED`。

### 升级步骤

```bash
cd /root/data/lxz/shangxiang
# 1. 上传新的 shangxiang-server.jar
# 2. 建表（幂等，安全可重复执行）
docker compose run --rm app --app.db.init=true --spring.main.web-application-type=none
# 3. 在 .env 中追加短信配置
# 4. 重建并重启后端
docker compose build app && docker compose up -d app
```

### 短信通道配置

在 `/root/data/lxz/shangxiang/.env` 追加：

```dotenv
# log：验证码写入后端日志（docker compose logs app 查看），仅适合自测
SMS_PROVIDER=log
# http：POST {"phone","code","ttlSeconds"} 到你的短信网关，2xx 视为成功
SMS_HTTP_ENDPOINT=
SMS_HTTP_TOKEN=
SMS_EXPOSE_CODE=false
SMS_CODE_LENGTH=6
SMS_CODE_TTL_SECONDS=300
SMS_RESEND_INTERVAL_SECONDS=60
SMS_DAILY_LIMIT=10
AUTH_TOKEN_TTL_DAYS=30
```

- 生产环境建议接入云短信（阿里云 / 腾讯云）：实现 `server/.../service/SmsSender.java` 接口并注册为 Spring Bean，或使用 `http` 通道对接自建短信网关；
- 体验版自测可临时设 `SMS_EXPOSE_CODE=true`，验证码会直接回传到小程序前端（**正式发布前务必改回 false**）；
- 公众平台需在「用户隐私保护指引」中声明收集手机号，并在小程序内提供《隐私政策》与《用户协议》入口（已内置在登录页）。


## 微信小程序免登（openid）

后端新增 `POST /api/auth/wx-login`：小程序 `wx.login` 的 code → 微信 `jscode2session` → openid → 自动建号 → 签发令牌（30 天）。除 `/api/health`、`/api/deities`、`/api/auth/wx-login`、`/api/auth/login`、`/api/auth/sms-code` 外，其余接口都要求 `Authorization: Bearer <token>`。

`.env` 需要追加：

```dotenv
WX_APPID=wxf47d3c91e2e2aa18
WX_SECRET=在公众平台「开发管理 → 开发设置 → AppSecret」获取
WX_MOCK=false
```

- `WX_SECRET` 只保存在服务器，绝不能写进小程序代码或提交到仓库；
- `WX_MOCK=true` 时跳过微信接口（仅本地/测试环境自测）；
- 登录成功后 `users` 表按 `openid` 唯一索引关联账号；`users.phone` 已改为可空（微信免登不需要手机号）。

## 关于域名与 HTTPS（重要）

- 微信小程序的 request 合法域名必须**已备案**且为 HTTPS，IP 不能作为合法域名；
- 腾讯云等云厂商会拦截**未备案域名**的 80/443 访问（实测：未备案域名请求返回 302，IP 直连返回 200），因此 Let's Encrypt 的 HTTP-01 验证也会失败；
- 正确做法：使用已备案域名 → A 记录解析到 `111.229.194.201` → 云安全组放行 443 → 执行 `enable-https.sh` 签发证书并启用 443 → 在公众平台「服务器域名」加入该域名。
