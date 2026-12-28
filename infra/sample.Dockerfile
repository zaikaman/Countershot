FROM node:24.11.1-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit && rm -rf node_modules/react node_modules/react-dom node_modules/scheduler

FROM alpine:3.23
RUN apk add --no-cache libstdc++ ffmpeg && adduser -D -H sample && mkdir /work && chown sample /work
COPY --from=deps /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY dist/sample dist/sample
COPY dist/web-sample dist/web-sample
COPY fixtures/cleared fixtures/cleared
ENV PORT=8080 COUNTERSHOT_SAMPLE_BIND=0.0.0.0 COUNTERSHOT_SAMPLE_WORK_ROOT=/work NODE_ENV=production
USER sample
HEALTHCHECK --interval=15s --timeout=4s --start-period=8s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/sample/api/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","--max-old-space-size=320","dist/sample/server.mjs"]
