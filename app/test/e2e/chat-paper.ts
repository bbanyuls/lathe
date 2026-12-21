// Exercise the session's real tool handler and compiler without sending a question to a provider.
import { build } from "esbuild";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = path.resolve(import.meta.dirname, "../.out/chat-paper");
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const file = path.join(dir, "session.mjs");
await build({
  entryPoints: [path.resolve(import.meta.dirname, "../../electron/session.ts")],
  outfile: file, bundle: true, platform: "node", format: "esm", packages: "external",
  plugins: [{ name: "local-agent", setup(b) {
    b.onResolve({ filter: /claude-agent-sdk$/ }, args =>
      args.namespace === "stub" ? { path: args.path, external: true } : { path: "agent", namespace: "stub" });
    b.onResolve({ filter: /\/kernel\.js$/ }, () => ({ path: "kernel", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, args => ({ contents: args.path === "kernel" ?
      'export class Kernel { async run() { return {}; } stop() {} }' : `
      export { tool } from "@anthropic-ai/claude-agent-sdk";
      export const createSdkMcpServer = config => config;
      export async function* query({ prompt, options }) {
        const tool = options.mcpServers.lathe.tools.find(t => t.name === "prepare_paper");
        if (!options.allowedTools.includes("mcp__lathe__prepare_paper")) throw Error("Tool unavailable");
        if (prompt !== "no request") {
          const result = await tool.handler({}, {});
          if (!!result.isError !== (prompt === "empty")) throw Error("Unexpected scheduling decision");
        }
        if (prompt === "cancel") options.abortController.abort();
        yield { type: "assistant", message: { content: [{ type: "text", text: "Final finding for " + prompt }] } };
        yield { type: "result", subtype: prompt === "failed" ? "error" : "success" };
      }` }));
  } }],
});
const { Session } = await import(pathToFileURL(file).href);
const session = new Session({ dir, work: path.join(dir, "work"), settings: {}, onChange() {},
  envNote: () => "", threads: () => [], db: { specs: () => [], prompt: () => "", saved: () => "" } });
try {
  const title = () => "Sample analysis";
  await session.ask("empty", title);
  assert.equal(session.state.agent.error, null);
  session.state.items.push({ kind: "step", id: "s1" });
  session.state.steps.s1 = { id: "s1", status: "done", n: 1, title: "Count", code: "1 + 1", lang: "python",
    made: [], plots: [], stdout: "2", kept: true };
  for (const prompt of ["failed", "cancel", "no request"]) {
    await session.ask(prompt, title);
    assert.equal(session.state.paper.status, "idle", prompt);
    assert.equal(!!session.state.agent.error, prompt === "failed");
  }
  await session.ask("success", title);
  const paper = session.state.paper;
  assert.equal(paper.status, "done", paper.detail || session.state.agent.error);
  assert.match(readFileSync(paper.tex, "utf8"), /Final finding for success/);
  assert.equal(readdirSync(path.join(dir, "paper")).length, 1);
  console.log("ok   only a successful request builds a paper with the final response");
} finally { session.dispose(); }
