FROM python:3.12-slim AS worker

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

FROM worker AS gpu

# The GPU wheel takes precedence through PYTHONPATH while RapidOCR's dependency
# stays installed in the base environment. The two wheels own separate files.
COPY requirements-gpu.txt .
RUN pip install --no-cache-dir --no-deps --target /opt/onnxruntime-gpu -r requirements-gpu.txt \
    && find /opt/onnxruntime-gpu/nvidia -type d -name lib > /etc/ld.so.conf.d/smartroad-cuda.conf \
    && ldconfig
ENV PYTHONPATH=/opt/onnxruntime-gpu
COPY app ./app

FROM worker AS cpu
COPY app ./app
