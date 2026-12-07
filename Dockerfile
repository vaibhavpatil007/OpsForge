# syntax=docker/dockerfile:1
# OpsForge application images, built from the repository root.
#   docker build --target api -t opsforge-api .
#   docker build --target web -t opsforge-web --build-arg NEXT_PUBLIC_API_URL=https://api.example.com .
# Usually built through docker-compose.app.yml – see docs/DEPLOYMENT.md.
# (The lab environments use separate images: infra/lab-images.)

FROM node:20-bookworm-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/curriculum/package.json packages/curriculum/
RUN npm ci --no-audit --no-fund

FROM deps AS source
COPY tsconfig.base.json brand.config.json ./
COPY packages packages
COPY apps/api apps/api
COPY apps/web apps/web
RUN npx prisma generate --schema packages/db/prisma/schema.prisma

# ── API: runs migrations and the (idempotent) curriculum seed, then starts ──
FROM source AS api
ENV NODE_ENV=production
COPY infra/docker/api-entrypoint.sh /usr/local/bin/api-entrypoint.sh
EXPOSE 4000
ENTRYPOINT ["sh", "/usr/local/bin/api-entrypoint.sh"]

# ── Web: NEXT_PUBLIC_* values and the brand are baked in at build time ──
FROM source AS web
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ARG NEXT_PUBLIC_WS_URL=ws://localhost:4000
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3100
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w @dockerlab/web
ENV NODE_ENV=production
WORKDIR /app/apps/web
EXPOSE 3100
CMD ["npx", "next", "start", "-p", "3100"]
