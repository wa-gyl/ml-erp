# Mercado Livre ERP · M0

巴西单店运营骨架。需要 Docker Engine、Docker Compose v2（支持 --wait）、GNU Make 和空闲的 8080 端口。在仓库根目录首次运行以下三条命令。

```bash
cp .env.example .env
make up
make migrate
```

访问 [首页](http://localhost:8080/) 和 [健康检查](http://localhost:8080/healthz)。正常时返回 HTTP 200 和 status、version、db 三个字段。健康检查执行 SELECT 1，不依赖表迁移。直接执行 docker compose up 也可启动服务，首次仍需另行迁移。

## 验证与停止

- make test 在已启动并完成迁移的容器内执行 pytest 和 Web lint。契约测试连接真实 PostgreSQL，在回滚事务中验证重复幂等键被拒。
- docker compose exec -T api alembic current 应显示 0001 (head)。make migrate 可以重复执行。已发布结构只增不改，禁止破坏性降级。
- docker compose down 停止容器并保留数据卷。已有 .env 时不要重新复制示例覆盖它。

## 目录与边界

- apps/web 使用 Next.js 14 App Router、TypeScript、Tailwind 3 和 shadcn/ui Card，只有占位首页。
- apps/api 使用 FastAPI、SQLAlchemy 和 Alembic。首次迁移启用 vector，创建 sku、orders 和 external_ops 空表。Redis、Arq、MinIO 尚无业务任务。
- infra 提供六个 Compose 服务，只有 Caddy 绑定本机端口。根目录 .env 中的 COMPOSE_FILE 定位 Compose 文件。
- POST /api/{shipping|invoice|tax}/{方法名} 对应 integrations 下八个协议方法。三个 FEATURE_ 开关默认关闭，返回 501。M0 没有真实 provider、审批流程或 outbox 消费者。详见 [ADR 0001](docs/adr/0001-defer-shipping-tax.md)。

## 本地限制

示例数据库和 MinIO 密码仅供本地使用。ML 凭证保持空白。不要提交 .env。Next.js 14 和固定摘要的 Bitnami Legacy MinIO 归档镜像存在维护风险，上线前须复核版本与安全更新。M0 不提供公网访问、登录或生产 TLS。

## 错误诊断

本地示例使用 APP_ENV=development。已有 .env 请补上该变量并重新运行 make up。未设置时默认 production，不注册 GET /api/v1/_diag/errors。开发环境只在 API 单进程内保留最近 50 条记录，重启清空。抽屉打开时合并服务端和当前页面记录，按 trace_id 去重。生产环境仅展示当前页面捕获的错误。

浏览器访问首页后，在控制台运行 `fetch("/api/shipping/create_label", {method:"POST"})`。关闭开关时应出现 501 提示。点击提示或右上角「诊断」，点击 trace_id 复制，用 `docker compose logs --no-log-prefix api | grep -F '替换成复制的trace_id'` 核对 JSON 日志。复制需要 localhost 或 HTTPS。

全局捕获同源 /api/ 和 /healthz 的 fetch 错误、脚本错误及未处理的 Promise 拒绝。客户端通过 POST /api/v1/client-errors 上报分类、路径、状态和 trace_id，无 HTTP 响应时状态用 0 表示。断网时仍显示本地记录，上报失败不重试。服务端错误响应含 code、message、trace_id、detail，响应头 X-Trace-Id 与日志一致。

[查看 M0 首页实测截图](docs/screenshots/m0-home.png)
