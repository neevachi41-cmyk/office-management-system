FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.24.0 --activate
WORKDIR /app

COPY pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/

RUN pnpm install --frozen-lockfile || pnpm install

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN pnpm --filter @oms/shared build
RUN pnpm --filter @oms/api db:generate
RUN pnpm --filter @oms/api build

EXPOSE 4000
CMD ["sh", "-c", "pnpm --filter @oms/api db:migrate && node apps/api/dist/main.js"]
