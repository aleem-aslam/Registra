# syntax=docker/dockerfile:1
# ---------------------------------------------------------------------------
# SIS API image - multi-stage build
#   deps    : production dependencies only
#   test    : runs the unit tests  (docker build --target test ./api)
#   runtime : small final image, runs as the non-root "node" user
# ---------------------------------------------------------------------------

FROM node:24-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

# ---- dependencies (cached until package*.json changes) ----
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---- unit tests ----
FROM base AS test
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm test

# ---- runtime ----
FROM base AS runtime
ARG APP_VERSION=2.0.0
ARG BUILD_DATE=unknown
LABEL org.opencontainers.image.title="sis-api" \
      org.opencontainers.image.description="Student Information System REST API" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.created="${BUILD_DATE}"
ENV APP_VERSION=${APP_VERSION} \
    PORT=3000

COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src

USER node
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/server.js"]
