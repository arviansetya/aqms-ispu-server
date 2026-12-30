# Stage 1: Build React Frontend
FROM node:20-alpine AS fe-builder
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Build Go Backend
FROM golang:1.25-alpine AS be-builder
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
COPY --from=fe-builder /src/frontend/dist ./internal/webui/dist
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/mock-ispu ./cmd/server

# Stage 3: Minimal Runtime Image
FROM alpine:3.20
RUN apk add --no-cache ca-certificates tzdata
ENV TZ=Asia/Jakarta
WORKDIR /app

COPY --from=be-builder /out/mock-ispu /app/mock-ispu
COPY --from=fe-builder /src/frontend/dist /app/frontend/dist

RUN mkdir -p /app/data

ENV PORT=8081 \
    DATA_FILE=/app/data/mock_klhk.json \
    FRONTEND_DIST=/app/frontend/dist \
    RATE_LIMIT_RPS=30

EXPOSE 8081
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost:8081/health || exit 1

CMD ["/app/mock-ispu"]
