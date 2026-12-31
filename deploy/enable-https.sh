#!/usr/bin/env bash
# 为小程序接口域名启用 HTTPS（微信小程序正式版要求 HTTPS + 已备案域名）
#
# 用法（在服务器上执行）：
#   DOMAIN=api.yourdomain.com bash /root/data/lxz/shangxiang/enable-https.sh
#
# 前置条件：
#   1. 域名已解析到本机（dig $DOMAIN 应返回服务器 IP）；
#   2. 云安全组已放行 443；
#   3. 域名已完成 ICP 备案。
#
# 脚本做的事：
#   1. 安装 certbot（若无）并用 standalone 方式签发/续期证书；
#   2. 生成 443 的 nginx 配置（复用现有 /api 与后台代理规则）；
#   3. 通过 docker-compose.override.yml 把证书目录挂进 nginx 容器；
#   4. 重载 nginx 并自检 HTTPS 可用。
set -euo pipefail

DOMAIN="${DOMAIN:?请通过环境变量传入域名，例如 DOMAIN=api.yourdomain.com}"
DIR="/root/data/lxz/shangxiang"
CERT_DIR="/etc/letsencrypt/live/${DOMAIN}"

cd "${DIR}"

echo "==> 1/5 检查域名解析"
RESOLVED="$(dig +short "${DOMAIN}" | tail -n 1)"
SERVER_IP="$(curl -s -m 8 https://api.ipify.org || true)"
echo "    ${DOMAIN} -> ${RESOLVED}（本机外网 IP：${SERVER_IP}）"
if [ -n "${RESOLVED}" ] && [ "${RESOLVED}" != "${SERVER_IP}" ]; then
  echo "    ⚠️ 解析地址与本机 IP 不一致，请确认 DNS 已生效后重试"
fi

echo "==> 2/5 准备 certbot"
if ! command -v certbot >/dev/null 2>&1; then
  if command -v yum >/dev/null 2>&1; then
    yum install -y epel-release >/dev/null 2>&1 || true
    yum install -y certbot >/dev/null 2>&1 || {
      echo "    yum 安装 certbot 失败，改为 pip3 安装"
      pip3 install certbot >/dev/null 2>&1
    }
  else
    pip3 install certbot >/dev/null 2>&1
  fi
fi

echo "==> 3/5 签发证书（standalone，需要短暂停止 nginx）"
docker compose stop nginx >/dev/null 2>&1 || true
certbot certonly --standalone --non-interactive --agree-tos \
  --email admin@$(hostname) --preferred-challenges http \
  -d "${DOMAIN}" || {
    docker compose up -d nginx >/dev/null 2>&1 || true
    echo "证书签发失败：请确认域名已解析到本机、80 端口未被占用、备案已完成"
    exit 1
  }
docker compose up -d nginx >/dev/null 2>&1 || true

echo "==> 4/5 生成 nginx 443 配置与挂载"
cat > "${DIR}/nginx/https.conf" <<EOF
server {
    listen 443 ssl;
    server_name ${DOMAIN};

    ssl_certificate ${CERT_DIR}/fullchain.pem;
    ssl_certificate_key ${CERT_DIR}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_session_cache shared:SSL:10m;

    client_max_body_size 10m;
    server_tokens off;

    location /api/ {
        proxy_pass http://app:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_connect_timeout 5s;
        proxy_send_timeout 30s;
        proxy_read_timeout 30s;
    }

    location / {
        proxy_pass http://admin:8080;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_connect_timeout 5s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
    }
}
EOF

cat > "${DIR}/docker-compose.override.yml" <<'EOF'
services:
  nginx:
    volumes:
      - ./nginx/default.conf:/etc/nginx/conf.d/default.conf:ro
      - ./nginx/https.conf:/etc/nginx/conf.d/https.conf:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro
EOF

echo "==> 5/5 重载 nginx 并自检"
docker compose up -d nginx >/dev/null
docker compose exec nginx nginx -t
sleep 3
curl -fsS "https://${DOMAIN}/api/health" && echo
echo "✅ HTTPS 已启用：https://${DOMAIN}/api"
echo "接下来："
echo "  1) 把 miniprogram/utils/config.js 的 PROD_API_BASE_URL 改为 https://${DOMAIN}/api"
echo "  2) 微信公众平台「开发管理 → 开发设置 → 服务器域名」把 ${DOMAIN} 加入 request 合法域名"
echo "  3) 建议加 crontab 续期：'0 3 * * * certbot renew --quiet --deploy-hook \"cd ${DIR} && docker compose exec nginx nginx -s reload\"'"
