<script setup lang="ts">
import { CopilotKitProvider } from "@copilotkit/vue/v2";
import DashboardAgent from "../components/DashboardAgent.vue";
</script>

<template>
  <!-- HARNESS: doc has runtime-url="/api/copilotkit" (404 on Vite, FINDINGS.md). Absolute URL to server.langgraph.ts (8152, LangGraph-react frontend_tools_harness graph = doc frontend-tools.ts minus temperature) to check the tool against a LangGraph agent. -->
  <CopilotKitProvider runtime-url="http://localhost:8152/api/copilotkit">
    <DashboardAgent />
  </CopilotKitProvider>
</template>
