FROM node:24-alpine3.23 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit

FROM node:24-alpine3.23
RUN apk add --no-cache ffmpeg su-exec && ffmpeg -version && ffprobe -version
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY package.json .
COPY dist/scripts/bootstrap.js dist/scripts/workspace.js dist/scripts/
COPY dist/server dist/server
COPY dist/shared dist/shared
COPY dist/web dist/web
ENV PORT=8080 NODE_ENV=production COUNTERSHOT_WORKSPACES=/data/workspaces
EXPOSE 8080
# The volume mounts as root. Only the private workspace directory belongs to Node.
CMD ["sh","-ec","umask 077; mkdir -p \"$COUNTERSHOT_WORKSPACES\"; chown node:node \"$COUNTERSHOT_WORKSPACES\"; exec su-exec node node --max-old-space-size=384 dist/scripts/workspace.js"]
