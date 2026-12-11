FROM node:20-alpine AS build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/src src
COPY frontend/public public
# El frontend importa estas evidencias y el catalogo desde fuera de frontend/.
COPY docs/evidencias/cuantico-ibm.json /build/docs/evidencias/cuantico-ibm.json
COPY docs/evidencias/cuantico-territorio-simulador.json /build/docs/evidencias/cuantico-territorio-simulador.json
COPY services/cuantico-python/cuantico/catalogo_geografico.json /build/services/cuantico-python/cuantico/catalogo_geografico.json
ARG VITE_API_URL=/api
ENV VITE_API_URL=${VITE_API_URL}
# Token público de Cesium ion (queda en el bundle): vacío = mapa sin terreno ni edificios.
ARG VITE_CESIUM_ION_TOKEN=
ENV VITE_CESIUM_ION_TOKEN=${VITE_CESIUM_ION_TOKEN}
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /build/frontend/dist /usr/share/nginx/html
EXPOSE 8080
