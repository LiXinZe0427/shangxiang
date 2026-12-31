#!/usr/bin/env bash
# 准备微信云托管（CloudBase Run）构建目录
#
# 用法：
#   cd server && mvn -DskipTests package && bash ../deploy/cloudrun/build.sh
#
# 产物：deploy/cloudrun/shangxiang-server.jar（与 Dockerfile 同目录，供云托管构建镜像）
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
JAR="${ROOT_DIR}/server/target/shangxiang-server.jar"
OUT_DIR="${ROOT_DIR}/deploy/cloudrun"

if [ ! -f "${JAR}" ]; then
  echo "找不到后端 jar：${JAR}"
  echo "请先执行：cd server && mvn -DskipTests package"
  exit 1
fi

cp -f "${JAR}" "${OUT_DIR}/shangxiang-server.jar"
echo "已就绪：${OUT_DIR}/shangxiang-server.jar"
echo "接下来二选一："
echo "  A. 本地 docker build + push 到 TCR，再在云托管选择该镜像"
echo "  B. 把 deploy/cloudrun 目录作为构建上下文提交到代码仓库，用云托管的「代码部署」构建"
