# FlowForge backend (NestJS) production image
FROM node:22-bookworm-slim AS build
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.28.5 --activate

COPY . .
RUN pnpm install --frozen-lockfile --ignore-scripts \
  && pnpm --filter @wf/shared build \
  && pnpm --filter @wf/graph-validator build \
  && pnpm --filter @wf/api build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000

COPY --from=build /app /app
WORKDIR /app/apps/api

EXPOSE 3000
CMD ["node", "dist/main.js"]
