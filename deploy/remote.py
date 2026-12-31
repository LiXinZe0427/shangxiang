#!/usr/bin/env python
"""通过 SSH 在香云柱测试服务器上执行命令 / 上传文件。

密码只从环境变量 DEPLOY_PASSWORD 读取，不写入任何文件。

用法：
    DEPLOY_PASSWORD='***' python deploy/remote.py exec "cd /root/data/lxz/shangxiang && docker compose ps"
    DEPLOY_PASSWORD='***' python deploy/remote.py upload server/target/shangxiang-server.jar
    DEPLOY_PASSWORD='***' python deploy/remote.py deploy     # 一键发布（上传+建表+重启+健康检查）
"""
import os
import sys
import time

import paramiko

HOST = os.environ.get("DEPLOY_HOST", "111.229.194.201")
USER = os.environ.get("DEPLOY_USER", "root")
PASSWORD = os.environ.get("DEPLOY_PASSWORD", "")
REMOTE_DIR = os.environ.get("DEPLOY_DIR", "/root/data/lxz/shangxiang")
LOCAL_JAR = os.environ.get(
    "LOCAL_JAR",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "server", "target", "shangxiang-server.jar"),
)

# 服务器 .env 中需要写入的短信与登录配置（体验版自测：验证码直接回传前端）
ENV_LINES = [
    "SMS_PROVIDER=log",
    "SMS_HTTP_ENDPOINT=",
    "SMS_HTTP_TOKEN=",
    "SMS_EXPOSE_CODE=true",
    "SMS_CODE_LENGTH=6",
    "SMS_CODE_TTL_SECONDS=300",
    "SMS_RESEND_INTERVAL_SECONDS=60",
    "SMS_DAILY_LIMIT=10",
    "AUTH_TOKEN_TTL_DAYS=30",
]
ENV_KEYS = [line.split("=", 1)[0] for line in ENV_LINES]


def connect():
    if not PASSWORD:
        raise SystemExit("缺少环境变量 DEPLOY_PASSWORD")
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(HOST, username=USER, password=PASSWORD, timeout=25, allow_agent=False, look_for_keys=False)
    return client


def run(client, command, check=True, timeout=1800):
    print(f"$ {command}")
    stdin, stdout, stderr = client.exec_command(command, timeout=timeout)
    out = stdout.read().decode("utf-8", "replace")
    err = stderr.read().decode("utf-8", "replace")
    code = stdout.channel.recv_exit_status()
    if out:
        print(out.rstrip())
    if err.strip():
        print(err.rstrip(), file=sys.stderr)
    if check and code != 0:
        raise SystemExit(f"命令失败（退出码 {code}）：{command}")
    return code, out


def upload(client, local_path, remote_path):
    print(f"上传 {local_path} → {remote_path}")
    sftp = client.open_sftp()
    tmp_path = remote_path + ".new"
    sftp.put(local_path, tmp_path)
    sftp.close()
    return tmp_path


def deploy(client):
    jar_tmp = upload(client, LOCAL_JAR, f"{REMOTE_DIR}/shangxiang-server.jar")
    run(client, f"cd {REMOTE_DIR} && cp -f shangxiang-server.jar shangxiang-server.jar.bak-$(date +%Y%m%d-%H%M%S) 2>/dev/null || true")
    run(client, f"cd {REMOTE_DIR} && mv -f {jar_tmp} shangxiang-server.jar && ls -lh shangxiang-server.jar")
    run(client, f"cd {REMOTE_DIR} && docker compose run --rm app --app.db.init=true --spring.main.web-application-type=none")

    # 更新 .env：先移除同名旧配置再追加，保持幂等；不打印 .env 内容
    removals = ";".join(f"/^{key}=/d" for key in ENV_KEYS)
    run(
        client,
        f"cd {REMOTE_DIR} && cp -f .env .env.bak-$(date +%Y%m%d-%H%M%S) && sed -i '{removals}' .env "
        f"&& printf '%s\\n' " + " ".join(f"'{line}'" for line in ENV_LINES) + " >> .env && chmod 600 .env "
        f"&& grep -c '^SMS_\\|^AUTH_' .env",
    )

    run(client, f"cd {REMOTE_DIR} && docker compose build app && docker compose up -d app")
    for _ in range(40):
        code, _ = run(client, "curl -fsS http://127.0.0.1:3000/api/health", check=False, timeout=60)
        if code == 0:
            break
        time.sleep(3)
    else:
        raise SystemExit("健康检查未通过")
    run(client, f"cd {REMOTE_DIR} && docker compose ps")


def main():
    action = sys.argv[1] if len(sys.argv) > 1 else "exec"
    client = connect()
    try:
        if action == "exec":
            run(client, sys.argv[2])
        elif action == "upload":
            upload(client, sys.argv[2] if len(sys.argv) > 2 else LOCAL_JAR,
                   f"{REMOTE_DIR}/{os.path.basename(sys.argv[2] if len(sys.argv) > 2 else LOCAL_JAR)}")
        elif action == "deploy":
            deploy(client)
        else:
            raise SystemExit(f"未知操作：{action}")
    finally:
        client.close()


if __name__ == "__main__":
    main()
