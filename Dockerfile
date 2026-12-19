FROM node:22-alpine AS base
# Node 22 LTS (Jod). Keep the major in step with .nvmrc and package.json engines.node;
# __tests__/pnpm-toolchain.test.ts fails the build if they drift. Dependabot is
# configured not to raise the major on its own (see .github/dependabot.yml).
# pnpm 12 is a native binary shipped as @pnpm/exe.* optionalDependencies, so the
# npm `pnpm` package resolves linux-{x64,arm64}-musl here without running its own
# install scripts. --ignore-scripts covers this npm install only; Hub's own
# prebuild still runs under `pnpm run build` below.
RUN npm install -g pnpm@12.18.0 --ignore-scripts
WORKDIR /app

FROM base AS build
# Only for builds without HUB_VERSION (forks, tag checkouts): next.config.ts
# resolves the version with `git describe`. The final image stays git-free.
RUN apk add --no-cache git
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/survey-journal/package.json ./packages/survey-journal/
RUN pnpm ci
COPY . .
# Our release pipeline passes the version from the git tag
# (scripts/release-prepare.sh); package.json itself holds 0.0.0-local. Without
# the arg, next.config.ts reads git: the release tag on main or a hotfix line,
# otherwise branch and commit. The About dialog shows the result. Workspace
# packages carry the same version.
ARG HUB_VERSION=""
RUN if [ -n "${HUB_VERSION}" ]; then \
      npm pkg set version="${HUB_VERSION}" && \
      for p in packages/*/; do (cd "$p" && npm pkg set version="${HUB_VERSION}"); done; \
    fi
RUN pnpm run build

FROM base
# Run as the non-root `node` user (uid 1000) the base image already provides,
# so the Helm chart can enforce runAsNonRoot. --chown matters as much as USER:
# COPY otherwise preserves the build host's directory permissions, and a
# restrictive local umask yields an image that cannot read its own /app/public
# and crashes on startup once it is no longer root.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
CMD ["node", "server.js"]
