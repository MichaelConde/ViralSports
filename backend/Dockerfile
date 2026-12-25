# syntax=docker/dockerfile:1
# Imagen única del backend de ViralSports: la API y el worker son el mismo código con distinto comando
#   API:     node dist/src/main.js          (por defecto)
#   worker:  node dist/src/worker-main.js
#   ensayo:  node dist/scripts/mock-provider.js   (proveedor simulado de marcadores y feed ficticio)
#   semilla: node dist/scripts/seed.js            (solo fuera de producción)
# Ninguna clave entra en la imagen: llegan por variables de entorno en tiempo de ejecución (RNF-08).

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    UPLOAD_DIR=/app/uploads
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# migrate.ts las busca junto a dist/ (../../../migrations desde dist/src/db).
COPY migrations ./migrations
# Datos de contrato del proveedor simulado (perfil de ensayo). Inventados, sin secretos.
COPY test/fixtures ./test/fixtures
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 3000
CMD ["node", "dist/src/main.js"]
