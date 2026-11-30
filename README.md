# Hazri Khata (हाज़िरी खाता)

**A voice ledger for attendance and wages, shared by small employers in India and their workers.**

The owner holds one button and says a sentence like *"Raju half day tha, Sunita ko 500 advance diya"*.
The app reads it back, the owner says *"haan"* (yes), and it is saved. Each worker gets a link where they can
**listen** to how their month's pay was worked out, in Hindi, from the same ledger the owner sees.

> Built for the Wispr Flow **"India Runs on Voice"** hackathon, Small business track.

---

## Run it (no keys needed)

```bash
docker compose up --build
```

Open **<http://localhost:3000>** in **Chrome or Edge** and allow the microphone.

Works with any Docker: Docker Desktop (Mac/Windows), Docker Engine (Linux), OrbStack or Colima.

**Or use the start script.** It uses Docker if it is running; otherwise it builds and runs the app with
**Node.js 22+**, so Docker is not needed at all. It opens the browser when the app is ready.

```bash
./start.sh        # macOS / Linux
start.cmd         # Windows
```

- No `.env` file and no API keys are needed. The browser's built-in speech recognition and voice handle
  speech, and a built-in Hinglish parser understands what was said.
- A demo business is loaded on first start: *Rakesh Press Wala*, with 3 workers and about 3 weeks of entries.
  To try setup from scratch, open **Settings ⚙︎ → नया सेटअप शुरू करो** (start a new setup).
- No mic, or using Firefox? Every voice step also has a text box. Type the same sentences.

### Things to say

| Where      | Say (Hindi, Hinglish or English, in Devanagari or Roman script)                      |
| ---------- | ------------------------------------------------------------------------------------ |
| Setup      | "मेरा नाम राकेश है" → "राकेश प्रेस वाला" → "राजू 600 रोज़, सुनीता 12 हज़ार महीना" → "बस" |
| Home       | "Raju half day tha, Sunita ko 500 advance diya, Mohan Sunday ko bhi aaya"            |
| Read-back  | "haan" · "nahi, 400 tha" · "Sunita wala hatao" (remove Sunita's)                     |
| Who?       | "Sonu aaya" → asks whether to add Sonu as a new worker                               |
| Ask        | "Raju ka is mahine kitna bana?" → spoken and on-screen breakdown                      |
| Worker     | Workers → Raju → share link → ▶ "अपनी तनख्वाह सुनिए" (listen to your pay)            |

---

## What it does

1. **Setup by voice.** Owner name, then shop, then workers with daily or monthly pay, then any old
   advances, then the default rules. It asks only for what is missing, and every answer fills a card you can edit.
2. **Daily entries in one sentence.** Several workers per sentence; present, absent, half day, extra day,
   advance and wage paid; "kal" (yesterday), "parson" (day before), "Sunday ko"; Indian number words like
   *dedh hazaar* (1,500), *saadhe paanch sau* (550) and *sawa sau* (125).
3. **Read-back and confirmation.** Nothing is saved without a spoken "haan" or a tap. Corrections are spoken too.
4. **Questions when unsure.** Two workers with similar names, an unknown name, whether money was an advance or
   wages, or an amount that could be heard two ways ("500 या 5,000?").
5. **Append-only ledger.** A correction adds a new entry that replaces the old one, and the old one stays visible,
   struck through.
6. **Pay worked out by fixed rules, not AI.** Daily and monthly pay, half days, extra days, rate changes with
   effective dates, and the Code on Wages **50% deduction cap**, with any excess carried forward. Every step is
   shown and spoken.
7. **Worker statement.** A public link per worker with a big ▶ button that explains the month slowly in Hindi.

### Optional upgrades (keys in `.env`)

| Key                 | Turns on                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------- |
| `SARVAM_API_KEY`    | Server speech-to-text (Sarvam `saaras:v4`, including Maithili) and natural Hindi voice (`bulbul:v3`) |
| `ANTHROPIC_API_KEY` | A Claude (`claude-haiku-5-5`) fallback, used only when the built-in parser's score is below 0.75; its output is checked against the same schema |

To use them: `cp .env.example .env`, fill in the keys, then `docker compose up --build`. Without a key, that
provider shows "key not set" in Settings and the core flow is unaffected.

---

## How it is built

```
Browser (React)                         Server (Fastify + SQLite)             @hk/domain (pure TS)
┌─────────────────────────┐   /api    ┌──────────────────────────┐        ┌───────────────────────────┐
│ Mic → Web Speech / Sarvam│ ───────▶ │ interpret: rules → (LLM) │ ─uses─▶ │ normalize, numbers, dates │
│ Confirm sheet, replies   │ ◀─────── │ ledger, statements, setup│        │ name matching, interpreter│
│ handled on device ───────┼──uses───▶│ SQLite (append-only)     │        │ dialogs, payroll, explain │
└─────────────────────────┘           └──────────────────────────┘        └───────────────────────────┘
```

- **`packages/domain`**: all the product logic, with no I/O:
  - Hinglish/Devanagari text normalisation and transliteration;
  - Indian number words and relative dates;
  - phonetic name matching;
  - the interpreter;
  - the setup and confirmation dialogs;
  - the ledger projection and payroll, with Hindi and English explanations.

  The browser and server run the same code.
- **`apps/server`**: Fastify 5, better-sqlite3 + Drizzle, zod-validated routes, and optional Claude/Sarvam
  adapters behind interfaces. It serves the built web app.
- **`apps/web`**: React 19, Vite, Tailwind v4, TanStack Query, and a voice layer that can swap speech engines.

### Tests

```bash
pnpm install
pnpm check        # lint (Biome) + typecheck + 231 tests
pnpm smoke        # docker build, start without .env, check the app is served
```

- **Domain:** unit tests, property tests (fast-check), and a corpus of **134 real-style utterances** in Roman and
  Devanagari script, all passing.
- **Server:** API tests against in-memory SQLite, plus adapter tests with fake providers.
- **Web:** component tests driving a fake speech engine.

CI runs all of this plus the Docker smoke test.

### Develop

```bash
pnpm install
pnpm dev          # server on :3000, web on :5173 (proxies /api)
```

| Path              | What                                                         |
| ----------------- | ------------------------------------------------------------ |
| `packages/domain` | Parsing, interpreter, dialogs, ledger, payroll (pure TS)      |
| `apps/server`     | API, SQLite store, demo seed, optional providers             |
| `apps/web`        | Screens and the voice layer                                  |
| `docs/PLAN.md`    | Scope, domain research, architecture, failure handling, phases |
| `docs/deck.pdf`   | Pitch deck                                                   |

---

## Limits (honest list)

- Speech recognition uses the browser's engine, which in Chrome sends audio to Google. It is weakest on heavy
  regional accents. The read-back step catches mistakes before they are saved.
- Magahi and Maithili are not in the prototype. Sarvam's STT supports Maithili; this is next on the roadmap.
- One business per install, and no login. Built as a prototype for a single owner's phone.
