#!/bin/sh
# Start an isolated verification server for this repo and record its pid.
# Usage: launch.sh [PORT]      (PORT defaults to 4827)
# Static repos: serves public/. Vite repos: builds, then serves the production build with vite preview.
set -eu
cd "$(dirname "$0")/../../.."
RUN=${VERIFY_RUN:?set VERIFY_RUN}
EVID=${VERIFY_EVIDENCE:?set VERIFY_EVIDENCE}
PORT=${1:-4827}
mkdir -p "$RUN" "$EVID"
if ss -ltnH "sport = :$PORT" | grep -q .; then echo "launch: port $PORT is taken; pass another port"; exit 1; fi
[ -d node_modules ] || npm ci
npm run build > "$RUN/build.log" 2>&1 || { echo "launch: build failed; see $RUN/build.log"; exit 1; }
npx vite preview --host 127.0.0.1 --port "$PORT" --strictPort > "$RUN/server.log" 2>&1 &
echo $! > "$RUN/server.pid"
echo "http://127.0.0.1:$PORT" > "$RUN/url"
printf '%s\n' 'Mid Valley' > "$RUN/marker"
for i in $(seq 1 60); do
  if curl -fsS --max-time 2 "http://127.0.0.1:$PORT/" >/dev/null 2>&1; then ss -ltnpH "sport = :$PORT" 2>/dev/null | sed -n 's/.*pid=\([0-9][0-9]*\).*/\1/p' | head -1 > "$RUN/listener.pid"
  echo "launch: ready http://127.0.0.1:$PORT (pid $(cat "$RUN/server.pid"))"; exit 0; fi
  sleep 0.5
done
echo "launch: server did not become ready; see $RUN/server.log"; exit 1
