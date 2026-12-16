# 后端第一阶段 · 本地运营事实与规则洞察

> 本文记录 M1 历史契约。现行运营页和 /api/v1/ops 写入请按 [M2 审批流程](backend-m2.md) 操作，原请求头不能放行。

基于 milestone/ui-v6 的 201be0c。沿用 owner JWT、FastAPI、SQLAlchemy 和 PostgreSQL。新增接口只操作本地事实，不向 Mercado Livre、WMS、发票系统或模型服务发请求。

## 本机验收

首次使用先从 .env.example 复制到 .env。已有 .env 时保留原文件。只在本地演示库设置 APP_ENV=development。

```sh
make up
make migrate
make seed
make test
docker compose exec -T api alembic check
```

- 0005_operations 从 0004_settings 升级，orders 只追加可空列和新列相关约束。迁移不会自动导入样本。旧订单没有 number 时不作为本阶段的履约单展示。
- make seed 是显式批准的开发命令，读取只读挂载的 apps/web/mocks。首次整批事务写入。发现当前范围已有店铺即退出，不重置已改的状态。现有同码 SKU 和同类同编码仓库直接复用。请使用独立演示库。
- 未设置 owner 时，在交互终端运行 `docker compose exec api python -m app.auth`。按 [README](../README.md) 的单 owner 说明配置登录，已有加密密钥不得覆盖。重启 API 后打开 [本地站点](http://localhost:8080/)。
- 顶栏「切换本地 API」打开订单、活动、SKU 洞察的只读快照。JWT 仅在本次读取中使用。返回演示模式后，界面继续使用浏览器模拟记录。演示操作不会同步到数据库，API 写入也不会覆盖浏览器样本。

## 数据与规则

|实体|表和口径|
|---|---|
|店铺、SKU、仓库|store、sku、warehouse。首次空库导入 1 店、9 个 SKU、3 个仓库|
|广告|ad_campaign 的暂停状态来自共享广告样本最后一列。ad_daily 每活动每天一条，8 个活动 × 60 天。金额为 BRL Numeric(12,2)，以导入当天巴西日期为终点，覆盖默认周期及上期。后续日期需通过日报接口录入|
|订单与售后|orders 28 条，fulfillment_step 记录导入节点和其后的本地事件，不补造历史。support_ticket 6 条，按 order_id 关联|
|库存|stock_position 10 条，按 SKU 和仓库保留当前可用量、在途、安全线及配对状态。warehouse_stock 继续作为原 WMS 同步快照。默认近七日销量乘 2 得到 14 日安全量，最低 3 件。在途不计可售|
|洞察与审计|insight 保存当前范围默认 30 日快照。audit_log 记录本地写入人、时间、动作及变化|

广告状态、日报、库存、搁置和工单写入先锁定店铺行，随后在同一事务写事实与审计、重建当前范围洞察并提交。任一步失败整笔回滚。新增 SKU 和成本记录也写审计。既有库存同步和集成设置流程沿用自身历史表。查询实时重算订单剩余分钟，持久化快照记录最后一次写入时的判断，未设置后台时钟任务。

[规则定义和边界](UI-v6.md) 与前端一致。每个活动可能产生多条洞察，待办按活动去重且不计 info。暂停活动排除所有洞察，历史日报保留。金额证据用分，百分比证据用百分点。广告优先分为超目标花费（分），订单为剩余分钟的相反数，SKU 为补货缺口。各类独立降序。Advisor 只返回未接入，没有执行权限。

## 接口

[Swagger UI](http://localhost:8080/docs) · [OpenAPI JSON](http://localhost:8080/openapi.json) · [仓库内规范](openapi.json)

向 POST /api/v1/auth/login 传入 username 和 password，使用返回的 access_token 在 Swagger 的 Authorize 中登录。每个写请求需 owner 复核后显式传入 `X-Owner-Approve: true`。未登录返回 401，未批准返回 403，事件不合法返回 422 或 409。范围由服务端 current_tenant() 与固定店铺给出。

原 SKU 接口保持 /api/v1/skus。下表相对路径均位于 /api/v1/ops。

|方法|路径|用途|
|---|---|---|
|GET|/stores、/campaigns、/daily|店铺、广告配置、日报。日报支持 campaign_id、days 和 end|
|GET|/warehouses、/inventory|仓库与按仓当前库存|
|GET|/orders、/orders/{order_id}/steps、/tickets|订单按 queue 筛选，工单按 order_id 筛选|
|GET|/insights|object_type 可选 活动、订单、SKU。days 默认 30，end 含当天，日期范围仅影响广告|
|GET|/advisor、/audit|未接入状态、最近 50 条本地操作审计|
|PATCH|/campaigns/{key}|paused 布尔值，仅更改本地状态|
|PUT|/campaigns/{key}/daily/{day}|更新或插入整日指标，day 为 YYYY-MM-DD，同活动同日不重复累计|
|PUT|/inventory/{key}|available、transit 均为非负整数|
|PATCH|/orders/{key}/hold|hold 为 true 搁置，为 false 恢复原节点。已发货或重复操作返回 409|
|PATCH|/tickets/{key}|state 为待处理、处理中、已完成或超时|

key、order_id 和 campaign_id 均为列表中的数据库 ID。以下为本次导入后的示例。

```json
{
  "id": "活动:音箱 · 拓词:SPEND_NO_ORDER",
  "objectType": "活动",
  "object": "音箱 · 拓词",
  "reasonCode": "SPEND_NO_ORDER",
  "severity": "critical",
  "evidence": [{"field":"花费","value":72876,"benchmark":0},{"field":"订单","value":0,"benchmark":1}],
  "suggestedAction": [{"action":"暂停","button":"暂停"}],
  "estimatedImpact": "超目标花费 R$ 728.76",
  "priority": 72876,
  "message": "花了钱没单"
}
```

## 回归

make test 用独立事务测试重复导入、跨范围隔离、审批、暂停与恢复、日报校验、库存与订单事件、工单及重算失败回滚。前端回归命令见 [UI v6](UI-v6.md)。OpenAPI 导出使用运行中服务的 /openapi.json，按键排序后写入 docs/openapi.json。
