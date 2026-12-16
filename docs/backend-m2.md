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

## 广告打法与阶段止损

迁移 `0007_ad_strategy` 和 `0008_realized_costs` 后，在本地 API 模式的「广告流量 → 阶段进度 → 设置打法」提交申请。接口为 `PUT /api/v1/ops/campaigns/{key}/strategy/{level}`。key 是活动数据库 ID，level 是活动、链接或 SKU，引用关系从店铺数据解析。配置保存在 ad_strategy。批准才生效，审批单保留变更前后值。

- 活动优先，其次链接，再取 SKU。每层整套继承，某层选择未设即回退。全未设不产生投放告警。清仓引流单列。暂停的活动不产生待办。稳定盈利按所选周期内属于该阶段的日报判断。目标 ROAS 已设时换算 ACOS 上限，未设时沿用 15%。
- 冷启动不按 ACOS、无单或预算未用完报警。检查累计亏损达到上限、实际日花费超过日预算、观察期结束、CTR 或 CVR 低于已设止损线、断货及关联订单履约风险。多项命中时待办按活动去重。链接级配置共用同一链接下继承该配置的活动事实。独立设置活动打法可覆盖链接。
- 新选冷启动时表单建议观察 14 天、亏损上限 R$300、CTR 0.8%、CVR 3%。止损线可清空，未配不触发。CTR 需曝光至少 10,000，CVR 需点击至少 20，比较使用未舍入值。阶段开始日为第 1 天，第 15 天才超过 14 天。始终按巴西时间累计到今天，报表日期不改变观察期和阶段进度。已投天数只数有曝光或花费的日期。
- 阶段净损益按日报实际总销售额 total 扣除采购 purchase、头程 inbound、佣金 commission、尾程 last_mile、打包 packing、广告 spend 和退款退货损失 return_loss。所有金额以 BRL 入库。先累计再取负数部分的绝对值。不计未用预算，不套用定价估值。日报缺失或任一成本缺失时不计算完整亏损，不触发金额止损。零费用须明确传 0。新增评价数 reviews 缺失不按零处理。日报变更仍经审批，不能提交自算净损益。
- 旧演示库重跑 make seed 仅为确认过的样本补齐唯一链接，不覆盖旧事实，不替用户指定打法。新开发库从演示样本初始化打法。样本没有完整成本和评价事实，页面明确标注。纯浏览器演示不模拟真实阶段核算，完整阶段进度和止损请切换本地 API。
- AI 建议未接入。预留接口只接受带可核验洞察引用的解释，无决策覆盖或批准字段，不能执行操作。

[设置打法截图](screenshots/backend-m2-strategy.png)
