FROM python:3.12-slim-bookworm

WORKDIR /app
ENV PYTHONUNBUFFERED=1
RUN pip install --no-cache-dir eclipse-sumo==1.29.0 traci==1.29.0 pyproj==3.7.1
RUN apt-get update \
    && apt-get install -y --no-install-recommends libatomic1 libgl1 libx11-6 libxext6 libxrender1 \
    && rm -rf /var/lib/apt/lists/*
COPY service.py ./
COPY fixtures/smoke/ ./smoke/
RUN netconvert --node-files smoke/smoke.nod.xml --edge-files smoke/smoke.edg.xml \
    --output-file smoke/smoke.net.xml
ENV SUMO_HOME=/usr/local/lib/python3.12/site-packages/sumo

EXPOSE 8090
ENTRYPOINT ["python", "/app/service.py"]
