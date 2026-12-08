FROM node:22-alpine AS builder

RUN corepack enable && corepack prepare pnpm@10.24.0 --activate

WORKDIR /app

# Copy workspace configuration from repository root
COPY pnpm-workspace.yaml package.json tsconfig.base.json ./

# Copy application files
COPY apps/web ./apps/web

# Install dependencies
RUN pnpm install --frozen-lockfile

# Build web application
WORKDIR /app/apps/web

RUN pnpm build