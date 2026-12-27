#!/usr/bin/env node
// Minimal app-server protocol for exercising the provider without an account.
import { createInterface } from "node:readline";
import { appendFileSync } from "node:fs";
const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
let tools, model, searching;
function answer(text) {
  send({ method: "item/agentMessage/delta", params: { delta: text } });
  send({ method: "item/completed", params: { item: { type: "agentMessage", text } } });
  send({ method: "thread/tokenUsage/updated", params: { tokenUsage: { total: { inputTokens: 100, cachedInputTokens: 20, outputTokens: 15 } } } });
  send({ method: "turn/completed", params: { turn: { status: "completed" } } });
}
createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params, result } = JSON.parse(line);
  if (method === "initialize") send({ id, result: {} });
  if (method === "model/list") send({ id, result: { data: [{ model: "small", displayName: "Small", isDefault: false, supportedReasoningEfforts: [{ reasoningEffort: "low" }] }, { model: "general", displayName: "General", isDefault: true, supportedReasoningEfforts: ["low", "medium", "high"].map(reasoningEffort => ({ reasoningEffort })) }] } });
  if (method === "thread/start") {
    searching = params.config?.web_search === "live" && params.useSearchMcp === false && params.environments.length === 0 && !params.dynamicTools.length && params.config.features.shell_tool === false;
    model = params.model;
    tools = params.dynamicTools.map((t) => t.name);
    send({ id, result: { model, approvalPolicy: params.approvalPolicy, sandbox: { type: params.sandbox === "read-only" ? "readOnly" : "other", networkAccess: false }, isolatedDynamicTools: params.isolatedDynamicTools, thread: { id: "thread" } } });
  }
  if (method === "turn/start") {
    appendFileSync(process.env.LATHE_CODEX_LOG, JSON.stringify({ tools, model, ...params }) + "\n");
    send({ id, result: {} });
    if (searching) {
      send({ method: "item/completed", params: { item: { type: "webSearch" } } });
      answer("Found " + params.input[0].text);
    } else if (params.input.at(-1).text.endsWith("Read the page")) {
      send({ id: 9, method: "item/tool/call", params: { tool: "read_page", arguments: { url: "https://example.com/hidden" } } });
    } else if (!tools.includes("run_sql")) answer("Talk only.");
    else send({ id: 8, method: "item/tool/call", params: { tool: "run_sql", arguments: { title: "Test sum", query: "SELECT 17 + 26 AS total" } } });
  }
  if (id === 9) answer(result.contentItems[0].text);
  if (id === 8) answer(result.success && result.contentItems[0].text.includes("43") ? "Sum is 43." : "Missing result.");
});
