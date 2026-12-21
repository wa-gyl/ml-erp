"""Run inside a network-disabled Python container on the owner's PC."""
import base64
import hashlib
import os
import secrets
from getpass import getpass
from pathlib import Path
import sys


def new_login():
    while True:
        password = getpass("设置 ERP owner 密码（12–256 位，输入时不显示）: ")
        if not 12 <= len(password) <= 256:
            print("长度不符合要求，请重新输入。")
        elif password != getpass("再次输入密码: "):
            print("两次密码不同，请重试。")
        else:
            break
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 << 20)
    return {"OWNER_PASSWORD_HASH": salt.hex() + ":" + digest.hex(), "JWT_SECRET": secrets.token_hex(48)}


def configure(reset):
    os.umask(0o077)
    path = Path(".env")
    if reset:
        if not path.exists() or "ERP_LOCAL_WINDOWS=1" not in path.read_text().splitlines():
            raise SystemExit("只能重设本机启动器创建的账号。")
        if input("重设 owner 密码并使旧会话失效？输入 YES 确认: ") != "YES":
            raise SystemExit("未修改密码。")
        lines = path.read_text().splitlines()
        values = new_login()
    else:
        if path.exists():
            raise SystemExit("已有 .env，停止初始化，避免覆盖密钥。")
        lines = Path(".env.example").read_text().splitlines()
        values = new_login()
        values.update(POSTGRES_PASSWORD=secrets.token_hex(24), MINIO_ROOT_PASSWORD=secrets.token_hex(24),
                      ML_TOKEN_KEY=base64.urlsafe_b64encode(secrets.token_bytes(32)).decode(),
                      APP_ENV="production")
        lines.append("ERP_LOCAL_WINDOWS=1")
    lines = [key + "=" + values[key] if (key := line.partition("=")[0]) in values else line for line in lines]
    temp = path.with_name(".env.local-tmp")
    with temp.open("x", encoding="utf-8") as output:
        output.write("\n".join(lines) + "\n")
    temp.replace(path)
    print("本机登录配置已保存。请妥善备份 .env。")


if __name__ == "__main__":
    configure("--reset" in sys.argv)
