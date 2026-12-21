"""Create Codespace-local secrets once. Never print credentials in lifecycle logs."""
import base64
import os
from pathlib import Path
import secrets
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "infra"))
from local_setup import new_login

os.umask(0o077)
path = Path(".env")
marker = "ERP_CODESPACE=" + os.environ["CODESPACE_NAME"]
if path.exists():
    lines = path.read_text().splitlines()
    if marker not in lines:
        raise SystemExit("发现其他环境的 .env，已停止以免覆盖现有配置。")
    if "--owner" not in sys.argv:
        sys.exit(0)
    if input("设置或重设 owner 密码，并注销旧会话？输入 YES 确认: ") != "YES":
        raise SystemExit("未修改密码。")
    changes = new_login()
else:
    lines = Path(".env.example").read_text().splitlines() + [marker]
    host = os.environ["GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN"]
    changes = dict(APP_ENV="production", POSTGRES_PASSWORD=secrets.token_hex(24),
                   MINIO_ROOT_PASSWORD=secrets.token_hex(24), JWT_SECRET=secrets.token_hex(48),
                   ML_TOKEN_KEY=base64.urlsafe_b64encode(secrets.token_bytes(32)).decode(),
                   ML_REDIRECT_URI=f"https://{os.environ['CODESPACE_NAME']}-8080.{host}/api/v1/ml/callback")
    if "--owner" in sys.argv:
        changes.update(new_login())

temp = path.with_name(".env.codespace-tmp")
with temp.open("w") as out:
    for line in lines:
        key = line.partition("=")[0]
        print(key + "=" + changes[key] if key in changes else line, file=out)
temp.replace(path)
