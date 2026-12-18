import { spawn } from "node:child_process";
import { TMP } from "./config.mjs";

// big temporary files stay next to the app; the Claude key stays in this process (ffmpeg, Python, Chrome and the Claude Code test path never need it)
export const ENV = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ANTHROPIC_(API_KEY|AUTH_TOKEN)$/.test(k))), TMP, TEMP: TMP, TMPDIR: TMP, PYTHONIOENCODING: "utf-8" };

/** Runs a program and returns what it printed. `input` is text for it, or a function that feeds it. `onLine` sees each line of its messages. */
export function run(cmd, args, { input, onLine, cwd, env = ENV } = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, args, { cwd, env, windowsHide: true, stdio: [input ? "pipe" : "ignore", "pipe", "pipe"] });
    const out = []; let err = "";
    p.stdout.on("data", (d) => { out.push(d); if (onLine) String(d).split("\n").forEach(onLine); });
    p.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    p.on("error", fail);
    p.on("close", (code) => code === 0 ? ok(Buffer.concat(out).toString("utf8")) : fail(new Error(`${cmd} failed (${code}): ${err.trim() || Buffer.concat(out).toString("utf8").slice(-1500)}`)));
    if (input) {
      p.stdin.on("error", () => {});       // the program stopped early; its exit code tells why
      if (typeof input === "function") Promise.resolve(input(p.stdin, p)).then(() => p.stdin.end(), (e) => { p.kill(); fail(e); });
      else p.stdin.end(input);
    }
  });
}
