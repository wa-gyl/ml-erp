# 本地运营 API 第三阶段

基于合并 #14 的 milestone/ui-v6。先按 README 配置 owner，执行 `make migrate`。开发演示库使用 `make seed` 导入或补齐本地样本。重复执行不会覆盖已批准的成本或盘点。顶栏切换本地 API 后，同源 HttpOnly 会话与 Bearer JWT 都只允许 owner。返回演示模式会退出会话，浏览器样本不会导入运营库。

## 页面和写操作

| 页面 | 本地 API 读取 | 须单独审批 |
|---|---|---|
| 商品与定价 | GET /api/v1/skus/catalog，按最新成本试算。POST /api/v1/skus/{id}/preview 用草稿试算，不保存。保留原 quote 与成本历史 | POST /api/v1/skus 或 /skus/{id}/costs 创建 SKU 或追加成本版本。试算比例不入库 |
| 库存大盘、清单、盘点、流水 | GET /api/v1/ops/stock-room 返回分仓余额、风险和已批准盘点差额 | PUT /api/v1/ops/inventory/{id} 提交可用数与在途数 |
| 库存同步 | GET /api/v1/inventory 读取最新双源快照 | POST /api/v1/inventory/sync/{platform或wms} 申请拉取，POST /api/v1/inventory/targets/{id}/approve 申请模拟推送 |
| 售后消息 | GET /api/v1/ops/tickets 关联 orders、skus，本地词库双向预览不发送 | PATCH /api/v1/ops/tickets/{id} 更新状态和内部备注 |

库存演示沿用仓位事实与明确配对。模拟平台初始为空，批准推送后重新同步平台可核对新数量。未映射、过期、盘点后可用量与旧快照不同均不允许推送。在途只展示。流水从已批准的历史记录读取，不重复建账。

采购、FULL 仓费用、利润登记、店铺设置、配对编辑和其他未列页面保留原实现。没有接入外部平台或 LLM。

## 审批与验收

写请求只创建 0006 的 pending 单，返回 HTTP 202。POST /api/v1/ops/approvals/{id}/decision 传 `{"approve":true}` 才执行，false 拒绝。锁定本店后复核快照。重复决定、重复待审及原值变化返回 409。意外异常回滚业务、审批结果和审计。模拟源已尝试但失败时，保留批准事实、执行错误与失败记录，不更新余额。API 错误提示中的 trace_id 可关联服务端 JSON 日志。

0010 仅新增可空的工单备注与仓位来源字段。0011 仅新增可空的 execution_error，保留原审批状态约束。运行 `make migrate` 两次，再执行 `docker compose exec -T api alembic check` 验证。详见 [OpenAPI](openapi.json)。

在独立、刚导入样本的库运行浏览器测试。需 Python Playwright、Chromium 和环境变量 OWNER_PASSWORD。测试会留下成本、盘点、模拟同步、推送、工单及审批记录。

```bash
make test
node --test apps/web/tests/insights.test.mjs
(cd apps/web && npx tsc --noEmit && npm run build)
python apps/web/tests/ads_ranges.py
python apps/web/tests/insight_flows.py
python apps/web/tests/backend_m2.py
python apps/web/tests/backend_m3.py
```
