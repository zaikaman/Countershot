FROM node:24.11.1-bookworm-slim@sha256:48abc13a19400ca3985071e287bd405a1d99306770eb81d61202fb6b65cf0b57 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit

# The film renderer needs FFmpeg 8 (including scale reset_sar). Keep the
# media loader private to these two executables. Python uses Debian glibc.
FROM alpine:3.23@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2 AS media
RUN apk add --no-cache ffmpeg=8.0.1-r1 patchelf=0.18.0-r3
RUN set -eu; root=/opt/countershot/media; mkdir -p "$root/bin" "$root/lib"; \
    cp /usr/bin/ffmpeg /usr/bin/ffprobe "$root/bin/"; \
    cp /lib/ld-musl-x86_64.so.1 "$root/lib/"; \
    for exe in "$root/bin/"*; do \
      ldd "$exe" | awk '$2=="=>" && $3 ~ /^\// {print $3}' | xargs -r cp -L -t "$root/lib/"; \
      patchelf --set-interpreter "$root/lib/ld-musl-x86_64.so.1" --set-rpath "$root/lib" "$exe"; \
    done

FROM scratch AS media-export
COPY --from=media /opt/countershot/media /opt/countershot/media
RUN ["/opt/countershot/media/bin/ffmpeg", "-version"]
RUN ["/opt/countershot/media/bin/ffprobe", "-version"]

FROM python:3.12-slim-bookworm@sha256:632b142d1919e68b62ff253ce73cec78dc0ea7ae7809f096f50e36311ac3d0b2 AS base
RUN apt-get update && apt-get install -y --no-install-recommends gosu libseccomp2 libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1000 node && useradd --uid 1000 --gid node --create-home node
COPY --from=deps /usr/local/bin/node /usr/local/bin/node
COPY --from=media-export /opt/countershot/media /opt/countershot/media
ENV PATH="/opt/countershot/media/bin:${PATH}"
WORKDIR /app
COPY infra/owner-wheels.txt infra/
RUN test "$(uname -m)" = x86_64 && node --version \
    && python3.12 -I -B -m pip install --no-cache-dir --no-compile --disable-pip-version-check \
      --only-binary=:all: --require-hashes -r infra/owner-wheels.txt \
    && python3.12 -I -B -m pip check
COPY scripts/memory-assets.json scripts/
COPY infra/install-owner-models.py infra/
RUN --network=none --mount=type=bind,source=dist/models,target=/assets \
    python3.12 -I -B infra/install-owner-models.py /assets /opt/countershot/models
COPY scripts/memory-models.py scripts/owner-worker.py scripts/
# An unmounted rehearsal needs the same parent traversal as a fresh volume.
# Create it before the runtime process sets its private umask.
RUN mkdir -p /data && chown node:node /data && chmod 0711 /data
COPY --from=deps /app/node_modules node_modules
ENV PORT=8080 NODE_ENV=production COUNTERSHOT_WORKSPACES=/data/workspaces
ENV COUNTERSHOT_OWNER_SEARCH=isolated COUNTERSHOT_MEMORY_PYTHON=/usr/local/bin/python3.12 COUNTERSHOT_MEMORY_MODELS=/opt/countershot/models
EXPOSE 8080
# The original volume stays at /legacy. The account cache lives on the ephemeral root.
CMD ["sh","-ec","umask 077; mkdir -p \"$COUNTERSHOT_WORKSPACES\"; chown node:node \"$COUNTERSHOT_WORKSPACES\"; exec gosu node node --max-old-space-size=384 dist/scripts/workspace.js"]

FROM base AS runtime
COPY package.json .
COPY dist/scripts/bootstrap.js dist/scripts/workspace.js dist/scripts/
COPY dist/server dist/server
COPY dist/shared dist/shared
COPY dist/web dist/web
