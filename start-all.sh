#!/usr/bin/env bash
# HARNESS: Vite on 5150, doc runtime server.ts on 8150 (doc: 5173/8200, server.ts honours PORT),
# server.langgraph.ts on 8151 (LangGraphAgent -> sample_agent on LangGraph-react's :8050, FINDINGS.md #1).
cd "$(dirname "$0")/my-copilot-app"
mkdir -p ../logs
set -a; . ./.env; set +a
(PORT=8150 npx tsx server.ts > ../logs/runtime-8150.log 2>&1) &
(PORT=8151 npx tsx server.langgraph.ts > ../logs/runtime-8151.log 2>&1) &
(npm run dev > ../logs/vite-5150.log 2>&1) &
wait
