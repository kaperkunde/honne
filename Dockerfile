# Honne image: `migrate` applies the schema, `runner` serves the app.
# docker-compose.yaml builds both from this file (see DEPLOY.md).
# Shape copied from Study Guild's Dockerfile.

# An exact Node, not the floating `24-alpine`: a host that already holds an
# older `24-alpine` builds from it without pulling, so a security release only
# reaches the image when this line names it. Keep it equal to .nvmrc and bump
# it with each Node 24 security release.
FROM node:24.24.0-alpine AS base

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

# Same pnpm as package.json's "packageManager", installed with npm rather than
# corepack so the build never downloads a package manager at run time.
RUN corepack disable \
  && npm install -g --no-update-notifier pnpm@10.33.0

FROM base AS deps

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# The schema comes first: package.json's postinstall runs `prisma generate`.
COPY prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

# One-shot schema migration: the `migrate` service in docker-compose.yaml runs
# this image to completion before the app container starts, so a failed
# migration fails the deployment instead of the app's boot.
FROM deps AS migrate

USER node

CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM base AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
# next.config.ts switches to `output: "standalone"` only for this build.
ENV STANDALONE_BUILD=1

# No NEXT_PUBLIC_* variables and no secrets: everything the app reads comes
# from the container environment at run time.
RUN pnpm exec prisma generate && pnpm build

FROM base AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=builder --chown=node:node /app/public ./public
# The standalone server with the traced subset of node_modules it needs
# (Prisma's runtime, the MariaDB driver, sharp, libsodium, and the legal
# documents in @kaperkunde/legal-docs).
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
# Read from disk at run time (share image), so the standalone trace does not
# cover them.
COPY --from=builder --chown=node:node /app/assets/fonts ./assets/fonts
# Make sure the legal documents are present even if tracing missed them.
COPY --from=builder --chown=node:node /app/node_modules/@kaperkunde/legal-docs ./node_modules/@kaperkunde/legal-docs

USER node

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV TZ=UTC

CMD ["node", "server.js"]
