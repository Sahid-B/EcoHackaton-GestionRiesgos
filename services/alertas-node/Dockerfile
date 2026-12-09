FROM node:20-alpine
WORKDIR /app
COPY services/alertas-node/package.json services/alertas-node/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY services/alertas-node/src src
USER node
EXPOSE 3000
CMD ["node", "src/index.js"]
