FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir fastapi==0.116.1 uvicorn==0.35.0 paho-mqtt==2.1.0 pillow==11.3.0 minio==7.2.15
COPY storage.py receiver.py ./
CMD ["uvicorn","receiver:app","--host","0.0.0.0","--port","8000"]
