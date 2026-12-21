# Windows 本机私用

1. 从私有仓库下载 ZIP，完整解压到自己账户下可写的固定目录，例如 `C:\Users\你的用户名\ML-ERP`。不要在压缩包中运行，不要放到网盘共享目录。
2. 启动 [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/)，使用 Linux 容器和 WSL 2 后端。未安装时，启动器会打开官方安装指引。若系统提示更新 WSL，在管理员终端运行 `wsl --update`，按提示重启。首次构建需要互联网和足够的磁盘空间。
3. 双击 **Start-ERP.cmd**。首次设置独立的 owner 密码（12–256 位），输入两次，输入时不回显。等待自动打开 [本机登录页](http://127.0.0.1:8080/?mode=owner)，再输入同一个密码。以后使用同一个启动文件即可。
4. 用 **Stop-ERP.cmd** 停止服务，数据卷保留。忘记密码时启动 Docker Desktop，双击 **Reset-Owner.cmd**，输入 YES 确认。只会更换 owner 密码和登录签名密钥，旧登录失效。不要把密码或 .env 发给他人。

## 数据与隐私

- 本机模式仅监听 127.0.0.1:8080，不用 ChatGPT 账号。请勿将该端口映射到路由器或暴露到公网。GitHub 私有仓库只在下载更新时需要登录。
- 数据保存在 Docker Desktop 的 ml-erp-local_postgres_data 卷。项目根目录的 .env 保存数据库密码和加密密钥，需与数据库分开安全备份。不要删除卷、重置 Docker Desktop、使用 down -v 或把云端 .env 复制进来。
- 首次安装仅创建 HLSBRASIL 店铺和初始化审计。登录后可以使用本地 API，演示模式中的订单、报表不导入数据库。未实际接入的功能仍为演示。当前启动器只运行 Web、API、PostgreSQL、Redis、Caddy，未使用的 MinIO 不随之启动。
- 本机 HTTP 不满足现有真实美客多 OAuth 的同源 HTTPS 回调要求，请先使用本地功能。不要填生产密钥。
- 升级前先备份数据和 .env，停止旧版本，在同一目录覆盖源码并保留 .env，然后重新启动。已有其他安装的 .env 会被拒绝，以免误改密码。
- 若启动失败，请检查 Docker Desktop 引擎、网络和 8080 端口占用。用终端进入本目录，运行 `docker compose -p ml-erp-local ps` 查看服务状态。不要分享含口令、访问令牌或 OAuth 回调参数的日志。
