FROM node:26-alpine

WORKDIR /app

# Refresco de paquetes do sistema (a data mantena o builder actualizada)
RUN echo "os-refresh 2026-12-02" && apk upgrade --no-cache

COPY --chown=node:node package.json ./
COPY --chown=node:node index.html mundo3d.css mundo3d.js mundos3d.js dudu3d.js audio3d.js server.js README.md ./
COPY --chown=node:node tests ./tests
COPY --chown=node:node respaldo ./respaldo
COPY --chown=node:node vendor ./vendor
COPY --chown=node:node assets ./assets

ENV PORT=3000 \
    NODE_ENV=production

EXPOSE 3000

USER node

CMD ["node", "server.js"]
