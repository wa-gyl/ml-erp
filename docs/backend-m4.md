# 后端 M4 · 本地账本与店铺设置

从合并 #15 的 milestone/ui-v6 开始。按 README 配置 owner 与 Fernet 密钥 ML_TOKEN_KEY。先启动 Compose，执行 `make migrate`。全新开发库用 `make seed` 初始化演示店铺。顶栏切换本地 API，登录后创建登记单。新账本从空表开始，不自动导入浏览器样本。切回演示模式后，采购和财务沿用浏览器演示，设置只预览。

## 四个入口

| 页面 | 已批准数据 | 口径 |
|---|---|---|
| [采购](screenshots/backend-m4-purchase.png) | 单号、供应商、分类、日期、金额、备注、SKU 数、件数、状态与入库量 | 单号在店内唯一。待下单 → 已下单 → 在途 → 已到仓。在途可分次累计，禁止减少和超收 |
| [FULL 仓费用](screenshots/backend-m4-full.png) | 仓库、日期、费用类型、金额和备注 | 按日期及类型过滤后汇总 |
| [利润分析](screenshots/backend-m4-profit.png) | 收入和成本逐笔登记，保留日期、分类、金额与备注 | 销售额减去平台佣金、尾程、头程、采购成本、打包、广告、退款。净利率以销售额为分母，零销售额显示 —。CSV 使用同一份服务端汇总 |
| [店铺设置](screenshots/backend-m4-settings.png) | 平台、NF-e、海外仓配置与本地验证结果 | 密钥和证书使用 Fernet 加密，证书密码只用于本地解析。密钥只返回末四位。保存后重新验证。未配置密钥时拒绝保存 |

三个账本独立。采购和 FULL 费用不会自动扣入利润，避免把采购付款当作当期销货成本，或重复扣费。BRL 金额使用 Decimal 与 Numeric(12,2)，超过两位小数拒绝。百分比在服务器四舍五入到两位。登记日期为业务日期，筛选含起止日。

## 审批与接口

- GET /api/v1/ops/ledger/{purchase|full|profit} 读取已批准明细和汇总。可选 start、end，FULL 支持 category。
- POST /api/v1/ops/ledger 和 PATCH /api/v1/ops/ledger/purchase/{id} 在请求体带 UUID request_id。设置保存、授权和测试则使用 Idempotency-Key 请求头。重试同一次请求时复用 UUID。重复请求和重复决定返回 409。
- 写请求返回 202。到[审批中心](screenshots/backend-m4-approvals.png)单独批准或拒绝。普通登记可通过明细审批号追溯，采购进度另存每次审批的前后值。单 owner 可分两步操作。每次请求都验证 owner 会话或 Bearer JWT。显式无效的 Authorization 不回退到 Cookie。X-Owner-Approve 不能放行本轮接口。
- 设置审批载荷加密，公开审批和审计只展示脱敏值。模拟连接失败保留批准和失败原因。异常回滚业务记录、审批决定及审计。服务端错误响应的 trace_id 可对照页面和日志。
- 0012_ledger 新增 ledger_entry、可空的 operation_approval.request_id 和店铺范围唯一约束。重复运行 alembic upgrade head 后可执行 alembic check。详见 [OpenAPI](openapi.json)。

## 验收

浏览器测试需要 Python Playwright、Chromium、环境变量 OWNER_PASSWORD 和独立演示库。可设置 BASE_URL 与 CHROMIUM。M4 脚本会提交并批准本地样本，不应在业务库执行。

```bash
make test
node --test apps/web/tests/insights.test.mjs
(cd apps/web && npx tsc --noEmit && npm run build)
python apps/web/tests/ads_ranges.py
python apps/web/tests/insight_flows.py
python apps/web/tests/backend_m2.py
python apps/web/tests/backend_m3.py
python apps/web/tests/backend_m4.py
```
