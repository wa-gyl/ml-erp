@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "COMPOSE_FILE=infra/docker-compose.yml"
set "COMPOSE_PROJECT_NAME=ml-erp-local"
where docker >nul 2>&1
if errorlevel 1 goto install
docker compose version >nul 2>&1
if errorlevel 1 goto install
docker info --format "{{.OSType}}" 2>nul | findstr /i "linux" >nul
if errorlevel 1 (
  echo 请启动 Docker Desktop 并等待 Linux 引擎就绪，再重新打开本文件。
  if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
  goto failed
)
if /i "%~1"=="stop" (
  docker compose stop
  pause
  exit /b
)
if /i "%~1"=="reset" (
  docker run --rm -it --network none -v "%CD%:/project" -w /project python:3.12-slim python infra/local_setup.py --reset
  if errorlevel 1 goto failed
)
if exist .env goto configured
docker volume inspect ml-erp-local_postgres_data >nul 2>&1
if not errorlevel 1 (
  echo 已有数据库但缺少 .env，请把原安装目录中的 .env 恢复到当前目录。不会重建数据库。
  goto failed
)
echo 首次使用，请为本机 ERP 设置独立密码。不要使用美客多密码。
docker run --rm -it --network none -v "%CD%:/project" -w /project python:3.12-slim python infra/local_setup.py
if errorlevel 1 goto failed
:configured
findstr /x "ERP_LOCAL_WINDOWS=1" .env >nul
if errorlevel 1 (
  echo 检测到其他环境的配置，请解压到独立目录使用。
  goto failed
)
echo 正在启动本机服务，首次下载和构建需要几分钟...
docker compose up -d --build --wait postgres redis api web
if errorlevel 1 goto failed
docker compose exec -T api alembic upgrade head
if errorlevel 1 goto failed
docker compose exec -T api python -m app.local_store --approve
if errorlevel 1 goto failed
docker compose up -d --no-build --wait caddy
if errorlevel 1 goto failed
curl.exe -fsS --noproxy "*" http://127.0.0.1:8080/healthz
if errorlevel 1 goto failed
echo.
echo ERP 已就绪 http://127.0.0.1:8080
start "" "http://127.0.0.1:8080/?mode=owner"
exit /b 0
:install
echo 需要 Docker Desktop。请按官网说明安装并启动，完成后重新双击 Start-ERP.cmd。
start "" "https://docs.docker.com/desktop/setup/install/windows-install/"
:failed
pause
exit /b 1
