"""Offline demo only. Samples are not an authoritative tariff schedule."""
import json
import re
from pathlib import Path

CATALOG = json.loads(Path(__file__).with_name("ncm_catalog.json").read_text(encoding="utf8"))
if len(CATALOG) != 200 or not all(re.fullmatch("[0-9]{8}", key) for key in CATALOG):
    raise ValueError("NCM 样本目录无效")

# Title clue, alternatives to check, evidence the reviewer should supply.
RULES = [
    ("耳机|耳塞|headphone|fone de ouvido", ("85183000", "85181090", "85182990"), "是否带独立麦克风"),
    ("保温|水杯|garrafa", ("96170010", "73239300", "39241000"), "内胆材质与真空结构"),
    ("音箱|影音", ("85182100", "85182200", "85184000"), "扬声器数量与主功能"),
    ("手表", ("85176259", "91021220", "91021900"), "独立通信能力"),
    ("台灯", ("94052100", "94052900", "94054200"), "光源类型"),
    ("键盘|teclado", ("84716052", "84716090"), "是否集成触控板"),
    ("跑鞋|运动鞋", ("64041100", "64041900", "64029990"), "鞋面与鞋底材质"),
    ("相机", ("90064000", "90065990", "85258929"), "成像介质"),
]


class FakeNcmProvider:
    def suggest(self, sku):
        keys = [k for k, desc in CATALOG.items() if desc in sku.name][:3]
        missing = [] if keys else ["商品用途", "主要材质"]
        for pattern, group, parameter in RULES:
            if re.search(pattern, sku.name, re.I):
                keys = [key for key in group if key in CATALOG]
                missing = [parameter]
                break
        candidates = []
        for i, key in enumerate(keys):
            desc = CATALOG[key]
            exact = desc in sku.name
            reason = f"标题直接匹配「{desc}」" if exact else f"同类商品可能归入{desc}，需核对{missing[0]}"
            candidates.append(dict(ncm=key, desc=desc, confidence=(0.94 if exact else 0.76, 0.58, 0.36)[i],
                                   reason=reason))
        return dict(sku_id=sku.id, candidates=candidates, missing=missing, needs_review=True)
