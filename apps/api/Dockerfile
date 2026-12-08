# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

# nd API image. Build from the repository root, which is the build context:
#
#   docker build -f apps/api/Dockerfile -t nd-api .
#
# The build stage compiles the workspace and uses `pnpm deploy` to collect the
# API with only its production dependencies. The runtime stage is distroless:
# Node.js, CA certificates and nothing else (no shell, no package manager),
# running as a non-root user. Nothing in it is written at runtime, so the
# container can run with a read-only root filesystem.

FROM node:26.13.1-trixie-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS build
ENV CI=true
WORKDIR /repo

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .pnpmfile.cjs ./
# The pnpm version comes from packageManager in package.json (pinned there,
# which hadolint cannot see).
# hadolint ignore=DL3016
RUN npm install --global --no-fund --no-audit "$(node -p 'require("./package.json").packageManager')" \
  && pnpm config set store-dir /pnpm/store --global

# Download every locked package first, so this layer is reused until the lockfile changes.
RUN --mount=type=cache,id=nd-pnpm-store,target=/pnpm/store \
  pnpm fetch --frozen-lockfile

COPY . .
RUN --mount=type=cache,id=nd-pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --offline \
  && pnpm --filter "@nd/api..." run build \
  && pnpm --filter @nd/api deploy --prod --legacy /out

# Hook for the web app. The API will also serve the built web app; when it
# lands, replace this stage with one that builds it and leaves the static
# files in /web. They are copied to /app/public in the runtime image.
FROM build AS web
RUN mkdir -p /web

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:856db4bb580bcae43603aeba041fb63ed778add6d65a48a09dcdf6005a271b2c AS runtime

ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="nd-api" \
  org.opencontainers.image.description="nd HTTP API, background jobs and Stripe webhooks" \
  org.opencontainers.image.source="https://github.com/sprintengine/nd" \
  org.opencontainers.image.licenses="Apache-2.0" \
  org.opencontainers.image.version="${VERSION}" \
  org.opencontainers.image.revision="${REVISION}"

ENV NODE_ENV=production \
  HOST=0.0.0.0 \
  PORT=3000
WORKDIR /app

# Files stay owned by root and read-only to the nonroot user that runs them.
COPY --from=build /out/package.json ./package.json
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/dist ./dist
COPY --from=web /web ./public

USER 65532:65532
EXPOSE 3000

# Liveness only: /healthz answers while the process runs. /readyz also checks Postgres.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["/nodejs/bin/node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/healthz`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

# The base image's entrypoint is node, so Node.js is PID 1 and receives
# SIGTERM directly; the app closes its server and pools before exiting.
CMD ["--enable-source-maps", "dist/main.js"]
