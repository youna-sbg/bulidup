FROM node:24.16.0-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS builder
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN mkdir -p public && DOCKER_BUILD=1 npm run build

FROM dependencies AS migration-dependencies
RUN npm prune --omit=dev --no-audit --no-fund

FROM node:24.16.0-bookworm-slim AS migrator
WORKDIR /app
ENV NODE_ENV=production
COPY --from=migration-dependencies /app/node_modules ./node_modules
COPY drizzle ./drizzle
COPY scripts/docker-migrate.mjs scripts/grants.sql ./scripts/
USER node
CMD ["node", "scripts/docker-migrate.mjs"]

FROM node:24.16.0-bookworm-slim AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
