import { query } from "@anthropic-ai/claude-agent-sdk";
import { findClaude } from "./claude.js";
import { isCodex, codexId } from "../src/providers.js";
import { codexModels } from "./codex.js";

async function claudeEfforts() {
  const bin = findClaude();
  if (!bin) return {};
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 10000);
  const quiet = (async function* () { await new Promise<void>((done) => abort.signal.addEventListener("abort", () => done())); })();
  try {
    const q = query({ prompt: quiet as AsyncIterable<never>, options: { tools: [], settingSources: [], strictMcpConfig: true, persistSession: false, abortController: abort, pathToClaudeCodeExecutable: bin } });
    const models = await q.supportedModels();
    return Object.fromEntries(models.map((m) => [m.resolvedModel ?? m.value, m.supportedEffortLevels ?? []]));
  } finally { clearTimeout(timer); abort.abort(); }
}

// One catalog lookup per provider per launch. No prompt or project data goes with it.
let claude: Promise<Record<string, string[]>> | undefined;
let codex: ReturnType<typeof codexModels> | undefined;
export const catalog = () => codex ??= codexModels().catch(() => []);
export async function effortLevels(model: string) {
  try {
    if (isCodex(model)) return (await catalog()).find((m) => model === "codex" ? m.isDefault : m.id === codexId(model))?.levels ?? null;
    return (await (claude ??= claudeEfforts()))[model] ?? null;
  } catch { return null; }
}
