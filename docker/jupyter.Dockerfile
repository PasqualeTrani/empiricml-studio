FROM node:24-alpine AS extension
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY notebook/extension ./notebook/extension
COPY scripts/build-notebook.mjs ./scripts/build-notebook.mjs
RUN npm run build:notebook

FROM python:3.12-slim
WORKDIR /opt/studio
COPY notebook/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --require-hashes -r /tmp/requirements.txt
COPY notebook /opt/studio
RUN pip install --no-cache-dir --no-deps .
COPY backend/studio /opt/backend/studio
COPY notebook/kernel.json /usr/local/share/jupyter/kernels/studio/kernel.json
COPY notebook/page_config.json /usr/local/etc/jupyter/labconfig/page_config.json
COPY --from=extension /app/notebook/labextension /usr/local/share/jupyter/labextensions/react-example
ENV PYTHONPATH=/opt/studio:/opt/backend DATA_DIR=/data
EXPOSE 3002
CMD ["python", "-m", "studio_jupyter.gateway"]
