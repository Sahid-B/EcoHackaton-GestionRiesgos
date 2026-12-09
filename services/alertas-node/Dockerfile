FROM node:20-alpine AS dependencias
WORKDIR /app
COPY services/alertas-node/package*.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:20-alpine
ENV NODE_ENV=production ALERTAS_HOST=0.0.0.0 PUERTO_ALERTAS=3000
WORKDIR /app
COPY --from=dependencias --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node services/alertas-node/package.json ./
COPY --chown=node:node services/alertas-node/src ./src
USER node
EXPOSE 3000
CMD ["node", "src/index.js"]
