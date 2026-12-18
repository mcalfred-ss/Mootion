import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, mkdirSync } from "node:fs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
if (existsSync(join(ROOT, ".env"))) process.loadEnvFile(join(ROOT, ".env")); // secrets such as ANTHROPIC_API_KEY (never committed); real environment variables win
export const NAME = "Mootion";                     // the product name, shown everywhere
export const PORT = Number(process.env.PORT || 4321);
export const HOST = process.env.HOST || "127.0.0.1";   // this computer only; there are no accounts yet, so don't open it to the internet
export const DATA = process.env.MOOTION_DATA || join(ROOT, "data"); // one folder per customer video (tests use their own)
export const TMP = join(ROOT, ".tmp");
export const FPS = 30;
export const MAX_SECONDS = Number(process.env.MAX_SECONDS || 180);
export const MAX_UPLOAD = 2 * 1024 ** 3;
export const MODEL = process.env.MODEL || "claude-opus-5-5";
export const PYTHON = process.env.PYTHON || [join(ROOT, ".venv/Scripts/python.exe"), join(ROOT, ".venv/bin/python")].find(existsSync) || "python";
export const CHROME = process.env.CHROME || ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
// Who answers as Claude: "api" (an API key; needed for real customers) or "claude-code" (this computer's own login; only for testing it yourself)
export const BRAIN = process.env.BRAIN || (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE ? "api" : "claude-code");
mkdirSync(DATA, { recursive: true }); mkdirSync(TMP, { recursive: true });
