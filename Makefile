.PHONY: up migrate test
up:
	docker compose up -d --build --wait
migrate:
	docker compose exec -T api alembic upgrade head
test:
	docker compose exec -T api python -m pytest -q
	docker compose exec -T web npm run lint
