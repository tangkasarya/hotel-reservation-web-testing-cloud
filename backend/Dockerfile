# Stage 1: Builder (install dependensi produksi saja)
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

# Stage 2: Runner (Alpine + runtime Node.js saja tanpa npm/yarn/corepack)
FROM alpine:3.20 AS runner
WORKDIR /app

RUN apk add --no-cache nodejs \
    && addgroup -S node \
    && adduser -S node -G node

COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src

USER node
EXPOSE 3000
CMD ["node", "src/index.js"]