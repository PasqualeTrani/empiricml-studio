.PHONY: up down build logs test test-e2e check install-tools
up:
	docker compose down --remove-orphans
	docker compose --profile notebook-build build python-kernel-image
	docker compose up -d --wait --build
install-tools:
	node scripts/install-tools.mjs
down:
	docker compose down
build:
	docker compose --profile notebook-build build
logs:
	docker compose logs -f
test:
	npm test -- --maxWorkers=$${STUDIO_TEST_WORKERS:-1}
	npm run test:toolchain
	docker compose --profile test run --build --rm backend-tests
	node scripts/test-python-notebooks.mjs
test-e2e:
	node scripts/e2e.mjs
check:
	npm run quality
	npm run typecheck
	npm run build
	npm run security
	docker compose config --quiet
