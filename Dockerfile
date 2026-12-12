FROM node:22-alpine AS frontend-build
WORKDIR /src
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY app/static/game.js ./app/static/game.js
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN python -m piper.download_voices --data-dir /opt/voices fr_FR-tom-medium
COPY app ./app
COPY --from=frontend-build /src/app/static/game.bundle.js ./app/static/game.bundle.js
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
