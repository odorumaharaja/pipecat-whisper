#!/usr/bin/env bash
set -e

# Detect local IP address and hostname dynamically
LOCAL_IP=$(hostname -I 2>/dev/null | awk '{print $1}')
HOST_NAME=$(hostname)

DOMAINS_LIST="localhost -> http://pipecat-whisper-app:7860"

if [ -n "$HOST_NAME" ]; then
    DOMAINS_LIST="${HOST_NAME}.local -> http://pipecat-whisper-app:7860, ${DOMAINS_LIST}"
fi

if [ -n "$LOCAL_IP" ]; then
    DOMAINS_LIST="${LOCAL_IP} -> http://pipecat-whisper-app:7860, ${DOMAINS_LIST}"
fi

export DOMAINS="${DOMAINS:-$DOMAINS_LIST}"

echo "🚀 Starting Pipecat Whisper with HTTPS DOMAINS='${DOMAINS}'"
exec docker compose up "$@"
