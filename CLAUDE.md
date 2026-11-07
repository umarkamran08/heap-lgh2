# LangGraph-vue

Docs QA harness for CopilotKit + LangGraph JS, Vue: https://docs.copilotkit.ai/vue/langgraph-typescript. One route per doc page, doc code verbatim, one clip per page. The goal is to show doc defects; fixes that hide one are banned. Overview, layout, Run and pipeline: [README.md](README.md).

## Rules

`.qa/` is the vendored copy of the shared tooling and rules (filled by the sync script; never edit it here).

@.qa/instructions/QA-RULES.md
@.qa/instructions/AUTORECORDER.md
@.qa/instructions/VOICE.md
@.qa/instructions/REVIEW.md
@.qa/instructions/REPORT.md

## This repo

- Ports (from `start-all.sh`): Vite **5150**; runtimes **8150** `server.ts` (doc's BuiltInAgent), **8151** `server.langgraph.ts` (LangGraphAgent → `sample_agent`), **8153** same with `GRAPH_ID=frontend_tools_harness`; own agent server **8152** (`agent/`, `langgraphjs dev`). Never 3000 / 8000; the doc's 5173 / 8200 / 8123 are overridden.
- The agent server binds IPv6 `::1` only: use `localhost`, not `127.0.0.1`.
- The repo runs on its own (no LangGraph-react needed). `agent/src/` is the doc's agent code, copied verbatim via LangGraph-react; `agent/src/subagents.ts` exports no graph (FINDINGS #7), so it isn't registered.
- Keys: `agent/.env` and `my-copilot-app/.env` (`OPENAI_API_KEY`, both). Names in [.env.example](.env.example). Never print or commit them.
- `server.langgraph.ts` exists because the doc's quickstart never connects a LangGraph agent (FINDINGS #1): it is HARNESS evidence, the finding stands.
- `vite` dev doesn't type-check: `vue-tsc` / `vite build` errors are build-only findings (QA-RULES section 5).
- FINDINGS cites React-side defects as "React #N" (LangGraph-react's `FINDINGS.md`).
- Recorder: `autorecorder/` (`npm run record -- --pages=<id>`, `record:list`, `doctor`). `autorecorder/core/` is frozen, see `autorecorder/CLAUDE.md`. Clips go to `autorecorder/videos/` (not committed).
