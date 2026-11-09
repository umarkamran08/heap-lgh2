# Findings — LangGraph-vue (LangGraph JS / TypeScript + Vue)
Open doc defects only. A finding is proposed first and added only after the owner approves it (Claude Code proposes after the daily review and the owner approves locally: `.qa/instructions/QA-RULES.md` section 6). Numbers are stable IDs (code cites `FINDINGS.md #N`), so gaps are removed findings. React-side findings are in `LangGraph-react/FINDINGS.md` (cited as React #N).
Stack: `@copilotkit/vue`/`runtime` 1.85.0 (declared ^1.85.0), `@copilotkit/core` 1.85.0 (transitive), `zod` 3.25.76 (transitive), `vue` 3.5.44 (declared ^3.5.42), `vite` 8.3.5 (declared ^8.2.2), `tsx` 4.23.15, agent: LangGraph JS server from `LangGraph-react/agent` (`@langchain/langgraph` 1.7.0, `@copilotkit/sdk-js` 1.85.0), Node 26.7.0, Windows 11. Docs: https://docs.copilotkit.ai/vue/langgraph-typescript (snapshot 2026-11-05)

## Dev blockers (seen with `npm run dev` and normal use of the page)

### [Quickstart](https://docs.copilotkit.ai/vue/langgraph-typescript/quickstart)
**#1 The LangGraph Vue quickstart never connects a LangGraph agent.**
- **Doc (`.md` export):** `server.ts` registers `default: new BuiltInAgent({ model: "openai:gpt-5-mini", prompt: "You are a helpful assistant for a Vue app." })`. The page's own callout says "Already have an agent? Do not use BuiltInAgent … If you already have a LangGraph … agent, use your framework's quickstart for the runtime wiring". The LangGraph quickstart it points to is a Next.js `route.ts` (and the landing page's `/langgraph/quickstart` link goes to the Python track, #10).
- **Result:** following the page verbatim gives a working chat answered by OpenAI through `BuiltInAgent` (`/info` reports `"className":"BuiltInAgent"`). No LangGraph graph is ever involved, and no Vue page shows `LangGraphAgent` wired into the standalone Node `server.ts`.
- **Confirmed by harness:** the same `server.ts` with `default: new LangGraphAgent({ deploymentUrl: "http://localhost:8050", graphId: "sample_agent" })` (import and options from the rendered landing page's Next.js snippet) works with the doc's Vue `App.vue`, changed only in the port (`server.langgraph.ts`, route `/quickstart-langgraph`). `runtime-url` against a separate runtime server works (CORS on).

**#2 The rendered Vue quickstart page has no Vue quickstart on it.**
- **Doc:** https://docs.copilotkit.ai/vue/langgraph-typescript/quickstart answers `307` and lands on `/vue/langgraph-typescript` (title "Vue quickstart").
- **Result:** in a browser the page shows the LangGraph landing content: "Bring your LangGraph agents into any app", "LangGraph and CopilotKit running together, in the React frontend.", "Build with LangGraph", "Start building", and "Connect your agent" with a Next.js route (`createCopilotRuntimeHandler`, `export const GET = handler; export const POST = handler; …`). There's no `npm create vue`, no `@copilotkit/vue` and no `server.ts`. Its embedded live demo (`showcase-langgraph-typescript-production.up.railway.app/vue/agentic-chat`) returns `404`. The Vue steps exist only in the page's `.md` export. Same defect as Antigravity-vue #9. Seen in `LANGGRAPH-vue-01-Quickstart`.

### [Chat Components](https://docs.copilotkit.ai/vue/langgraph-typescript/agentic-chat-ui)
**#5 The Vue page's code is React/Next and crashes when used in Vue.**
- **Doc:** "Wrap your UI in `<CopilotKit>` once … and drop `<CopilotChat>`", then `// src/app/demos/agentic-chat/page.tsx` with `<CopilotKit runtimeUrl="/api/copilotkit" agent="agentic_chat"><Chat /></CopilotKit>`, and `suggestions.ts` calling `useConfigureSuggestions({...})` with no import.
- **Error:** `Uncaught ReferenceError: useConfigureSuggestions is not defined`; the page renders blank. In a Vue template `<CopilotKit>` and `<Chat>` don't resolve (`@copilotkit/vue/v2` has `CopilotKitProvider`/`CopilotChat`, no `CopilotKit`), `Chat` is never defined, and no step registers an agent named `agentic_chat`. "The live `agentic-chat` cell above" is the showcase `/vue/agentic-chat` iframe, which is `404`. Seen in `LANGGRAPH-vue-03-ChatComponents`.

### [Sub-Agents](https://docs.copilotkit.ai/vue/langgraph-typescript/multi-agent/subagents)
**#7 The page can't be built: the graph is never assembled and there's no Vue frontend code.**
- **Doc:** the agent file (`subagents.ts` / `src/agent/subagents.ts`) ends at `const tools = createSubAgentTools();`. `StateGraph`, `START`, `MemorySaver`, `ToolNode` and `convertActionsToDynamicStructuredTools` are imported but never used: there's no supervisor node, no `.compile()` and no `export const graph`, so there's nothing to put in `langgraph.json`. The first block is published twice (in the "Wire CopilotKit state" step and again below it). "Rendering a live delegation log" says "On the frontend, the delegation log is a reactive render of the `delegations` slot." and then shows nothing: no Vue component, no state composable.
- **Result:** no Vue route can be implemented from this page. The demo iframe is the React showcase (`/demos/subagents`). Seen in `LANGGRAPH-vue-04-SubAgents`.

### [WebMCP](https://docs.copilotkit.ai/vue/langgraph-typescript/webmcp)
**#6 The tool handler calls `searchOrders`, which the page never defines, so the agent never replies.**
- **Doc:** `OrderSearch.vue` registers `useFrontendTool({ name: "searchOrders", … handler: async ({ status }) => { const orders = await searchOrders(status); return JSON.stringify(orders); } })`. `searchOrders` is never defined, imported or described on the page. `OrderSearch.vue` also has no `<template>` (Vue warn).
- **Result:** with the verbatim component inside the quickstart provider, "Use the searchOrders tool to find my open orders." gets no reply and no error: the chat just stops (probe 2026-11-09, 94 s, no console errors, no failed requests). Seen in `LANGGRAPH-vue-05-WebMCP`.
- **Confirmed by harness:** with an invented in-memory `searchOrders` (HARNESS copy `OrderSearch.harness.vue`, route `/webmcp-harness`) the agent lists the open orders. The order data has to be made up, so the reader is left guessing.

## Minor notes
- #3 Frontend Tools: `runtime-url="/api/copilotkit"` is relative, but the quickstart runtime is a separate server (`http://localhost:8200`) and Vite has no proxy, so every run 404s (`Runtime info request failed with status 404`). With the absolute URL the tool works (HARNESS route `/frontend-tools-builtin`).
- #4 Frontend Tools: with a LangGraph agent the tool is only called if the graph binds `convertActionsToDynamicStructuredTools(state.copilotkit?.actions ?? [])`; the page shows no agent-side code (route `/frontend-tools-lgtools` confirms it).
- #8 Sub-Agents: the warning callout says "Give every delegation a stable `id` and merge new entries by that `id` … a slot that blindly appends … the log doubles when a thread is continued", but the published reducer is a blind append: `reducer: (a, b) => [...(a ?? []), ...(b ?? [])]`.
- #9 Quickstart "Where to go next": three links 404 because the path is doubled: `/vue/langgraph-typescript/vue/generative-ui/tool-based`, `/vue/langgraph-typescript/vue/AG-UI-Streams`, `/vue/langgraph-typescript/vue/prebuilt-components/copilot-threads-drawer`.
- #10 The rendered quickstart/landing page links to `/langgraph/build-with-agents` and `/langgraph/quickstart`, which redirect to the **Python** track (`/langgraph-python/...`).
- #11 `zod` (Frontend Tools, WebMCP) and `@copilotkit/core` (WebMCP `webmcp.ts`) are imported, but no Vue install step adds them. They resolve only transitively (3.25.76, 1.84.1).
- #12 Quickstart: `export OPENAI_API_KEY=sk-...` is bash-only, with no Windows form. `App.vue` hardcodes `8200` while `server.ts` honours `PORT`, so a port change means editing both.

## Build-only (`vue-tsc` / `vite build`; `npm run dev` runs fine)
- #13 `vue-tsc --build`: `src/webmcp.ts(13,30): error TS2304: Cannot find name 'searchOrders'.` (the core-only WebMCP snippet). The other two `vue-tsc` errors belong to dev blockers #5 (`useConfigureSuggestions`) and #6 (`OrderSearch.vue`).
