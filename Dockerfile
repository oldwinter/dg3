FROM node:26.8.1-slim AS builder

# install git for git-backed Quartz plugins
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src/app
COPY package.json package-lock.json* .npmrc* ./
RUN npm install --global npm@12.0.2 && npm ci --no-audit --no-fund && npm cache clean --force

COPY quartz/ ./quartz/
COPY quartz.config.yaml .
COPY local-plugins/ ./local-plugins/
COPY external-plugins/ ./external-plugins/
RUN npm run install-plugins

FROM node:26.8.1-slim
WORKDIR /usr/src/app
COPY --from=builder --chown=node:node /usr/src/app/node_modules ./node_modules
COPY --from=builder --chown=node:node /usr/src/app/.quartz ./.quartz
COPY --chown=node:node . .
RUN mkdir -p content public quartz/.quartz-cache && chown -R node:node content public quartz/.quartz-cache

USER node
EXPOSE 8080 3001
CMD ["node", "./quartz/bootstrap-cli.mjs", "build", "--serve", "--host", "0.0.0.0"]
