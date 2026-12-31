# 微信云托管部署指南（免域名、免备案上线）

微信云托管（CloudBase Run）通过微信私有协议调用（`wx.cloud.callContainer`），**不需要配置 request 合法域名，也不需要域名备案**，
这是备案未通过时唯一能正常提审上线的官方路径。

官方依据：微信开放文档《微信云托管开发常识》——「小程序/公众号可使用 CallContainer，无需域名，因此不需要在 mp 管理后台配置服务器域名，
从而一开始就无需申请域名，也无需备案」，且「后端服务可以直接从 HTTP header 中获取 openid 等信息」。

---

## 一、前置条件

| 项目 | 值 / 说明 |
|---|---|
| 云环境 ID | 开通云开发后可见（云托管 → 环境 → 基础配置），填入小程序 `config.js` 的 `CLOUD_ENV_ID` |
| 服务名 | 建议 `shangxiang-api`，与小程序 `config.js` 的 `CLOUD_SERVICE_NAME` 一致 |
| 数据库 | 沿用现有轻量云 MySQL `111.229.194.201:3306`，库名 `shangxiang` |
| 数据库账号 | `sx_app` / 密码见服务器 `/root/data/lxz/shangxiang/.env` 的 `CLOUD_DB_PASSWORD`（**仅授权 `shangxiang.*` 库，非 root**） |
| 安全组 | 轻量云防火墙需放行 **TCP:3306**（云托管从 VPC 出公网访问） |
| 云托管出网 | 若实例所在 VPC 无公网出网能力，需在云托管「服务设置」开启公网访问 / 配置 NAT |

---

## 二、打包镜像

```bash
cd server && mvn -DskipTests package
bash deploy/cloudrun/build.sh        # 生成 deploy/cloudrun/shangxiang-server.jar
```

`deploy/cloudrun/` 目录内含：

- `Dockerfile`（基于 `eclipse-temurin:8-jre`，监听 `PORT` 环境变量，Spring Boot 通过 `server.port=${PORT:3000}` 自动跟随）；
- `shangxiang-server.jar`（构建产物，由 `build.sh` 拷贝）。

---

## 三、创建云托管服务

### 方式 A：本地构建镜像并推送到 TCR（推荐，无需代码托管）

```bash
# 1. 构建（需与云托管运行时一致：amd64 / linux）
cd deploy/cloudrun
docker build -t shangxiang-server:1.0.0 .

# 2. 登录 TCR（腾讯云镜像仓库个人版，需在控制台获取登录凭证）
docker login ccr.ccs.tencentyun.com

# 3. 打标签并推送
docker tag shangxiang-server:1.0.0 ccr.ccs.tencentyun.com/<你的命名空间>/shangxiang-server:1.0.0
docker push ccr.ccs.tencentyun.com/<你的命名空间>/shangxiang-server:1.0.0
```

随后在云托管控制台新建服务 → 部署方式选「镜像」→ 选择上述镜像。

### 方式 B：云托管「代码部署」

仓库根目录已提供多阶段 `Dockerfile`（云端自动 Maven 打包，无需先提交 jar）和 `.dockerignore`。
微信云托管控制台「选择代码」→ 绑定 GitHub 仓库 → 选 `LiXinZe0427/shangxiang` / `main` / 端口 `80` 即可；
**注意：该提示写明「私有仓库请使用 CLI 工具」，如仓库仍为私有，需先改为公开，或改用 `wxcloud run:deploy` CLI 部署。**

---

## 四、服务配置

**环境变量**（云托管 → 服务 → 配置 → 环境变量）：

```
DB_HOST=111.229.194.201
DB_PORT=3306
DB_USER=sx_app
DB_PASSWORD=<服务器 .env 中的 CLOUD_DB_PASSWORD>
DB_NAME=shangxiang
INCENSE_BURN_SECONDS=1800
AUTH_TOKEN_TTL_DAYS=30
WX_APPID=wxf47d3c91e2e2aa18
WX_SECRET=<公众平台 AppSecret>
```

**规格建议**：CPU 0.5–1 核、内存 512MB–1GB（Spring Boot 8 需要 ≥512MB 堆）；**最小副本建议设为 1**——
设为 0 时冷启动需 10–30 秒，而小程序 `callContainer` 超时上限为 15 秒，容易首次请求超时。

**公网访问**：关闭即可（小程序走私有协议通道，不需要公网域名）。开放公网仅用于排查问题，注意默认公网域名不适合生产。

---

## 五、小程序端接入

`miniprogram/utils/config.js`：

```js
const CLOUD_ENV_ID = '<你的云环境 ID>';        // 留空则继续走 wx.request
const CLOUD_SERVICE_NAME = 'shangxiang-api';
```

填写后：

- 所有请求经 `wx.cloud.callContainer` 发出，路径自动映射为 `/api/...`；
- 微信在请求头注入 `X-WX-OPENID`，后端据此建号（无需 `wx.login` + `jscode2session`）；
- 登录接口改为 `POST /api/auth/wx-login`（不传 code），后端优先使用请求头 openid；
- 未配置 `CLOUD_ENV_ID` 时行为与现在完全一致（开发版仍走 `http://111.229.194.201/api`），便于灰度对比。

改完重新上传版本即可，**不需要在微信后台配置任何服务器域名**。

---

## 六、上线检查清单

- [ ] 轻量云防火墙放行 TCP:3306，来源 0.0.0.0/0（云托管出口 IP 不固定；因此务必使用专用账号 `sx_app` + 强密码，切勿用 root 暴露公网）
- [ ] 云托管服务环境变量已配置，`WX_SECRET` 已填
- [ ] 小程序 `config.js` 的 `CLOUD_ENV_ID` 已填
- [ ] 云托管最小副本 ≥1，避免冷启动超时
- [ ] 重新上传版本 → 体验版验证登录与上香流程 → 提交审核
- [ ] 审核通过后发布；正式版同样无需配置 request 合法域名

## 七、安全提醒

把 MySQL 暴露到公网是本方案的必要妥协（云托管与轻量云暂不同 VPC 时无法走内网）。建议：

1. 只用 `sx_app` 专用账号，权限限定 `shangxiang.*`；
2. 密码使用 20 位随机串（已生成并保存在服务器 `.env`）；
3. 上线稳定后，把数据库迁移到**腾讯云数据库 MySQL（CDB）**，与云托管同 VPC 内网互通，即可关闭公网 3306；
4. 或将轻量云接入 VPC，通过云联网与云托管打通内网直连。
