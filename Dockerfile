FROM node:22-slim AS build
WORKDIR /srv
COPY client/package*.json client/
RUN npm ci --prefix client
COPY client client
RUN npm run build --prefix client

FROM node:22-slim
WORKDIR /srv
ENV NODE_ENV=production
COPY server/package*.json server/
RUN npm ci --omit=dev --prefix server
COPY server/src server/src
COPY --from=build /srv/client/dist client/dist
CMD ["node", "server/src/index.js"]
