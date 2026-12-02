# KeepWise API — production image.
#   docker build -t keepwise-api ./backend
# Headless Chrome is skipped (SCRAPER_BROWSER=off); static extraction, PDF, OCR and AI all work.

FROM node:22-slim AS build
WORKDIR /app
ENV PUPPETEER_SKIP_DOWNLOAD=true
COPY package*.json ./
RUN npm ci --include=dev
COPY tsconfig*.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=4000 \
    SCRAPER_BROWSER=off \
    EMBEDDINGS_CACHE_DIR=/app/.cache/models \
    OCR_CACHE_DIR=/app/.cache/tesseract \
    UPLOAD_DIR=/app/uploads
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
RUN mkdir -p /app/.cache /app/uploads && chown -R node:node /app
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
