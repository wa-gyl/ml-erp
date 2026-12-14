"""Explicitly import the 50 demo SKUs into an empty local demo store."""
import json
import sys
from getpass import getpass
from pathlib import Path
from urllib.request import Request, urlopen

base = "http://127.0.0.1:" + str(int(sys.argv[1]) if len(sys.argv) > 1 else 8080) + "/api/v1/"
headers = {"Content-Type": "application/json"}


def request(route, body=None):
    data = None if body is None else json.dumps(body).encode()
    with urlopen(Request(base + route, data, headers), timeout=10) as response:
        return json.load(response)


if input("仅限本机演示库。输入 APPROVE 确认导入 50 条模拟商品：") != "APPROVE":
    sys.exit("取消")
token = request("auth/login", dict(username="owner", password=getpass("owner password: ")))["access_token"]
headers.update({"Authorization": "Bearer " + token, "X-Owner-Approve": "true"})
folder = Path(__file__).resolve().parents[1] / "apps/web/mocks"
products = json.loads((folder / "products.json").read_text(encoding="utf8"))
variants = json.loads((folder / "ncm-variants.json").read_text(encoding="utf8"))
rows = [(p["sku"], p["name"]) for p in products]
rows += [(p["sku"] + "-" + str(i), p["name"].split(" · ")[0] + " · " + variant)
         for i, variant in enumerate(variants, 1) for p in products if not p.get("bom")]
existing = {p["sku_code"]: p["name"] for p in request("skus")}
if not existing.items() <= dict(rows[:50]).items():
    sys.exit("检测到非演示商品，停止导入")
for sku, name in rows[:50]:
    if sku not in existing:
        request("skus", dict(sku_code=sku, name=name))
print("50 demo SKUs ready")
