#!/usr/bin/env bash
# 一键发布香云柱后端到测试服务器
#
# 用法：
#   DEPLOY_HOST=111.229.194.201 bash deploy/deploy.sh
#
# 前置条件：已配置 SSH 免密（推荐把本机 ~/.ssh/id_rsa.pub 加入服务器
# /root/.ssh/authorized_keys），否则需自行处理密码交互。
#
# 脚本做的事：
#   1. 备份服务器上的旧 jar
#   2. 上传本地 server/target/shangxiang-server.jar
#   3. 幂等执行建表/迁移（--app.db.init=true）
#   4. 重建并重启 app 容器
#   5. 调健康检查确认新版本可用
set -euo pipefail

HOST="${DEPLOY_HOST:-111.229.194.201}"
USER_NAME="${DEPLOY_USER:-root}"
REMOTE_DIR="${DEPLOY_DIR:-/root/data/lxz/shangxiang}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
JAR="${ROOT_DIR}/server/target/shangxiang-server.jar"

if [ ! -f "${JAR}" ]; then
  echo "找不到后端 jar：${JAR}"
  echo "请先执行：cd server && mvn -DskipTests package"
  exit 1
fi

echo "==> 打包产物：${JAR}"
echo "==> 目标服务器：${USER_NAME}@${HOST}:${REMOTE_DIR}"

echo "==> 备份并上传新 jar"
ssh "${USER_NAME}@${HOST}" "cd '${REMOTE_DIR}' && cp -f shangxiang-server.jar shangxiang-server.jar.bak-\$(date +%Y%m%d-%H%M%S) 2>/dev/null || true"
scp "${JAR}" "${USER_NAME}@${HOST}:${REMOTE_DIR}/shangxiang-server.jar"

echo "==> 幂等建表 / 迁移（users、sms_codes 等新表）"
ssh "${USER_NAME}@${HOST}" "cd '${REMOTE_DIR}' && docker compose run --rm app --app.db.init=true --spring.main.web-application-type=none"

echo "==> 重建并重启后端容器"
ssh "${USER_NAME}@${HOST}" "cd '${REMOTE_DIR}' && docker compose build app && docker compose up -d app"

echo "==> 等待服务就绪并检查健康接口"
for i in $(seq 1 30); do
  if ssh "${USER_NAME}@${HOST}" "curl -fsS http://127.0.0.1:3000/api/health" >/dev/null 2>&1; then
    echo "健康检查通过："
    ssh "${USER_NAME}@${HOST}" "curl -fsS http://127.0.0.1:3000/api/health"
    echo
    echo "==> 部署完成"
    exit 0
  fi
  sleep 2
done

echo "健康检查未通过，请查看：ssh ${USER_NAME}@${HOST} 'cd ${REMOTE_DIR} && docker compose logs --tail=100 app'"
exit 1
