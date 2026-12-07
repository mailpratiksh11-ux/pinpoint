# Build the frontend, then run the backend, which serves the API and the
# built site from one Node process. Used by Dokploy / any container host.
FROM node:22-slim AS build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
# Filtering code shared with the backend (shared/query.js).
COPY shared /app/shared
RUN npm run build

FROM node:22-slim
WORKDIR /app
# The backend has no dependencies, so it is copied as-is.
COPY backend ./backend
COPY shared ./shared
COPY --from=build /app/frontend/dist ./frontend/dist
ENV PORT=3000
ENV NODE_ENV=production
EXPOSE 3000
WORKDIR /app/backend
CMD ["node", "src/server.mjs"]
