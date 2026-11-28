FROM python:3.12-slim

WORKDIR /app
# Packages are installed from wheels/ in the repo, offline: the Condense build machine
# cannot reliably reach pypi.org. Refresh with scripts/download_wheels.sh after changing requirements.
COPY requirements.txt .
COPY wheels ./wheels
RUN pip install --no-cache-dir --no-index --find-links ./wheels -r requirements.txt && rm -rf ./wheels

COPY metrobridge ./metrobridge

# Logs reach Condense immediately.
ENV PYTHONUNBUFFERED=1

# APP picks which app runs: probe, simulator, demand, planner, operations, gateway.
CMD ["python", "-m", "metrobridge"]
