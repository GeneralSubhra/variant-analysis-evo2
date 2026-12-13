# Agent service only (FastAPI + Google ADK). Evo2 is deployed separately on Modal with `modal deploy main.py`.
FROM python:3.12-slim
WORKDIR /app
COPY requirements-agent.txt .
RUN pip install --no-cache-dir -r requirements-agent.txt
COPY variant_agent ./variant_agent
EXPOSE 8001
CMD ["uvicorn", "variant_agent.server:app", "--host", "0.0.0.0", "--port", "8001"]
