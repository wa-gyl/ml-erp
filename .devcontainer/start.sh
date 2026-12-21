#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${CODESPACE_NAME:?请在 GitHub Codespaces 中运行}"
: "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:?缺少 GitHub 端口转发域名}"
export COMPOSE_PROJECT_NAME=ml-erp-codespace
for i in {1..60}; do
  if docker info >/dev/null 2>&1; then break; fi
  sleep 1
done
docker info >/dev/null
if [[ ! -e .env ]] && docker volume inspect ml-erp-codespace_postgres_data >/dev/null 2>&1; then
  echo "已有数据库，缺少 .env。请先恢复本 Codespace 的原配置。" >&2
  exit 1
fi
python3 .devcontainer/configure.py "$@"
if [[ -n "${ML_CLIENT_ID:-}" && -n "${ML_CLIENT_SECRET:-}" ]]; then
  export COMPOSE_FILE=infra/docker-compose.yml:.devcontainer/ml.yaml
fi
docker compose up --build --wait -d postgres redis api web
docker compose exec -T api alembic upgrade head
docker compose exec -T api python -m app.local_store --approve
docker compose up -d --wait --no-build caddy
curl --retry 5 --retry-connrefused -fsS http://127.0.0.1:8080/healthz
curl -fsS -o /dev/null http://127.0.0.1:8080/
printf '\n打开 ERP：https://%s-8080.%s/\n' "$CODESPACE_NAME" "$GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN"
