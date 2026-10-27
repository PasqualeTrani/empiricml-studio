.PHONY: up down build logs test test-e2e check install-tools
up:
	docker compose up -d --wait --build
install-tools:
	node scripts/install-tools.mjs
down:
	docker compose down
build:
	docker compose build
logs:
	docker compose logs -f
test:
	npm test
	npm run test:toolchain
	docker compose --profile test run --build --rm backend-tests
test-e2e:
	node scripts/e2e.mjs
check:
	npm run quality
	npm run typecheck
	npm run build
	npm run security
	docker compose config --quiet
