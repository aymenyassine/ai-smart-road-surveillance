FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1
ENV SUMO_HOME=/usr/share/sumo

WORKDIR /app

# SUMO depuis les dépôts Ubuntu 22.04
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       sumo \
       sumo-tools \
       python3 \
       python3-pip \
    && rm -rf /var/lib/apt/lists/*

# Bindings Python
RUN pip3 install --no-cache-dir traci sumolib

COPY service.py ./
COPY entrypoint.sh ./
COPY fixtures/smoke/ ./smoke/

# Pré-compiler le réseau smoke pour le healthcheck
RUN netconvert \
    --node-files smoke/smoke.nod.xml \
    --edge-files smoke/smoke.edg.xml \
    --output-file smoke/smoke.net.xml

RUN chmod +x entrypoint.sh

EXPOSE 8090
ENTRYPOINT ["/bin/bash", "/app/entrypoint.sh"]
