# 后端第二阶段 · 本地运营与审批

从合并 #13 后的 `milestone/ui-v6` 切出。本轮覆盖今日行动台、广告流量、订单履约和这三页对应的审批中心。其他模块沿用原实现。没有外部平台写入或 LLM 调用。

## 启动和验证

沿用 [owner 登录配置](../README.md) 和 [M1 演示库](backend-m1.md)。首次启动在独立开发库运行以下命令。已有样本不会被覆盖。

```sh
make up
make migrate
make seed
make test
docker compose exec -T api alembic check
node --test apps/web/tests/insights.test.mjs
(cd apps/web && npm ci && npx tsc --noEmit && npm run build)
```

在 http://localhost:8080 点「切换本地 API」，使用 owner 密码登录。会话通过一小时 HttpOnly、SameSite Strict Cookie 发送，切回演示会清除会话。浏览器记住模式，API 模式的业务变更只进数据库。演示记录与数据库互不导入。请求失败时显示提示并允许重试。

浏览器测试使用 Python Playwright 和 Chromium。用环境变量 OWNER_PASSWORD 提供本地 owner 密码。可选 CHROMIUM 指向已有浏览器。请在没有其他待审单的独立演示库运行。测试会保留审批历史，竞价通过第二次审批恢复，搁置订单的请求会被拒绝。

```sh
export BASE_URL=http://127.0.0.1:8080
python apps/web/tests/ads_ranges.py
python apps/web/tests/insight_flows.py
python apps/web/tests/backend_m2.py
```

## 数据口径

- `GET /api/v1/ops/workspace?days=30&end=YYYY-MM-DD` 按巴西日期取当期和上一个等长周期。默认截止今天。活动金额用分，订单单价用 BRL，订单时间戳用毫秒。营业数据来自本地 PostgreSQL。种子日报截止导入当天，后续缺少的日期不会自动生成。
- 三页使用后端同一组规则。广告结论按当前周期生成，暂停活动保留历史但不产生待办。首页按 SKU 去重库存风险，履约单按截止时间排序。页面每分钟刷新一次。24/48 小时复盘从审批通过时间推导。
- 首次展示的商品售价沿用种子首笔订单的价格。广告改价、改标题和改主图仅更新本地活动配置，保留历史订单和日报。补货只登记待入仓量。开票、推仓、面单仍要求对应本地授权，审批通过仅记录本地履约节点。

## 审批与审计

迁移 `0006_approvals` 新增 operation_approval 并向 orders 追加可空 street。所有下列路径相对 `/api/v1/ops`，使用同源 owner 会话或 Bearer JWT。

|请求|行为|
|---|---|
|POST /approvals|提交 kind、key、action 和可选 value、retry。kind 为 campaign 或 order，key 为工作区 dbId。竞价、预算和售价用整数字符串表示分。返回 202 和待审单。|
|GET /approvals|按编号倒序列出当前店铺审批，含原值、拟议值、状态、提交和处理人及时间。|
|POST /approvals/{id}/decision|提交 `{"approve":true}` 批准或 `{"approve":false}` 拒绝。拒绝仅更新审批记录及审计。|
|GET /audit|最近 50 条审计。changes.approval_id 关联审批单，status 区分 pending、approved、rejected。before 和 after 表示提交的差异，只有 approved 已生效。|

M1 活动暂停、日报、库存余额、工单和订单搁置写接口统一改为 202 待审批。X-Owner-Approve 不具有放行作用。沿用单 owner，两次显式操作可由同一人完成。批量请求按订单分别提交。审批时锁定店铺、审批单及目标记录，重验原值和业务条件。重复提交或重复处理返回 409，过时审批须拒绝后重新提交。批准决定、业务变更、履约步骤、审计和洞察快照同事务提交。

[OpenAPI](openapi.json) · [今日行动台](screenshots/backend-m2-home.png) · [广告流量](screenshots/backend-m2-ads.png) · [订单履约](screenshots/backend-m2-orders.png) · [审批中心](screenshots/backend-m2-approval.png)
