# syntax=docker/dockerfile:1
# ---------------------------------------------------------------------------
# SIS edge proxy image: Nginx (unprivileged, runs as non-root user 101)
# serving the web app and proxying /api to the API replicas.
# ---------------------------------------------------------------------------
FROM nginxinc/nginx-unprivileged:1.30-alpine

ARG APP_VERSION=2.0.0
ARG BUILD_DATE=unknown
LABEL org.opencontainers.image.title="sis-proxy" \
      org.opencontainers.image.description="Student Information System web app + Nginx reverse proxy" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.created="${BUILD_DATE}"

COPY nginx/conf.d/   /etc/nginx/conf.d/
COPY nginx/snippets/ /etc/nginx/snippets/
COPY public/         /usr/share/nginx/html/

EXPOSE 8080 8081

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
