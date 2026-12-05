ARG BASE_IMAGE=limix-cloud-home:beta
FROM python:3.14.10-slim-bookworm AS fcc-runtime
RUN python -m pip install --no-cache-dir 'https://files.pythonhosted.org/packages/05/f3/b6b4351810d600c3d06c2d8af3b0873103caa05ece615ee4957e9dc1268b/free_claude_code-6.19.71-py3-none-any.whl#sha256=5958f779f28aa790d12ed7a5096d1ca9051fb3287d350a6ba2f48488eb388c53'

FROM node:24-bookworm-slim AS runtime-assets
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates unzip && rm -rf /var/lib/apt/lists/*
COPY server/drivers/antigravity-release.ts /tmp/antigravity-release.ts
COPY deploy/managed-beta/install-antigravity.mjs /tmp/install-antigravity.mjs
RUN node /tmp/install-antigravity.mjs

FROM ${BASE_IMAGE}
COPY --from=fcc-runtime /usr/local/ /opt/limix-fcc/
COPY deploy/managed-beta/fcc-worker.py /opt/limix-fcc/worker.py
COPY deploy/managed-beta/start-home-fcc.sh /opt/limix-fcc/start-home.sh
CMD ["/bin/sh", "/opt/limix-fcc/start-home.sh"]
RUN LD_LIBRARY_PATH=/opt/limix-fcc/lib /opt/limix-fcc/bin/python3 -I -c 'from free_claude_code.runtime.bootstrap import build_asgi_app'
COPY --from=runtime-assets /opt/limix-antigravity/ /opt/limix-antigravity/
ENV PATH="/opt/limix-antigravity:${PATH}"

COPY deploy/managed-beta/wake-proxy.mjs /opt/limix-wake-proxy.mjs
COPY deploy/managed-beta/power-probe.mjs /opt/limix-power-probe.mjs
