# Mercado Livre ERP · M1

巴西单店运营骨架。需要 Docker Engine、Docker Compose v2（支持 --wait）、GNU Make 和空闲的 8080 端口。在仓库根目录首次运行以下三条命令。

```bash
cp .env.example .env
make up
make migrate
```

访问 [首页](http://localhost:8080/) 和 [健康检查](http://localhost:8080/healthz)。正常时返回 HTTP 200 和 status、version、db 三个字段。健康检查执行 SELECT 1，不依赖表迁移。直接执行 docker compose up 也可启动服务，首次仍需另行迁移。

## 验证与停止

- make test 在已启动并完成迁移的容器内执行 pytest 和 Web lint。契约测试连接真实 PostgreSQL，在回滚事务中验证重复幂等键被拒。
- docker compose exec -T api alembic current 应显示 0004_settings (head)。make migrate 可以重复执行。已发布结构只增不改，禁止破坏性降级。
- docker compose down 停止容器并保留数据卷。已有 .env 时不要重新复制示例覆盖它。

## 目录与边界

- apps/web 使用 Next.js 14 App Router、TypeScript、Tailwind 3 和 shadcn/ui Card，只有占位首页。
- apps/api 使用 FastAPI、SQLAlchemy 和 Alembic。首次迁移启用 vector，创建 sku、orders 和 external_ops 空表。0002 增加单店范围、sku_cost、raw_payload 和 ml_credential。Redis、Arq、MinIO 尚无业务任务。
- infra 提供六个 Compose 服务，只有 Caddy 绑定本机端口。根目录 .env 中的 COMPOSE_FILE 定位 Compose 文件。
- POST /api/{shipping|invoice|tax}/{方法名} 对应 integrations 下八个协议方法。三个 FEATURE_ 开关默认关闭，返回 501。M0 没有真实 provider、审批流程或 outbox 消费者。详见 [ADR 0001](docs/adr/0001-defer-shipping-tax.md)。

## 本地限制

示例数据库和 MinIO 密码仅供本地使用。ML 凭证保持空白。不要提交 .env。Next.js 14 和固定摘要的 Bitnami Legacy MinIO 归档镜像存在维护风险，上线前须复核版本与安全更新。M1 不提供公网入口或生产 TLS。

## 错误诊断

本地示例使用 APP_ENV=development。已有 .env 请补上该变量并重新运行 make up。未设置时默认 production，不注册 GET /api/v1/_diag/errors。开发环境只在 API 单进程内保留最近 50 条记录，重启清空。抽屉打开时合并服务端和当前页面记录，按 trace_id 去重。生产环境仅展示当前页面捕获的错误。

浏览器访问首页后，在控制台运行 `fetch("/api/shipping/create_label", {method:"POST"})`。关闭开关时应出现 501 提示。点击提示或右上角「诊断」，点击 trace_id 复制，用 `docker compose logs --no-log-prefix api | grep -F '替换成复制的trace_id'` 核对 JSON 日志。复制需要 localhost 或 HTTPS。

全局捕获同源 /api/ 和 /healthz 的 fetch 错误、脚本错误及未处理的 Promise 拒绝。客户端通过 POST /api/v1/client-errors 上报分类、路径、状态和 trace_id，无 HTTP 响应时状态用 0 表示。断网时仍显示本地记录，上报失败不重试。服务端错误响应含 code、message、trace_id、detail，响应头 X-Trace-Id 与日志一致。

BI 页面实测截图 · [经营总览](docs/screenshots/bi-home.png) · [即时分析](docs/screenshots/bi-realtime.png) · [历史分析](docs/screenshots/bi-history.png)

## M1 · 单 owner API

本轮保留首页与诊断抽屉，只增加后端接口。身份来源与表约束见 [ADR 0002](docs/adr/0002-single-tenant-first.md)。

首次启动并迁移后，在交互终端运行 `docker compose exec api python -m app.auth`，输入 12 至 256 字符的 owner 密码。把生成的三行替换到本地 .env 对应变量，运行 `docker compose up -d --wait api`。不提供默认密码。请单独备份 ML_TOKEN_KEY，已有凭证时不可直接换密钥。未配置 ML 参数不影响 SKU 接口。

所有业务请求使用 Authorization Bearer，登录令牌一小时过期。写入和发起授权须由 owner 在确认后显式附加 X-Owner-Approve: true。该确认只代表当前单用户批准，无独立审批人。不得传入 tenant_id、store_id。

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | /api/v1/auth/login | JSON 提交 username 为 owner 和 password，取得 access_token |
| POST / GET | /api/v1/skus | 新增或列出 SKU，新增传 sku_code、name |
| GET | /api/v1/skus/{id} | 查看单个 SKU |
| POST / GET | /api/v1/skus/{id}/costs | 追加成本或按新增顺序倒序查看历史 |
| POST | /api/v1/skus/{id}/quote | 按最新成本试算，传 {} 使用默认值，或指定 acos、margin 小数比例 |
| POST | /api/v1/ml/authorize | 启动巴西 ML OAuth，返回 authorization_url 并设置 10 分钟 HttpOnly 状态 Cookie |
| GET | /api/v1/ml/callback | 仅供 ML 回调，校验一次性 state、同浏览器 Cookie 和 PKCE 流程 |
| GET | /api/v1/ml/status | 查看店铺授权状态，无明文平台令牌 |
| POST | /api/v1/ml/refresh | 按需刷新，剩余有效期超过 5 分钟直接返回状态 |

### 成本与定价

使用 cm、kg、USD/CBM 和 CNY。例子为成本接口的 JSON 请求体。

```json
{
  "purchase_cny": "15.00",
  "weight_kg": "0.35",
  "carton": {
    "package_cm": [22, 12, 6],
    "carton_cm": [45, 40, 36],
    "units": 24,
    "usd_per_cbm": "1100.00"
  }
}
```

单件体积取外箱体积除装箱数，单件包装尺寸仅留档。汇率 CNY 0.80、USD 5.40，佣金 12%、退货 2%、默认 ACOS 和目标净利各 15%。中间计算使用 Decimal，固定成本保留原始精度，最终金额四舍五入到分。打包与尾程均按实重向上取档，试算超过 25 kg 返回 422。以中档起算，按最终到分的挂牌价在 19、49、79 三个边界切换，最多修正两次。不收敛返回 422。售价达到 79 后使用 ML_FREE_SHIPPING_BRL（默认 8.00）。

| 实重 | 尾程档 | 固定成本 | 尾程 | 挂牌价 | 净利 | 净利率 |
|---|---|---|---|---|---|---|
| 0.35 kg | 0.5 kg | 31.638 | 8.25 | 71.23 | 10.69 | 15.0% |
| 0.30 kg | 0.3 kg | 31.638 | 8.15 | 71.05 | 10.66 | 15.0% |

旧样例把 0.35 kg 计入 0.3 kg 档。执行已确认的上限规则后，原重量与原挂牌价不能同时满足。

### ML 授权

在 ML 应用配置 PKCE、ML_CLIENT_ID、ML_CLIENT_SECRET，以及与 ML 后台完全一致的 HTTPS 回调地址 ML_REDIRECT_URI，路径为 /api/v1/ml/callback。需要自行提供同源 HTTPS 入口。通过同一浏览器向 authorize 发送带 JWT 和批准头的 POST，再导航到返回地址，回调将使用该浏览器保存的 Cookie。不要用另一个浏览器接收回调。已绑定店铺不能换成其他卖家。

操作记录先写入 external_ops，再由当前请求同步执行。成功响应加密写入 raw_payload，归一化令牌密文存入 ml_credential。仅提供按需 refresh，无后台定时器。超时或结果不确定时禁止重放同一操作，核对店铺后重新授权。自动化测试通过替换 ML 网络边界完成，不使用生产凭证。

## M2.5 · 库存双源（独立于 M2 成本和定价）

先执行 make migrate 升至 0003。使用前述 owner 配置登录 [库存页](http://localhost:8080/inventory)。此分支不启用真实 MCP，也不向业务库灌入演示数据。自有仓仅展示 warehouse 中的 own 档案。

- MCP-A 通过 app/ml_client/inventory.py 读取平台库存，并且仅允许带版本号和幂等键的绝对数量写入。MCP-B 只提供 read。协议、DTO、Fake 和拟定的传输字段位于 integrations/inventory，尚未由真实服务商验证。
- API 的 sources 依赖和 Arq 的 inventory 上下文接收同一类型 Sources。两者默认未接入。未接入时页面禁用同步、手动接口返回 503、定时任务跳过。运行 `docker compose exec api arq app.workers.inventory.WorkerSettings` 可启动独立调度进程，默认 Compose 不额外常驻 worker。平台每 10 分钟、WMS 每 5 分钟，使用完整快照。
- 测试使用事务内显式三向映射。在本阶段不提供仓库及映射编辑功能。sku_mapping 保存两个仓库引用、内部 SKU、item、variant、WMS SKU、覆盖天数和最低保留。无变体必须显式传空串。每条平台链接及变体、每个仓内 WMS SKU 仅可映射一次，避免重复分配。未映射数据不生成目标。
- listing_stock 和 warehouse_stock 按 stock_sync_log 保存快照。stock_target 引用双方快照。唯一合并逻辑在 services/inventory.py。近 7 日销量乘覆盖天数除以 7 后四舍五入，与最低保留量（默认 3）取大。可售上限取 WMS 可用减安全库存和平台容量中的较小值，目标最低为 0。在途不参与计算。
- GET /api/v1/inventory 查看汇总。POST /api/v1/inventory/sync/platform 和 /api/v1/inventory/sync/wms 手动拉取，不触发平台写入。最新同步失败、快照超过相应周期、链接失效或映射不完整时阻止推送。
- POST /api/v1/inventory/targets/{id}/approve 使用 owner JWT 和 X-Owner-Approve: true。人工修改时额外要求 JSON 布尔字段 manual_confirmed 为 true。stock_op、approval 与 external_ops 同事务提交后，当前请求才调用 MCP-A。键为 tenant_id:sku_id:三方仓ID:目标量:圣保罗日期，重复请求返回原操作状态。
- 普通失败首次尝试后最多再试三次，死信 trace_id 可在诊断抽屉查询。版本冲突与失效链接立即停止，不盲重试。回执或后续快照不符显示推送未生效。本阶段不自动恢复进程中断时遗留的 pending 操作，需要人工核对。
- 执行 `docker compose exec -T api python -m pytest -q tests/test_inventory.py tests/test_inventory_mcp.py` 单独验证库存逻辑和 MCP 契约。

## UI v3 · 设置与模拟授权

使用完整 Compose 环境，执行 `make up` 和 `make migrate`。按上方「单 owner API」配置 OWNER_PASSWORD_HASH、JWT_SECRET 与 ML_TOKEN_KEY。前往 [设置](http://localhost:8080/settings) 输入 owner 密码。页面通过仅限设置路径的一小时 HttpOnly Cookie 登录，写入沿用 owner 显式批准。本站使用本地样本，请勿录入生产密钥或真实证书。

- 店铺与平台保存后点击 OAuth 授权，模拟有效期为 6 小时。NF-e 和海外仓需保存后测试连接成功。重新保存会撤销旧验证状态。密钥留空时沿用加密原值。
- NF-e 使用本地测试 PFX / P12 文件（最多 1 MB），读取其中的证书到期日。证书密码仅用于解析，不入库。测试连接可选择模拟超时或凭证无效，等待 1.5 秒后在卡片内显示结果。所有授权、连接、开票、面单与推仓均不访问外部服务。
- 订单页的开票依赖 NF-e，取面单依赖 Mercado Livre，推仓和 3PL 依赖海外仓。取面单和推仓在「更多」中。业务页只查询授权布尔值。[操作日志](http://localhost:8080/settings/log) 按时间倒序展示最近 50 次操作，使用巴西圣保罗时间。
