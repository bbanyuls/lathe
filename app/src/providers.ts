export type CodexModel = { id: string; name: string; levels: string[]; isDefault: boolean };
export const isCodex = (id?: string) => id === "codex" || !!id?.startsWith("codex:");
export const codexId = (id: string) => id.startsWith("codex:") ? id.slice(6) : undefined;
