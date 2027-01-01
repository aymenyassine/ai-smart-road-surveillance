FROM python:3.12-slim-bookworm

WORKDIR /app
ENV PYTHONUNBUFFERED=1

# 1. Install ALL native libs that SUMO binaries (netconvert, sumo) need
#    BEFORE installing the pip wheel so the smoke-test RUN step works.
RUN apt-get update && apt-get install -y --no-install-recommends \
        libatomic1 \
        libfox-1.6-0 \
        libgdal32 \
        libgl1 \
        libglu1-mesa \
        libx11-6 \
        libxext6 \
        libxrender1 \
        libxcursor1 \
        libxrandr2 \
        libxfixes3 \
        libxi6 \
        libxinerama1 \
    && rm -rf /var/lib/apt/lists/*

# 2. Install eclipse-sumo wheel (binaries link against the .so files above)
RUN pip install --no-cache-dir eclipse-sumo==1.21.0 traci==1.21.0 pyproj==3.7.1

ENV SUMO_HOME=/usr/local/lib/python3.12/site-packages/sumo

COPY service.py ./
COPY fixtures/smoke/ ./smoke/

# 3. Pre-build the smoke test network
RUN netconvert \
    --node-files smoke/smoke.nod.xml \
    --edge-files smoke/smoke.edg.xml \
    --output-file smoke/smoke.net.xml

EXPOSE 8090
ENTRYPOINT ["python", "/app/service.py"]
