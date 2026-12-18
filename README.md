# Mootion

People add a video, say what they want in plain words, and Claude adds motion graphics, captions, sound effects, music and transitions.

    npm start                 # http://localhost:4321

| Folder | What it is |
|---|---|
| `app/` | The Flutter app (Android, iPhone, web). Web build: `cd app && flutter build web --no-web-resources-cdn`, then the server serves it |
| `server/` | Takes uploads, talks to Claude, renders. `prompt.mjs` is how Claude edits (taste, rules); `plan.mjs` is what it may answer |
| `engine/` | The graphics (`kit.js`, `kit.css`), the five card styles (`styles.css`; after a change run `node tools/style-pictures.mjs` and look), the page that draws a plan (`stage.js`), sounds (`sfx.py`), speech to text (`transcribe.py`) |
| `web/` | The live preview player the Flutter app embeds |
| `data/` | Customers' videos, one folder each. Never commit or share |

**Morph.** A graphic with `morph: true` grows out of the one before it (`morph()` in `engine/stage.js`): the empty card travels and changes shape, the icon flies, the words swap. `cleanPlan` closes the gap between the two.

**Plans and credits.** Prices, credits per action and top-ups live in `plans.json` (draft, Ghana cedis). `server/account.mjs` keeps the plan and credits in `data/account.json` and logs what every Claude call really cost to `data/usage.jsonl`, so prices can be set from real costs. The first edit and each chat change take credits; failed edits give them back. Payments aren't connected: plans and top-ups can be tried for free.

How a video is made: join and clean the clips (ffmpeg) → speech to text with word times → a few stills → Claude returns an *edit plan* (data, not code) →
the same page draws it live in the app and, on Download, frame by frame into the MP4.

**Who pays for Claude.** With `ANTHROPIC_API_KEY` set (or `BRAIN=api`) it uses the API. Without it, it uses this computer's own Claude Code login: only for testing it yourself, not for customers.

**Try it on an Android phone** (USB debugging on): `adb reverse tcp:4321 tcp:4321`, then `cd app && flutter run`. For a real server: `--dart-define=SERVER=https://...`.

**Before it goes on the internet:** accounts and sign-in (today anyone who reaches the server sees every video, so it listens on this computer only), payments and a limit per person, a server with enough CPU for rendering.

Needs: Node 22+, Python with `pip install faster-whisper numpy` in `.venv`, ffmpeg, Chrome. Settings: `server/config.mjs`. Tests: `npm test`, `cd app && flutter test`.
