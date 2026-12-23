# Agent service only (FastAPI + Google ADK). Evo2 is deployed separately on Modal with `modal deploy main.py`.
FROM python:3.12-slim
WORKDIR /app
COPY requirements-agent.txt .
RUN pip install --no-cache-dir -r requirements-agent.txt
COPY variant_agent ./variant_agent
RUN useradd --create-home appuser
USER appuser
EXPOSE 8001
# The image has no curl; FastAPI always serves /openapi.json.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/openapi.json', timeout=4)"
CMD ["uvicorn", "variant_agent.server:app", "--host", "0.0.0.0", "--port", "8001"]
