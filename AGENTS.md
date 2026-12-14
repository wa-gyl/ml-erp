# 项目硬规则

1. 写入 Mercado Livre 只能经过 apps/api/app/ml_client，禁止旁路调用。
2. 所有业务写操作必须先审批。Agent 只产草稿，不能自行批准或执行。
3. 库存、订单、利润、定价只用确定性代码，禁止交给 Agent。
4. 打单（面单、热敏）、发票和税务遵循 [ADR 0001](docs/adr/0001-defer-shipping-tax.md)。M0 只保留契约和 fake。后续必须同时遵守以下约束。
   - 保留 integrations/{shipping,invoice,tax} 的 Protocol 和 fake，预留契约测试必须持续通过。
   - 数据库只允许新增表或新增可空列。禁止删除、重命名或修改已有列类型，尤其是 orders 已发布列。金额一律 Numeric(12,2)，Python 使用 Decimal，禁用 float。
   - 所有外部集成必须走 external_ops 事务 outbox，全局唯一幂等键贯穿重试和 provider。禁止路由直接请求外部 API。ML 操作还须遵守第一条。
   - FEATURE_SHIPPING_LABEL、FEATURE_INVOICE、FEATURE_TAX 默认 false。HTTP 入口关闭时直接返回 501，不排队、不调用服务商。后台入口同样必须检查开关。
5. 错误必须在前端可见。API 统一返回 {code, message, trace_id, detail}，同一 trace_id 必须出现在结构化 JSON 错误日志中。前端通过全局 toast 和诊断抽屉展示最近 50 条前后端错误，包含时间、接口、状态码、可复制的 trace_id 和简短原因。开发环境提供 GET /api/v1/_diag/errors，生产默认关闭。禁止上报密钥、请求正文和原始堆栈。
6. 前端里程碑交付前启动 Compose，实测首页与 /healthz，将真实首页截图提交到 docs/screenshots/，并在 PR 描述附图、验收命令和实际结果。M0 首页截图为 docs/screenshots/m0-home.png。
