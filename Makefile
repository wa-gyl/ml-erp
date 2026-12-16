.PHONY: up migrate test seed
up:
	docker compose up -d --build --wait
migrate:
	docker compose exec -T api alembic upgrade head
test:
	docker compose exec -T api python -m pytest -q
	docker compose exec -T web npm run lint

seed:
	docker compose exec -T api python -m app.seed --approve
