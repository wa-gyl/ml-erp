# Mercado Livre ERP · UI v6 与本地运营 API
## GitHub Codespaces 网页启动

[创建 ML ERP Codespace](https://github.com/codespaces/new?repo=1495774401&ref=codespaces)。确认分支为 `codespaces`，点击 **Create codespace**。首次构建需要几分钟，出现端口提示时打开 **ML ERP · 经营总览**。若未自动打开，在底部「端口 / Ports」找到 **8080**，点击地球图标。保持 Private，只用自己的 GitHub 账号访问。

- Codespaces 默认进入管理员登录。首次使用请保持 8080 为 Private，在网页输入邮箱并两次输入新密码（至少 12 位）。账号保存到当前实例数据库，设置后自动登录并关闭注册。已配置的账号保持不变。
- 每次恢复自动启动 PostgreSQL、Redis、FastAPI、Next.js 和 Caddy。启动中断时在终端运行 `bash .devcontainer/start.sh`。不需要在 Windows 安装 Docker。
- 关掉网页不会立即停止计费。用完请到 [我的 Codespaces](https://github.com/codespaces) 停止，之后恢复同一实例。不要在里面保存生产凭证。重建或删除实例可能丢失数据，重要数据请先备份数据库和 .env。
- HTTPS 回调按当前实例的 8080 域名生成。请保持端口私有。不要公开 .env、数据库或密钥。


### 连接美客多巴西站

1. 管理员登录后打开「店铺授权」，将回调地址原样登记到 Mercado Livre Developers，启用 PKCE 和卖家、订单、商品读取权限。更换 Codespace 后域名会变化。
2. 应用管理员只需配置一次。在 [Codespaces Secrets](https://github.com/settings/codespaces) 添加 ML_CLIENT_ID 和 ML_CLIENT_SECRET，仅授权 wa-gyl/ml-erp，停止后重新启动实例。两个值来自美客多开发者应用，不能使用卖家密码。已有已批准的应用配置在未设置环境变量时继续有效。不要通过聊天或 Git 提交密钥。
3. 返回「店铺授权」，提交卖家数字 ID，批准只读授权，返回授权页进入美客多官网确认。仅在官网输入卖家密码。
4. 在「经营总览」点击「同步本页」。每页最多 20 条订单和 20 个刊登，最多 50 页，按页手动更新。结果加密保存，权限或网络错误时保留旧页。平台库存按刊登展示，不能当作海外仓库存。同步不创建内部 SKU 或发货任务，也不向平台写入。

## 本地部署

巴西单店运营骨架。需要 Docker Engine、Docker Compose v2（支持 --wait）、GNU Make 和空闲的 8080 端口。在仓库根目录首次运行以下三条命令。

```bash
cp .env.example .env
make up
make migrate
```

访问 [首页](http://localhost:8080/) 和 [健康检查](http://localhost:8080/healthz)。正常时返回 HTTP 200 和 status、version、db 三个字段。健康检查执行 SELECT 1，不依赖表迁移。直接执行 docker compose up 也可启动服务，首次仍需另行迁移。

仅在开发演示库运行 `make seed` 导入本地样本。默认仍用浏览器演示模式。点顶栏「切换本地 API」并使用下方单 owner 配置登录，即可在今日行动台、广告流量、订单履约、商品分析、商品与定价、配对管理、税务待确认、库存管理、售后消息、采购、FULL 仓费用、利润登记和店铺设置使用数据库事实与规则洞察，并在审批中心处理变更。详见 [后端第五阶段与剩余模拟页面清单](docs/backend-m5.md)、[后端第四阶段](docs/backend-m4.md)、[后端第三阶段](docs/backend-m3.md)、[后端第二阶段](docs/backend-m2.md)、 [后端第一阶段](docs/backend-m1.md)、[OpenAPI](http://localhost:8080/docs) 和 [UI v6](docs/UI-v6.md)。

## 验证与停止

- make test 在已启动并完成迁移的容器内执行 pytest 和 Web lint。契约测试连接真实 PostgreSQL，在回滚事务中验证重复幂等键被拒。
- docker compose exec -T api alembic current 应显示 0005_operations (head)。make migrate 可以重复执行。已发布结构只增不改，禁止破坏性降级。
- docker compose down 停止容器并保留数据卷。已有 .env 时不要重新复制示例覆盖它。

## 目录与边界

- apps/web 使用 Next.js 14 App Router、TypeScript、Tailwind 3 和 shadcn/ui Card，业务入口统一在左栏。
- apps/api 使用 FastAPI、SQLAlchemy 和 Alembic。首次迁移启用 vector，创建 sku、orders 和 external_ops 空表。0002 增加单店范围、sku_cost、raw_payload 和 ml_credential。Redis、Arq、MinIO 尚无业务任务。
- infra 提供六个 Compose 服务，只有 Caddy 绑定本机端口。根目录 .env 中的 COMPOSE_FILE 定位 Compose 文件。
- POST /api/{shipping|invoice|tax}/{方法名} 对应 integrations 下八个协议方法。三个 FEATURE_ 开关默认关闭，返回 501。M0 没有真实 provider、审批流程或 outbox 消费者。详见 [ADR 0001](docs/adr/0001-defer-shipping-tax.md)。

## 本地限制

示例数据库和 MinIO 密码仅供本地使用。ML 凭证保持空白。不要提交 .env。Next.js 14 和固定摘要的 Bitnami Legacy MinIO 归档镜像存在维护风险，上线前须复核版本与安全更新。M1 不提供公网入口或生产 TLS。

## UI v5 页面与截图

[全部页面截图与路由索引](docs/UI-v5.md) · [商品分析](docs/screenshots/v5-bi-products.png) · [售后消息](docs/screenshots/v5-aftersales.png) · [库存大盘](docs/screenshots/v5-inventory-overview.png)

以下描述仅适用于浏览器演示模式。导航统一在左栏。商品汇总、价格带和 CSV 都按当前分组及筛选结果统计全部页。售后工单仅在浏览器中处理，翻译基于本地词库，不发送消息。仓费和利润分别登记，金额按分保存。订单进度、工单变更和财务登记保存在当前浏览器，均不写入真实业务系统。

本分支只改前端。业务页不展示诊断抽屉和操作日志。服务端接口及其访问限制取决于部署的 API 版本，隐藏界面不能代替服务端访问控制。

## M1 · 单 owner API

身份来源与表约束见 [ADR 0002](docs/adr/0002-single-tenant-first.md)。

首次启动并迁移后，在交互终端运行 `docker compose exec api python -m app.auth`，输入 12 至 256 字符的 owner 密码。把生成的三行替换到本地 .env 对应变量，运行 `docker compose up -d --wait api`。不提供默认密码。请单独备份 ML_TOKEN_KEY，已有凭证时不可直接换密钥。未配置 ML 参数不影响 SKU 接口。

运营、SKU、库存和设置接口支持同源 owner 会话或 Bearer JWT。业务写入返回 202 创建待审单，须在审批中心单独批准。X-Owner-Approve 无法放行。登录令牌一小时过期。单 owner 可分两步处理。不得传入 tenant_id、store_id。

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | /api/v1/auth/login | JSON 提交 username 为 owner 和 password，取得 access_token |
| POST / GET | /api/v1/skus | 新增或列出 SKU，新增传 sku_code、name |
| GET | /api/v1/skus/{id} | 查看单个 SKU |
| POST / GET | /api/v1/skus/{id}/costs | 追加成本或按新增顺序倒序查看历史 |
| POST | /api/v1/skus/{id}/quote | 按最新成本试算，传 {} 使用默认值，或指定 acos、margin 小数比例 |
| POST | /api/v1/ml/requests | 提交卖家 ID 和 Idempotency-Key 生成单独审批单 |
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

1. 生产使用固定 HTTPS 域名。设置服务器 ML_REDIRECT_URI 为同源的 https://你的域名/api/v1/ml/callback，在美客多应用中逐字登记并开启 PKCE（S256）。需要服务端能访问 api.mercadolibre.com。反向代理禁止记录回调查询参数。
2. 配置 owner 和 ML_TOKEN_KEY，登录后在「设置 → 店铺与平台」保存 APP_ID、Client Secret，进入审批中心批准。已保存的加密应用配置优先于环境变量 ML_CLIENT_ID、ML_CLIENT_SECRET。仅在自有可信部署中录入生产密钥。
3. 进入 /settings/authorization，填写数字卖家 ID，提交审批并单独批准。批准后 30 分钟内点「前往美客多官网授权」，用同一浏览器在 10 分钟内完成。仅能发起一次，取消、过期或失败后需重新申请。更换应用后需重新授权。账号必须与审批单及已有绑定一致。
4. 页面仅以 /api/v1/ml/status 返回的真实凭证状态为准。模拟 OAuth 和模拟连接测试只用于本地履约演示。真实授权不会触发订单同步或平台业务写入。已批准的授权包含同一应用和卖家的令牌刷新。

操作记录先写入 external_ops，再由当前请求同步执行。成功响应加密写入 raw_payload，归一化令牌密文存入 ml_credential。仅提供按需 refresh，无后台定时器。超时或结果不确定时禁止重放同一操作，核对店铺后重新授权。自动化测试通过替换 ML 网络边界完成，不使用生产凭证。

## M2.5 · 库存双源（独立于 M2 成本和定价）

先执行 make migrate 升至最新版本。使用前述 owner 配置登录 [库存页](http://localhost:8080/inventory)。此分支不启用真实 MCP，演示数据仅由显式的 make seed 导入。自有仓可在本地盘点，不参与双源推送。

- MCP-A 通过 app/ml_client/inventory.py 读取平台库存，并且仅允许带版本号和幂等键的绝对数量写入。MCP-B 只提供 read。协议、DTO、Fake 和拟定的传输字段位于 integrations/inventory，尚未由真实服务商验证。
- API 仅使用数据库构造的本地 Fake 双源。Arq 未配置客户端时跳过。运行 `docker compose exec api arq app.workers.inventory.WorkerSettings` 可启动独立调度进程，默认 Compose 不额外常驻 worker。平台每 10 分钟、WMS 每 5 分钟，使用完整快照。
- 测试使用事务内显式三向映射。M5 通过独立审批绑定或解除本店已知来源，仓库档案仍由种子导入。sku_mapping 保存两个仓库引用、内部 SKU、item、variant、WMS SKU、覆盖天数和最低保留。无变体必须显式传空串。每条平台链接及变体、每个仓内 WMS SKU 仅可映射一次，避免重复分配。未映射数据不生成目标。
- listing_stock 和 warehouse_stock 按 stock_sync_log 保存快照。stock_target 引用双方快照。唯一合并逻辑在 services/inventory.py。近 7 日销量乘覆盖天数除以 7 后四舍五入，与最低保留量（默认 3）取大。可售上限取 WMS 可用减安全库存和平台容量中的较小值，目标最低为 0。在途不参与计算。
- GET /api/v1/inventory 查看汇总。POST /api/v1/inventory/sync/platform 和 /api/v1/inventory/sync/wms 提交同步申请，批准后拉取本地快照。最新同步失败、快照超过相应周期、链接失效或映射不完整时阻止推送。
- POST /api/v1/inventory/targets/{id}/approve 仅提交推送申请。人工修改时额外要求 JSON 布尔字段 manual_confirmed 为 true。单独批准后，stock_op、approval、external_ops 和本地模拟平台数量在同一事务处理。键为 tenant_id:sku_id:三方仓ID:目标量:圣保罗日期，重复处理返回 409。
- 普通失败首次尝试后最多再试三次，死信由管理员在服务端排查。版本冲突与失效链接立即停止，不盲重试。回执或后续快照不符显示推送未生效。本阶段不自动恢复进程中断时遗留的 pending 操作，需要人工核对。
- 执行 `docker compose exec -T api python -m pytest -q tests/test_inventory.py tests/test_inventory_mcp.py` 单独验证库存逻辑和 MCP 契约。

## 本地设置与模拟授权

使用完整 Compose 环境，执行 `make up` 和 `make migrate`。按上方「单 owner API」配置 OWNER_PASSWORD_HASH、JWT_SECRET 与 ML_TOKEN_KEY。在顶栏切换到本地 API 并登录 owner，再前往 [设置](http://localhost:8080/settings)。保存、模拟 OAuth 和测试连接分别提交审批单，在审批中心单独批准后执行。本站使用本地样本，请勿录入生产密钥或真实证书。

- 店铺与平台保存后点击 OAuth 授权，模拟有效期为 6 小时。NF-e 和海外仓需保存后测试连接成功。重新保存会撤销旧验证状态。密钥留空时沿用加密原值。
- NF-e 使用本地测试 PFX / P12 文件（最多 1 MB），读取其中的证书到期日。证书密码仅用于解析，不入库。测试连接可选择模拟超时或凭证无效，批准后在卡片内显示结果。所有授权、连接、开票、面单与推仓均不访问外部服务。
- 订单页的开票依赖 NF-e，取面单依赖 Mercado Livre，推仓和 3PL 依赖海外仓。取面单和推仓在「更多」中。业务页只查询授权布尔值。
