#!/usr/bin/env bash
# Starts a local Stellar network (protocol 30) for tests and waits until RPC is healthy.
set -euo pipefail
image="stellar/quickstart@sha256:f71acf58972277966ca954ae24c8cec4c028b1dd7e0ee2d588d50e099e6ae14c"
docker run -d --name stellar-local -p 8000:8000 "$image" --local --enable rpc,horizon,friendbot
for _ in $(seq 1 90); do
  if curl -fsS -X POST http://localhost:8000/rpc -H 'content-type: application/json' \
      -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' | grep -q '"status":"healthy"' \
    && curl -fsS "http://localhost:8000/friendbot?addr=GDWJRWC5JOCM7RP5EYKTM5VUZ35PUD5LHHYAUD4XOQWAC2BBQHIIEIUQ" >/dev/null; then
    echo "Local network is ready."
    exit 0
  fi
  sleep 5
done
echo "The local network did not become healthy in time." >&2
docker logs stellar-local | tail -50 >&2
exit 1
