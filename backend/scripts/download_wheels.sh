#!/usr/bin/env bash
# Re-download the Linux (x86_64, Python 3.12) wheels the Docker image installs offline.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf wheels
python3 -m pip download -r requirements.txt -d wheels --only-binary=:all: \
  --platform manylinux2014_x86_64 --platform manylinux_2_17_x86_64 --platform manylinux_2_28_x86_64 \
  --python-version 3.12 --implementation cp
