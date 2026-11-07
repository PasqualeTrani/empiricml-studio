FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --require-hashes -r requirements.txt
COPY . .
ENV PYTHONPATH=/app DATA_DIR=/data POLARS_MAX_THREADS=2 OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=2
CMD ["sh", "-c", "alembic upgrade head && python -m studio.storage_cleanup && uvicorn studio.api:app --host 0.0.0.0 --port 8000"]
