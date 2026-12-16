# 后端 M5 · 商品运营

基于合并 #16 的 milestone/ui-v6。执行 `make migrate` 升至 0013_products。开发演示库执行 `make seed`，包括已导入 M4 的库。升级只补齐缺少的来源资料，不从浏览器导入旧操作。按 README 配置 owner，在顶栏切换本地 API。

## 浏览器模拟盘点

| 页面 | 模拟行为 | M5 本地 API 模式 |
|---|---|---|
| [配对管理](screenshots/backend-m5-mapping.png) | mapping.json、stock.json 和 p2.mapping | 仓位、平台来源和已批映射取自数据库。绑定与解除都须审批 |
| [税务待确认](screenshots/backend-m5-ncm.png) | 三条示例及组件内的采纳、拒绝 | 按本店未确认 SKU 检索目录。确认与标需补参数独立审批，[商品列表](screenshots/backend-m5-confirmed.png)读取已批状态 |
| [商品分析](screenshots/backend-m5-products.png) | records 生成商品和拆分数量，编辑仅保留到离开页面 | 按 SKU 读取日报、查询、价格带、近七日历史、指标选择、分页和 CSV。修改内部名称经审批后入库 |
| 经营总览 /bi/overview | 本地样本和通用报表 | 仍为演示 |
| 即时分析 /bi/realtime、历史分析 /bi/history | 浏览器模拟交易、趋势、分组、明细编辑和导出 | 仍为演示 |
| 旧工作台 /workbench | 模拟指标、异常、待办勾选和订单表 | 仍为演示，未加入左栏 |
| /customer 与隐藏的通用模块 | 建设中占位 | 无业务写操作 |

此前接入的页面保留原双模式。浏览器中的模式选择、固定卡片、筛选、列选择和离线翻译预览不写业务表。真实平台和 LLM 均未接入。

## 业务口径

- 配对读取 GET /api/v1/ops/mappings。PUT /api/v1/ops/mappings/{仓位ID} 提交 unit，null 代表解除。只允许本店同仓位已知 WMS 编码，不猜映射，不跨 SKU 搬移库存。来源冲突会展示原值，缺平台链接时不能绑定。停用保留映射及历史引用，重新启用后须重新同步双源。平台数量为本地模拟值。
- GET /api/v1/tax/pending 和 POST /api/v1/skus/{id}/suggest-ncm 只读。复用仓库 milestone/ncm 提交 19a64d5 的 [200 条样本](../apps/api/app/agents/ncm_catalog.json) 与 FakeNcmProvider。该目录不是现行官方税则，不能作为申报依据。候选仅供人工参考，未命中返回空候选。POST /api/v1/skus/{id}/ncm 只接受当前商品的八位候选，null 表示标记需补参数。提交及批准时复核。拒绝审批不改变原状态，批准标记也不会写入编码。未确认 NCM 不允许执行本地开票。
- GET /api/v1/ops/products 接受 day、search、minimum、maximum。商品数含无日报 SKU，在售数取当前仓位状态。按巴西日期统计，销量取广告销量与自然销量之和，销售额取日报 total，成交均价为销售额除以销量。价格带按各 SKU 当日均价统计。缺失日报和同一 SKU 同日有多条活动总额时均不合计，避免重复计入自然销量。访问数取日报 visits。平台 familyID、父体、折扣价、退货数和净销量没有可靠来源，API 模式不生成虚构分组或拆分数据。PATCH /api/v1/ops/products/{id} 只修改内部商品名称。
- 以上三种写入均带 UUID request_id，先返回 202，再到[审批中心](screenshots/backend-m5-approvals.png)单独批准或拒绝。沿用 0006 的前后值和审计，不接受批准头代替审批。重复处理返回 409，业务失败整体回滚，错误提示可用 trace_id 对照日志。详见 [OpenAPI](openapi.json)。

## 本地验收

浏览器测试使用独立演示库。需 Python Playwright、Chromium、OWNER_PASSWORD，可指定 BASE_URL 和 CHROMIUM。测试会留下配对、税务确认、改名及审批记录。

```bash
make migrate
make migrate
make seed
make seed
docker compose exec -T api alembic check
make test
node --test apps/web/tests/insights.test.mjs
(cd apps/web && npx tsc --noEmit && npm run build)
python apps/web/tests/ads_ranges.py
python apps/web/tests/insight_flows.py
python apps/web/tests/backend_m2.py
python apps/web/tests/backend_m3.py
python apps/web/tests/backend_m4.py
python apps/web/tests/backend_m5.py
```
