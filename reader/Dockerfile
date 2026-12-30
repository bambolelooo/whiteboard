FROM python:3.12-slim
RUN pip install --no-cache-dir onnxruntime==1.32.0 numpy==2.6.0 pillow==13.0.0
WORKDIR /app
COPY server.py model.py ./
USER nobody
EXPOSE 8000
CMD ["python", "server.py"]
