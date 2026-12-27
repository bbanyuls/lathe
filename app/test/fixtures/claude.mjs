// Stands in for Claude Code in tests: speaks its line-by-line protocol, so the whole path from a question to an
// answer runs with no plan and no network. What the "AI" does is written in the question itself, as JSON lines:
// (or, to keep the question readable, in LATHE_CLAUDE_SCRIPT: a file with {"question": [orders]}, looked up by the question).
// {"run_python": {"title": "…", "code": "…"}} calls one of Lathe's tools, {"say": "…"} answers.
// Each tool's reply is appended to the file in LATHE_CLAUDE_LOG.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
// LATHE_CLAUDE_STATE: a file with what `auth status` answers. Usage and plan are made-up round numbers.
if (process.argv[2] === "auth") { console.log(process.env.LATHE_CLAUDE_STATE ? readFileSync(process.env.LATHE_CLAUDE_STATE, "utf8") : '{"loggedIn":true,"subscriptionType":"max"}'); process.exit(0); }
const IN_HOURS = (h) => new Date(Date.now() + h * 36e5).toISOString();
const send = (m) => process.stdout.write(JSON.stringify(m) + "\n");
const session_id = "11111111-1111-4111-8111-111111111111";
const waiting = new Map();
let n = 0;
const rpc = (method, params) => new Promise((done) => {
  const request_id = `t${++n}`;
  waiting.set(request_id, done);
  send({ type: "control_request", request_id, request: { subtype: "mcp_message", server_name: "lathe", message: { jsonrpc: "2.0", id: n, method, params } } });
});
const pace = Number(process.env.LATHE_CLAUDE_PACE ?? 0), live = process.argv.includes("--include-partial-messages");
/** Writes something piece by piece, as the real one does. */
async function write(block, pieces) {
  if (!live) return;
  const event = (e) => send({ type: "stream_event", session_id, uuid: crypto.randomUUID(), parent_tool_use_id: null, event: e });
  event({ type: "content_block_start", index: 0, content_block: block });
  for (const delta of pieces) { event({ type: "content_block_delta", index: 0, delta }); if (pace) await new Promise((r) => setTimeout(r, pace)); }
  event({ type: "content_block_stop", index: 0 });
}
let begun = false, webHook;
async function turn(said) {
  const text = said.replace(/^<lathe>[\s\S]*?<\/lathe>\s*/, ""); // what Lathe adds about the project isn't the question
  if (process.env.LATHE_CLAUDE_PROMPT) appendFileSync(process.env.LATHE_CLAUDE_PROMPT, "\n" + said);
  send({ type: "system", subtype: "init", session_id, apiKeySource: "none", tools: [], mcp_servers: [], model: "test", cwd: process.cwd(), permissionMode: "default", slash_commands: [], output_style: "default", uuid: crypto.randomUUID() });
  if (process.argv.some(arg => arg === "--tools=WebSearch" || arg === "WebSearch") && process.argv.includes("--no-session-persistence")) {
    send({ type: "assistant", session_id, uuid: crypto.randomUUID(), parent_tool_use_id: null, message: { role: "assistant", content: [{ type: "tool_use", id: "search1", name: "WebSearch", input: { query: text } }] } });
    send({ type: "result", subtype: "success", is_error: false, session_id, uuid: crypto.randomUUID(), result: "Found " + said, usage: { input_tokens: 10, output_tokens: 5 } });
    return;
  }
  if (!begun) { begun = true; await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } }); }
  const script = process.env.LATHE_CLAUDE_SCRIPT ? JSON.parse(readFileSync(process.env.LATHE_CLAUDE_SCRIPT, "utf8"))[text.trim()] : undefined;
  for (const order of script ?? text.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l))) {
    const [[what, args]] = Object.entries(order);
    if (what === "say") { await write({ type: "text", text: "" }, args.match(/\S+\s*/g).map((t) => ({ type: "text_delta", text: t }))); send({ type: "assistant", session_id, uuid: crypto.randomUUID(), parent_tool_use_id: null, message: { id: "m", type: "message", role: "assistant", model: "test", content: [{ type: "text", text: args }], stop_reason: "end_turn", usage: { input_tokens: 0, output_tokens: 0 } } }); continue; }
    if (what === "web") { // Claude's own tool for web pages: asks Lathe first, then says what the page holds
      const id = `web${++n}`, ask = `p${n}`, input = { url: args.url, prompt: "" }, uuid = () => crypto.randomUUID();
      send({ type: "assistant", session_id, uuid: uuid(), parent_tool_use_id: null, message: { id: uuid(), type: "message", role: "assistant", model: "test", content: [{ type: "tool_use", id, name: "WebFetch", input }], stop_reason: null, usage: {} } });
      const said = await new Promise((done) => { waiting.set(ask, done); send({ type: "control_request", request_id: ask, request: { subtype: "hook_callback", callback_id: webHook, input: { hook_event_name: "PreToolUse", tool_name: "WebFetch", tool_input: input, tool_use_id: id } } }); });
      const may = said.response?.hookSpecificOutput?.permissionDecision === "allow";
      if (process.env.LATHE_CLAUDE_LOG) appendFileSync(process.env.LATHE_CLAUDE_LOG, JSON.stringify({ web: args.url, may }) + "\n");
      send({ type: "user", session_id, uuid: uuid(), parent_tool_use_id: null, message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, is_error: !may, content: may ? args.text : said.response?.message ?? "" }] } });
      continue;
    }
    await write({ type: "tool_use", id: "t", name: "mcp__lathe__" + what, input: {} }, JSON.stringify(args).match(/[\s\S]{1,24}/g).map((t) => ({ type: "input_json_delta", partial_json: t })));
    const r = await rpc("tools/call", { name: what, arguments: args });
    if (process.env.LATHE_CLAUDE_LOG) appendFileSync(process.env.LATHE_CLAUDE_LOG, JSON.stringify(r) + "\n");
  }
  send({ type: "result", subtype: "success", is_error: false, session_id, uuid: crypto.randomUUID(), result: "", duration_ms: 1, duration_api_ms: 1, num_turns: 1, total_cost_usd: 0, usage: { input_tokens: 200, output_tokens: 700, cache_read_input_tokens: 15400, cache_creation_input_tokens: 1900 }, permission_denials: [] });
}
createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const m = JSON.parse(line);
  if (m.request?.subtype === "initialize") webHook = m.request.hooks?.PreToolUse?.find(h => h.matcher === "WebFetch")?.hookCallbackIds[0];
  if (m.type === "control_request" && m.request.subtype === "initialize" && process.env.LATHE_CLAUDE_PROMPT && !process.argv.includes("--no-session-persistence")) writeFileSync(process.env.LATHE_CLAUDE_PROMPT, [process.argv.join(" "), m.request.systemPrompt ?? ""].flat().join("\n")); // what the AI is told
  if (m.type === "control_request" && m.request.subtype === "get_usage") send({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response: { rate_limits_available: true, rate_limits: { five_hour: { utilization: 34, resets_at: IN_HOURS(2) }, seven_day: { utilization: 91, resets_at: IN_HOURS(80) } } } } });
  else if (m.type === "control_request") send({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response: { hook_on_failure_supported: true } } });
  else if (m.type === "control_response") { waiting.get(m.response.request_id)?.(m.response.response?.mcp_response ?? m.response); waiting.delete(m.response.request_id); }
  else if (m.type === "user" && Array.isArray(m.message.content) && process.env.LATHE_CLAUDE_SAW) { // a question with pictures: what arrived
    writeFileSync(process.env.LATHE_CLAUDE_SAW, JSON.stringify(m.message.content.map((c) => c.type === "image" ? { type: c.type, media: c.source.media_type, size: c.source.data.length } : c)));
    void turn(m.message.content.map((c) => c.text ?? "").join("\n"));
  } else if (m.type === "user") void turn(typeof m.message.content === "string" ? m.message.content : m.message.content.map((c) => c.text ?? "").join("\n"));
}).on("close", () => process.exit(0));
