import type { Fact } from "./types";
export const MAX_FACTS = 80, MAX_FACT = 240;
export const tidy = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, MAX_FACT);

export const CHECKS = `Before analysis, work out what one row represents, units, missing codes and duplicates, from what Lathe says about the file when it says it. Before reporting a finding, test a plausible alternative explanation. Distinguish association from causation.
Use remember only for lasting project definitions or conventions the user explicitly supplies. Never save guesses, personal information, secrets or results.`;
export const notes = (facts: Fact[]) => facts.map((f) => "- " + tidy(f.text)).join("\n");
