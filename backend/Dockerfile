FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --default-timeout=120 --retries 10 -r requirements.txt

COPY metrobridge ./metrobridge

# Logs reach Condense immediately.
ENV PYTHONUNBUFFERED=1

# APP picks which app runs: probe, simulator, demand, planner, operations, gateway.
CMD ["python", "-m", "metrobridge"]
