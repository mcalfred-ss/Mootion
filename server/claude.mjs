// Asks Claude for an edit plan. One request in, one plan out.
import Anthropic from "@anthropic-ai/sdk";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BRAIN, MODEL, TMP } from "./config.mjs";
import { SYSTEM } from "./prompt.mjs";
import { CHANGE_SCHEMA, PLAN_SCHEMA } from "./plan.mjs";
import { CustomerError } from "./media.mjs";
import { ENV, run } from "./run.mjs";

const image = (file) => ({ type: "image", source: { type: "base64", media_type: file.endsWith(".png") ? "image/png" : "image/jpeg", data: readFileSync(file).toString("base64") } });

/** footage: text about the video (the same for every request on it); ask: what to do now.
    change: answer with only what changes (CHANGE_SCHEMA), thinking less. Returns { plan, usage }. */
export async function askForPlan({ dir, stills, photos = [], footage, ask, change = false }) {
  const how = change ? { schema: CHANGE_SCHEMA, effort: "low" } : { schema: PLAN_SCHEMA, effort: "medium" };
  const content = [...[...stills.map((s) => s.file), ...photos].map((f) => image(join(dir, f))), { type: "text", text: footage, cache_control: { type: "ephemeral" } }, { type: "text", text: ask }];
  return BRAIN === "api" ? viaApi(content, how) : viaClaudeCode(content, how);
}

let client;
async function viaApi(content, { schema, effort }) {
  client ??= new Anthropic();
  let msg;
  try {
    msg = await client.beta.messages.stream({
      model: MODEL, max_tokens: 64000,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",       // if a safety check declines by mistake, another Claude model answers
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      output_config: { effort, format: { type: "json_schema", schema } },
      messages: [{ role: "user", content }],
    }).finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("The Claude API key is missing or wrong.");
    if (e instanceof Anthropic.RateLimitError) throw new CustomerError("Lots of people are editing right now. Please try again in a minute.");
    if (e instanceof Anthropic.APIConnectionError) throw new CustomerError("I lost the internet connection. Please try again.");
    throw e;
  }
  if (msg.stop_reason === "refusal") throw new CustomerError("I can't help with this video or request. Please try a different one.");
  if (msg.stop_reason === "max_tokens") throw new Error("Claude's plan was cut off (max_tokens).");
  return { plan: JSON.parse(msg.content.filter((b) => b.type === "text").map((b) => b.text).join("")), usage: msg.usage };
}

/** Testing without an API key: uses the Claude Code login on this computer, with no tools, so it can only answer. */
async function viaClaudeCode(content, { schema, effort }) {
  const prompt = join(TMP, "system-prompt.txt"); writeFileSync(prompt, SYSTEM);
  const env = Object.fromEntries(Object.entries(ENV).filter(([k]) => !/^CLAUDE(CODE|_CODE)/.test(k)));
  const plain = content.map(({ cache_control, ...b }) => b);
  const out = await run("claude", ["-p", "--model", MODEL, "--effort", effort, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
    "--system-prompt-file", prompt, "--json-schema", JSON.stringify(schema), "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"],
    { cwd: TMP, env, input: JSON.stringify({ type: "user", message: { role: "user", content: plain } }) + "\n" });
  const result = out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l)).findLast((m) => m.type === "result");
  if (!result?.structured_output) throw new Error("Claude Code gave no plan: " + JSON.stringify(result || out.slice(-800)).slice(0, 800));
  return { plan: result.structured_output, usage: { ...result.usage, cost_usd: result.total_cost_usd } };
}
