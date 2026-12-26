# Para la muestra de portafolio (datos ficticios en memoria, con cuentas públicas) defina la variable
# RENTACAR_DEMO=1 al ejecutar. La imagen no la activa por su cuenta.
FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY src ./src
COPY public ./public
# APP_URL debe ser la dirección pública exacta (https). TRUST_PROXY=1 solo detrás del proxy del alojamiento.
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 TZ=America/Santiago
USER node
EXPOSE 3000
CMD ["node","server.js"]
