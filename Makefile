# Wright — dev orchestration
# Runs the FastAPI backend (port 8000) and the Vite frontend (port 5173).
# Recipes run under PowerShell so paths/activation behave the same as your shell.

SHELL := powershell.exe
.SHELLFLAGS := -NoProfile -Command
.PHONY: help dev backend frontend install install-backend install-frontend build lint test-backend prices

help: ## Show available targets
	@'dev: run backend + frontend','backend: FastAPI :8000','frontend: Vite :5173','install: backend venv + frontend deps','build: frontend build','lint: frontend eslint','test-backend: pytest (adapters/pricebook)','prices: refresh scraped price snapshots' | ForEach-Object { Write-Host "  make $$_" }

dev: ## Run backend + frontend concurrently (Ctrl-C stops both)
	$(MAKE) -j2 backend frontend

backend: ## Run the FastAPI backend with reload
	cd backend; .\.venv\Scripts\python.exe -m uvicorn app:app --reload --port 8000

frontend: ## Run the Vite dev server
	cd frontend; npm run dev

install: install-backend install-frontend ## Install all dependencies

install-backend: ## Create venv (if missing) and install backend deps
	cd backend; if (-not (Test-Path .venv)) { python -m venv .venv }; .\.venv\Scripts\python.exe -m pip install --upgrade pip; .\.venv\Scripts\python.exe -m pip install -r requirements.txt

install-frontend: ## Install frontend deps
	cd frontend; npm install

build: ## Frontend type-check + production build
	cd frontend; npm run build

lint: ## Frontend eslint
	cd frontend; npm run lint

test-backend: ## Backend pytest (needs: pip install -r requirements-dev.txt)
	cd backend; .\.venv\Scripts\python.exe -m pytest tests -q

prices: ## Scrape retailer prices into backend/data/prices/ (see data/retailers.json)
	cd backend; .\.venv\Scripts\python.exe -m sourcing.refresh
