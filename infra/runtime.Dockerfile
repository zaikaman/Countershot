FROM node:24.11.1-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit

FROM alpine:3.23 AS tools
RUN apk add --no-cache libstdc++ ffmpeg patchelf
COPY --from=deps /usr/local/bin/node /usr/bin/node
# Keep the runtime self-contained. The hosts need neither APK nor registry access.
RUN set -eu; mkdir -p /bundle/bin /bundle/lib; \
    cp /usr/bin/node /usr/bin/ffmpeg /usr/bin/ffprobe /bundle/bin/; \
    cp /lib/ld-musl-x86_64.so.1 /bundle/lib/; \
    for exe in /bundle/bin/*; do ldd "$exe" | awk '$2=="=>" && $3 ~ /^\// {print $3}' | xargs -r cp -L -t /bundle/lib/; done; \
    for exe in /bundle/bin/*; do patchelf --set-interpreter /home/sprite/countershot/lib/ld-musl-x86_64.so.1 --set-rpath /home/sprite/countershot/lib "$exe"; done
COPY --from=deps /app/node_modules /bundle/node_modules
FROM scratch AS test
COPY --from=tools /bundle /home/sprite/countershot
WORKDIR /home/sprite/countershot
RUN ["bin/node","--version"]
RUN ["bin/ffmpeg","-version"]
RUN ["bin/ffprobe","-version"]
FROM tools AS archive
COPY --from=test /home/sprite/countershot /verified
RUN cd /verified && find bin lib node_modules -type f | sort | xargs sha256sum > runtime.sha256 && tar -czf /runtime.tar.gz bin lib node_modules runtime.sha256
FROM scratch
COPY --from=archive /runtime.tar.gz /
