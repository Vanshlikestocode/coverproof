# CoverProof API: onnxruntime inference only, no torch in the image.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /srv
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY ai-engine/appealwise_engine ai-engine/appealwise_engine
COPY ai-engine/models ai-engine/models
COPY ai-engine/artifacts/docs.json ai-engine/artifacts/spans.json.gz ai-engine/artifacts/bm25.npz \
     ai-engine/artifacts/dense.npy ai-engine/artifacts/eval.json ai-engine/artifacts/
COPY backend backend
RUN useradd --create-home --uid 10001 app && chown -R app /srv
USER app
WORKDIR /srv/backend
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
