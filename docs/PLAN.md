# Hazri Khata — Round 2 Build Plan

Status: BUILT (Phases 0–5 shipped; this is the plan as written on 28 Nov 2026) · Deadline 30 Nov 2026, 11:59 PM IST (one submission only)

---

## 0. What we must hand in (from the Round 2 rules)

| # | Deliverable | Hard requirements | Our answer |
|---|---|---|---|
| 1 | Public GitHub repo | `docker-compose.yml`; app on a published port (we use `3000:3000`) showing the real app, not a default page; **starts and shows the main screen with no keys and no `.env`**; `.env.example` with placeholders; ≥ ~300 lines of our own code written during the hackathon | Single-service compose; every key-dependent feature degrades to "key not set"; the **core voice flow works with zero keys** (see §3) |
| 2 | YouTube demo | Public/unlisted, ≤ 3 min, product working | Scripted 2:45 demo (§11) |
| 3 | Pitch deck PDF | Text is read, not images. Must cover: problem & solution, users & market size, third-party dependencies + cost/availability risks, launch plan. ≤ 30 pages, ≤ 10 MB | Outline in §12 |
| 4 | Live link (optional bonus) | Public URL, same prototype as repo, reachable until 2 Dec | HTTPS host (mic needs a secure context) |

Evaluation hints carried over from Round 1: the voice flow matters most, then how failure is handled, then how buildable/solid it is.

---

## 1. Product scope

### 1.1 One core flow, end to end (the thing the judges must see working)

> An owner **sets up their workers by speaking**, **logs a day by speaking one sentence**, **hears it read back and confirms by voice**, and the worker **hears their month's pay explained in Hindi** from the same ledger.

### 1.2 MoSCoW

**Must (demo-critical)**
1. Voice setup: add workers with pay type + rate + opening advance, by voice or by typing (same draft).
2. Daily voice entry: attendance (present / absent / half day / extra day), advance, wage paid — several workers in one sentence.
3. Read-back + confirm/edit/remove by voice ("haan", "nahi 400 tha", "Sunita wala hatao") or tap.
4. Clarification questions for ambiguity (two Rajus, unknown name, advance vs salary, unclear amount).
5. Append-only ledger with correction history (supersede, never overwrite).
6. Deterministic month pay calculation with a visible step-by-step breakdown.
7. Voice question: "Raju ka is mahine kitna bana?" → spoken + on-screen answer.
8. Worker statement page (share link) with ▶ "Apni tankhwah suniye".
9. Works with **no keys**: browser speech (Web Speech API) + rule-based Hinglish parser + browser TTS. Text input fallback everywhere.
10. `docker compose up` → app on :3000 with seeded demo business.

**Should**
- Optional server STT/TTS via Sarvam (better Indian-language accuracy; possible Maithili) when `SARVAM_API_KEY` is set.
- Optional LLM fallback interpreter (Claude) when `ANTHROPIC_API_KEY` is set and the rule parser is unsure.
- "Baaki sab aaye" (everyone else present) shortcut.
- Rate change with effective date ("Raju ki tankhwah agle mahine se 650").
- Code-on-Wages 50 % deduction cap warning with carry-forward.
- Hindi / English UI toggle.

**Could**
- Worker leaves → final settlement.
- PWA install / offline shell.
- Weekly pay cycle.

**Won't (say "roadmap" in deck)**
- Login/multi-tenant auth, payments/UPI, WhatsApp delivery, multiple businesses per device, dispute workflow, custom ASR training, Magahi/Maithili ASR in the prototype.

### 1.3 Users & personas
- **Owner (primary, speaks):** Rakesh, runs an ironing stall + car-wash round in a Delhi society, 2 brothers + 1 helper; Hindi/Hinglish with Bihari accent; types slowly; phone is a mid-range Android with Chrome.
- **Worker (listens):** 20-year-old helper from the same village; reads little; wants to know "mera kitna bana, kitna kata".
- **Judge (runs it):** opens `localhost:3000` on a laptop in Chrome; may have no mic permission / no keys; must still see it work (text fallback + seeded data).

---

## 2. Domain research (what shapes the rules)

### 2.1 How informal wages actually work (design inputs)
- Pay types: **daily (dihadi/roz)**, **monthly (tankhwah/mahina)**, sometimes hourly. Daily-wage workers are often settled weekly; monthly staff around the start of the month.
- Money given mid-period is called **advance / udhaar / peshgi / kharcha** (small daily cash for food). All of these are deductions from the next payout → one entry type `advance` with a `label`.
- Attendance vocabulary: aaya/aayi (present), nahi aaya / chhutti (absent), aadha din / half day, "Sunday ko bhi aaya" (extra day), "der se aaya" (late — out of scope).
- Names: nicknames and duplicates are normal ("bada Raju", "Raju Bihar wala"). Matching must be phonetic and script-agnostic.

### 2.2 Law that the calculator should respect (verified sources)
- The **four Labour Codes, including the Code on Wages 2019, came into force on 21 Nov 2025**; several rules are still being notified. ([EY](https://www.ey.com/en_in/technical/alerts-hub/2025/11/new-labour-codes-implemented-across-the-country-effective-21-november-2025), [LiveLaw](https://www.livelaw.in/amp/top-stories/centre-brings-four-labour-codes-into-operation-with-effect-from-november-21-310772))
- **Total deductions in a wage period cannot exceed 50 % of wages**; advances are an authorised deduction; excess carries forward. ([Taxmann](https://www.taxmann.com/post/blog/deductions-from-wages-code-on-wages-50-percent-limit), [Nyaaya](https://nyaaya.org/legal-explainer/what-can-employers-deduct-from-employees-wages/))
  → Calculator default: cap advance recovery at 50 % of gross, carry the rest forward, and show why. Owner can turn the cap off (it's informal reality), but the default nudges toward compliance.
- Delhi unskilled minimum wage (latest notified, Apr 2025): ~₹18,456/month (~₹710/day on 26 days). ([WageIndicator](https://wageindicator.org/en-in/ai/work-in-india/minimum-wage/16749-delhi/)) → **Should:** soft warning if a daily rate entered is below this ("Delhi minimum wage ₹710/din hai"). Not enforced; flagged as informational, with the date of the figure.
- NOT relying on: exact wage-payment deadlines under the new Code (not verified) — no deadline features.

### 2.3 Market numbers for the deck (verified)
- 12.81 crore workers, 7.92 crore establishments in India's unincorporated non-farm sector, calendar 2025 (MoSPI ASUSE 2025). ([PIB](https://pib.gov.in/PressReleasePage.aspx?PRID=2258362))

### 2.4 Voice tech landscape (what we can depend on)
| Capability | Option | Key? | Cost | Notes / risk |
|---|---|---|---|---|
| STT (default) | **Web Speech API** `SpeechRecognition` (`hi-IN`) | No | Free | Chrome/Edge/Safari; Firefox unsupported → text fallback. Chrome sends audio to Google servers. Returns **Devanagari** for Hindi — parser must handle both scripts. Needs secure context (localhost or HTTPS). ([MDN](https://developer.mozilla.org/docs/Web/API/Web_Speech_API), [caniuse](https://caniuse.com/speech-recognition)) |
| STT (upgrade) | **Sarvam saaras:v3** REST | Yes | ₹30/hour audio, per-second billing; ₹1,000 free credits | 22 Indian languages + English. ([Sarvam pricing](https://docs.sarvam.ai/api-reference-docs/getting-started/pricing)) — verify Maithili code before claiming it. |
| TTS (default) | `speechSynthesis` with a `hi-IN` voice | No | Free | Voice availability varies by OS; always show text too. |
| TTS (upgrade) | **Sarvam Bulbul v3** | Yes | ₹30 / 10K chars | Natural Hindi voices. |
| Understanding (default) | **Our rule-based Hinglish parser** | No | Free | Deterministic, testable, offline. The core IP. |
| Understanding (fallback) | **Claude** via `@anthropic-ai/sdk`, structured output | Yes | Model-dependent (see §9.3) | Only called when the rule parser is unsure; output validated by the same zod schema; never does maths. |
| Low-resource dialects | AI4Bharat IndicConformer (Maithili), ARTPARK SraVaani | — | Self-host | Roadmap only. ([AIKosh Maithili ASR](https://aikosh.indiaai.gov.in/home/models/details/ai4bharat_indicconformer_automatic_speech_recognition_asr_model_for_maithili.html), [SraVaani](https://huggingface.co/ARTPARK-IISc/SraVaani)) |

**Key architectural consequence:** the product must be fully usable with *only* free browser speech + our own parser. Paid providers are swappable upgrades behind interfaces. This is both the "starts without keys" rule and our answer to the deck's "what if a provider gets costly or disappears".

---

## 3. Architecture

### 3.1 Shape

```
Browser (React)                         Server (Fastify, Node 22)                SQLite
┌──────────────────────────────┐        ┌──────────────────────────────┐        ┌────────┐
│ Voice I/O adapters            │        │ REST API /api/*               │        │ ledger │
│  STT: WebSpeech | Server(Sarvam)──────▶│  /stt  (Sarvam proxy, optional)│        │ workers│
│  TTS: speechSynthesis | Server ───────▶│  /tts  (Sarvam proxy, optional)│        │ ...    │
│                               │        │                               │        └────────┘
│ Dialog engine (from @hk/domain)│       │ Interpret service             │            ▲
│  setup slot-filling            │──────▶│  rule parser (@hk/domain)     │            │
│  entry → confirm → clarify     │       │  → LLM fallback (optional)    │   Drizzle  │
│                               │        │ Ledger service ───────────────────────────┘
│ Screens                       │◀──────│ Payroll service (@hk/domain)  │
└──────────────────────────────┘        │ Serves built web as static    │
                                         └──────────────────────────────┘
```

- **One container, one port (3000).** Fastify serves the API and the built SPA. Simplest thing that satisfies "docker compose up shows the app".
- **Pure domain package shared by both sides.** Parsing, dialog state machine, payroll, ledger projection are plain TypeScript functions with no I/O → exhaustively unit-tested, runnable in browser (instant feedback) and server (authoritative).
- **Ports & adapters** for every external dependency (STT, TTS, LLM, clock, id generator, storage). Each has a "not configured" implementation that reports `key not set`.

### 3.2 Tech choices (and why)
| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript (strict) everywhere | One language, shared domain types |
| Monorepo | pnpm workspaces | Shared `@hk/domain`; fast installs (pnpm present locally) |
| Server | Fastify 5 + `@fastify/static` + zod type provider | Fast, schema-first, `inject()` for tests without ports |
| DB | SQLite via `better-sqlite3` + Drizzle ORM + drizzle-kit migrations | Zero-ops, file in a Docker volume; Drizzle = typed SQL |
| Web | React 19 + Vite + TypeScript, React Router, TanStack Query | Standard, fast HMR; Query handles cache/refetch |
| Styling | Tailwind CSS v4 | Speed; mobile-first utilities |
| Validation | zod | Same schemas for API, LLM structured output, forms |
| Tests | Vitest (all packages), Testing Library + jsdom (web), fast-check (property tests), Fastify `inject` (API) | One runner; no browser automation (user checks UI on localhost) |
| Lint/format | Biome | One fast tool |
| CI | GitHub Actions: typecheck, lint, test, docker build + smoke | Proves "a friend can start it" |
| Container | Multi-stage Dockerfile on `node:22-bookworm-slim` | `better-sqlite3` prebuilds exist; small image |

### 3.3 Folder structure

```
hazri-khata/
├─ docker-compose.yml          # one service "app", ports 3000:3000, volume hk-data, env_file optional
├─ Dockerfile                  # multi-stage: deps → build → runtime
├─ .env.example                # every variable, placeholder values, comments
├─ .dockerignore  .gitignore  biome.json  tsconfig.base.json
├─ package.json  pnpm-workspace.yaml
├─ README.md                   # what, why, run (docker + dev), keys, architecture, demo script
├─ docs/
│  ├─ PLAN.md                  # this file
│  ├─ ARCHITECTURE.md          # diagrams + decisions (ADR-style, short)
│  ├─ round1-log.txt
│  └─ deck/                    # deck source (md → pdf)
├─ scripts/
│  ├─ smoke.sh                 # compose up w/o .env → curl / and /api/health → compose down
│  └─ corpus-report.ts         # parser accuracy over the utterance corpus
├─ packages/
│  └─ domain/                  # @hk/domain — pure, no I/O
│     ├─ src/
│     │  ├─ money.ts            # paise integer math, formatting ₹
│     │  ├─ numbers/
│     │  │  ├─ parse.ts         # "dedh hazaar"→1500, "साढ़े पाँच सौ"→550, digits, "5k"
│     │  │  └─ toWords.ts       # 10600 → "दस हज़ार छह सौ" for TTS
│     │  ├─ text/
│     │  │  ├─ normalize.ts     # lowercase, punctuation, Devanagari digits
│     │  │  ├─ transliterate.ts # Devanagari → Latin (lightweight) for matching
│     │  │  └─ phonetic.ts      # phonetic key for Indian names (raju/rajoo/राजू)
│     │  ├─ lexicon/            # hi + hinglish keyword tables (attendance, advance, paid, yes/no, edit)
│     │  ├─ dates/resolve.ts    # aaj/kal/parson/"Sunday ko" → ISO date, never future
│     │  ├─ workers/match.ts    # name+nickname matching → {match|ambiguous|none}
│     │  ├─ interpret/
│     │  │  ├─ segment.ts       # split clauses (",", aur/और, phir, फिर), carry date/worker context
│     │  │  ├─ clause.ts        # clause → draft entry with per-field confidence
│     │  │  ├─ parse.ts         # utterance → Interpretation {entries[], questions[], unparsed[], score}
│     │  │  ├─ setup.ts         # "Raju 600 roz, Sunita 12 hazaar mahina" → worker drafts
│     │  │  ├─ commands.ts      # haan / nahi X tha / Y wala hatao / ruko / dobara
│     │  │  └─ query.ts         # "Raju ka kitna bana?" intent
│     │  ├─ dialog/
│     │  │  ├─ entryMachine.ts  # idle→listening→confirming→clarifying→saved (pure reducer)
│     │  │  ├─ setupMachine.ts  # language→owner→workers→gaps→dues→rules→review→done
│     │  │  └─ prompts.ts       # every spoken/shown line, hi + en
│     │  ├─ ledger/
│     │  │  ├─ types.ts         # Entry, EntryType, Supersede
│     │  │  └─ project.ts       # effective entries (latest non-superseded, one attendance/day)
│     │  ├─ payroll/
│     │  │  ├─ rates.ts         # rate history w/ effective dates
│     │  │  ├─ compute.ts       # month statement: lines[], gross, deductions, cap, carry, net
│     │  │  └─ explain.ts       # statement → Hindi script for TTS + on-screen steps
│     │  ├─ schemas.ts          # zod: Worker, Entry, Interpretation (shared w/ API + LLM)
│     │  └─ index.ts
│     └─ test/                  # *.test.ts + fixtures/utterances.jsonl (golden corpus)
├─ apps/
│  ├─ server/                  # @hk/server
│  │  ├─ src/
│  │  │  ├─ app.ts             # buildApp(deps) — DI for tests
│  │  │  ├─ main.ts            # reads env, builds deps, listens :3000
│  │  │  ├─ config.ts          # zod-parsed env; every key optional
│  │  │  ├─ db/ (schema.ts, client.ts, migrate.ts, seed.ts)
│  │  │  ├─ repos/ (workers.ts, entries.ts, business.ts)
│  │  │  ├─ services/ (interpret.ts, ledger.ts, payroll.ts, statement.ts)
│  │  │  ├─ adapters/
│  │  │  │  ├─ llm/ (anthropic.ts, none.ts, port.ts)
│  │  │  │  ├─ stt/ (sarvam.ts, none.ts, port.ts)
│  │  │  │  └─ tts/ (sarvam.ts, none.ts, port.ts)
│  │  │  └─ routes/ (health, business, workers, entries, interpret, statement, stt, tts, capabilities)
│  │  └─ test/
│  └─ web/                     # @hk/web
│     ├─ src/
│     │  ├─ main.tsx  App.tsx  routes.tsx
│     │  ├─ api/               # typed client + TanStack Query hooks
│     │  ├─ voice/
│     │  │  ├─ stt/ (port.ts, webSpeech.ts, server.ts, typed.ts)
│     │  │  ├─ tts/ (port.ts, speechSynthesis.ts, server.ts, silent.ts)
│     │  │  └─ useVoiceTurn.ts # listen→interpret→speak loop, retries, alternates
│     │  ├─ features/
│     │  │  ├─ setup/  home/  confirm/  workers/  ledger/  statement/  ask/
│     │  ├─ ui/                # MicButton, EntryCard, Chip, Sheet, Toast, TranscriptBar
│     │  ├─ i18n/ (hi.ts, en.ts)
│     │  └─ styles.css
│     └─ test/
└─ .github/workflows/ci.yml
```

### 3.4 Data model (SQLite)

```
business      id, owner_name, shop_name, language, pay_day, half_day_factor(0.5),
              month_divisor('30'|'days_in_month'), deduction_cap_pct(50|null),
              setup_complete, created_at
worker        id, business_id, name_dev, name_lat, nicknames(json), phonetic_keys(json),
              language, phone?, share_token, weekly_off(0-6|null), weekly_off_paid,
              active, joined_on, left_on?, created_at
rate          id, worker_id, pay_type('daily'|'monthly'|'hourly'), amount_paise,
              effective_from, created_at                -- history, never edited
entry         id, business_id, worker_id, type, date, amount_paise?, fraction?(1|0.5),
              label?, source('voice'|'text'|'tap'|'seed'), transcript?, utterance_id,
              supersedes_id?, voided(bool), created_at  -- append-only
utterance     id, business_id, transcript, alternates(json), stt_provider, interpreter
              ('rules'|'llm'), confidence, outcome('saved'|'edited'|'discarded'), created_at
```

Entry types: `present`, `absent`, `half_day`, `extra_day`, `advance`, `wage_paid`, `opening_balance`, `void`.
Rules: money in integer paise; an entry is never UPDATEd — corrections insert a new row with `supersedes_id`; projection = latest non-superseded, non-voided; at most one effective attendance per worker per date (a new one auto-supersedes, after confirmation "pehle present tha, half day kar dein?").

### 3.5 API (all JSON, zod-validated)

```
GET  /api/health                 → {ok, version}
GET  /api/capabilities           → {stt:{server:bool}, tts:{server:bool}, llm:bool} ("key not set" UI)
GET  /api/business               POST /api/business (setup)   PATCH /api/business/rules
GET  /api/workers                POST /api/workers  PATCH /api/workers/:id  POST /api/workers/:id/rates
POST /api/interpret              {transcript, alternates[], context:{mode:'entry'|'setup'|'answer', pending?}}
                                 → Interpretation {entries[], workers[], questions[], command?, score, interpreter}
POST /api/entries/batch          {utteranceId, entries[]} → saved entries (idempotent by utteranceId)
POST /api/entries/:id/correct    {patch} → new superseding entry
GET  /api/workers/:id/ledger?month=YYYY-MM   → {entries(with history), statement}
GET  /api/s/:shareToken?month=   → public read-only statement + TTS script
POST /api/stt   (audio blob)     → 501 {error:"key not set"} without SARVAM_API_KEY
POST /api/tts   {text,lang}      → 501 {error:"key not set"} without key
POST /api/dev/reset-demo         (only when DEMO_MODE=true) reseed
```

---

## 4. The interpretation pipeline (core IP)

```
transcript (+ up to 3 STT alternates)
  → normalize (case, punctuation, Devanagari digits, "Rs/₹/rupaye")
  → segment into clauses (",", "aur/और", "phir/फिर", "." ; keep "Raju aur Mohan" together when followed by one verb)
  → per clause:
       worker mentions   = match against name_dev, name_lat, nicknames via phonetic keys (both scripts)
       type              = lexicon hit (half day > absent > present precedence; advance vs paid)
       amount            = number parser (digits, Hindi number words, dedh/dhai/saadhe/sawa/paune, sau/hazaar/lakh, "5k")
       date              = clause date || utterance date || today  (aaj, kal=yesterday in past tense, parson, weekday ko)
       confidence        = per field (exact/phonetic/guessed)
  → specials: "baaki sab aaye" / "sab aaye" / "sab ki chhutti"
  → validate: amount required for money types; no future dates; worker must resolve
  → questions for gaps: ambiguous worker, unknown worker, money-type unclear, amount low-confidence
  → score = covered tokens / meaningful tokens × field confidences
  → if score < 0.75 and LLM configured → LLM(schema) → same validate step → keep the better parse
  → if still nothing → "Samajh nahi aaya, dobara boliye" (+ example sentence)
```

Alternates: run the parser on each STT alternate and keep the highest-scoring interpretation (cheap noise robustness).

Voice commands during confirmation: `haan/ha/हाँ/theek hai/sahi hai/ok` (save) · `nahi/galat` + new value (edit last/named card) · `<name> wala hatao/cancel` (drop) · `ruko/band karo` (stop) · `dobara` (repeat read-back).

LLM fallback contract: system prompt = role + lexicon summary + worker list + today's date; output = zod `Interpretation` via structured outputs; the model never computes totals; any field it returns is re-validated and shown in amber as "AI se samjha" so the owner checks it.

---

## 5. Voice dialogs (scripts)

### 5.1 Setup (first launch; voice or typing editing the same draft)
1. Language buttons हिंदी / English (tap or say).
2. "नमस्ते! अपना नाम और दुकान का नाम बताइए।" → owner + shop.
3. "आपके साथ कौन-कौन काम करता है, और कितना पैसा मिलता है?" → one card per worker (multi-worker sentence OK).
4. Gap questions one at a time, only for missing required fields (pay type, rate).
5. "किसी का पुराना एडवांस बाकी है?" → opening_balance entries ("nahi" skips).
6. Defaults read once: Sunday chhutti, half day = aadha paisa, salary on the 1st, 50 % katauti limit → "ठीक है?"
7. Read back each card → "haan" → "हो गया! अब बोलिए, आज कौन आया?" → Home.

### 5.2 Daily entry
Hold mic → live transcript → cards (worker · type · date · amount, amber on low confidence) + spoken read-back → haan / edit / drop → chips update + toast "3 entries saved".

### 5.3 Ask
"Raju ka is mahine kitna bana?" → statement summary spoken + breakdown sheet.

### 5.4 Worker statement (public link)
Big ▶ → slow Hindi script: days worked, half days, extra days, gross, advances deducted (and carried forward if capped), net — numbers spoken as words. Entry list with struck-through corrections.

---

## 6. Failure handling matrix (what the product does)

| Situation | Detection | Response |
|---|---|---|
| Mic permission denied / API unsupported (Firefox) | `onerror: not-allowed` / feature detect | Text box becomes primary; banner "Mic band hai — likh kar bhi chalega" |
| Silence / noise / very short transcript | empty or < 2 tokens, `no-speech` error | "आवाज़ साफ़ नहीं आई, फिर से बोलिए" ; after 2 fails open text box with example |
| Low STT confidence | `confidence < 0.6` or alternates disagree | Try alternates; mark fields amber; ask only about that field |
| Amount ambiguous ("paanch sau" vs "paanch hazaar") | number confidence/alternate conflict | "सुनीता को 500 दिया या 5,000?" |
| Two workers match | match returns ambiguous | "बड़ा राजू या छोटा राजू?" (uses nicknames) |
| Unknown name | no match | "सोनू लिस्ट में नहीं है। नया वर्कर जोड़ना है?" → mini setup |
| Advance vs wage unclear ("500 diya") | money type unresolved | "एडवांस था या तनख्वाह?" |
| Future date | resolver | rejected: "आगे की तारीख नहीं लिख सकते" |
| Duplicate within 10 min | same worker/type/amount/date | "ये पहले ही लिखा है। दोबारा जोड़ना है?" |
| Attendance already marked for that date | projection | "पहले प्रेजेंट था, हाफ डे कर दें?" → supersede |
| Mixed Hindi/English, Devanagari or Roman | normal path | Accepted; never ask to switch language |
| Correction after save | command / edit button | New superseding entry; old shown struck through |
| Deductions > 50 % of gross | payroll | Cap, carry forward, explain line in statement |
| Rate below Delhi minimum wage | setup validator | Soft warning with source date |
| LLM/STT/TTS key missing | capabilities | Feature hidden or "key not set"; core flow unaffected |
| LLM error / invalid JSON / timeout (4 s) | SDK error / zod fail | Fall back to rule result or "समझ नहीं आया"; transcript stays editable |
| Server unreachable | fetch error | Keep draft locally, retry button; never lose a confirmed sentence |
| TTS voice missing | `getVoices()` has no hi-IN | Show text prominently; use server TTS if configured |

Invariant: **nothing is written to the ledger without an explicit "haan" or a tap.**

---

## 7. Testing strategy

No browser automation (per working preference: UI is checked by hand on localhost). Everything else is automated and runs in CI.

| Layer | Tool | What |
|---|---|---|
| Domain unit | Vitest | numbers, dates, normalize/transliterate/phonetic, match, segment, clause, commands, setup parse, dialog reducers, payroll, projection |
| Domain golden corpus | Vitest + `fixtures/utterances.jsonl` (≥150 lines, Roman + Devanagari, noise variants) | expected entries per utterance; **gate: ≥ 90 % exact-match, 100 % on the 20 demo sentences** |
| Domain properties | fast-check | net = gross − applied deductions; deductions ≤ cap; projection idempotent & order-independent; superseding never changes other workers; number parse(toWords(n)) = n |
| Server | Vitest + `app.inject()` + in-memory SQLite | every route happy + error path; idempotent batch save; no-keys capabilities; LLM/STT/TTS adapters with fakes |
| Web | Vitest + Testing Library + jsdom | MicButton states, confirm sheet commands, fake SpeechRecognition driving `useVoiceTurn`, text fallback, "key not set" rendering |
| Container | `scripts/smoke.sh` | build, `docker compose up -d` **without .env**, wait for `/api/health`, assert `/` HTML contains app marker, `down -v` |
| Manual | Checklist in README | Chrome desktop + Android Chrome: setup, 5 demo sentences, ask, statement playback |

Every phase below lists its tests; a phase is "done" only when its tests pass and its exit check is run.

---

## 8. Phases & timeline

Today is 28 Nov. Budget ≈ 2.5 working days. Video + deck + deploy get protected time on 30 Nov.

### Phase 0 — Foundation (28 Nov, ~2 h)
- Install Docker Compose plugin (currently missing: `docker compose` is unknown on this Mac).
- Create repo (public), pnpm workspace, tsconfig, Biome, Vitest, CI workflow.
- Skeleton server (`/api/health`) serving a placeholder web page; Dockerfile; compose; `.env.example`; `smoke.sh`.
- **Tests:** health route test; smoke script passes locally and in CI.
- **Exit:** fresh clone → `docker compose up` → page on :3000 with no `.env`.

### Phase 1 — Domain primitives (28 Nov, ~3 h)
- money, numbers/parse + toWords, text/normalize + transliterate + phonetic, dates/resolve, workers/match, lexicon.
- **Tests:** table tests per function (incl. Devanagari), fast-check for number round-trip.
- **Exit:** `pnpm -F @hk/domain test` green, ≥ 95 % line coverage on these files.

### Phase 2 — Ledger & payroll (28–29 Nov, ~2.5 h)
- ledger/project, payroll/rates + compute (daily, monthly, half day, extra day, weekly off paid/unpaid, opening balance, advances, wage paid, 50 % cap + carry), explain (Hindi script).
- **Tests:** worked examples (incl. 20×600 + 2×300 − 2000 = ₹10,600), cap cases, rate change mid-month, properties.
- **Exit:** statement for seeded workers matches hand-computed spreadsheet.

### Phase 3 — Interpreter & dialogs (29 Nov, ~4 h)
- segment, clause, parse, setup, commands, query; entry + setup state machines; prompts hi/en; utterance corpus.
- **Tests:** corpus gate; reducer tests for every failure-matrix row that lives in the domain.
- **Exit:** `scripts/corpus-report.ts` ≥ 90 %, demo sentences 100 %.

### Phase 4 — Server (29 Nov, ~3 h)
- Drizzle schema + migrations + seed (Rakesh Press Wala, 3 workers, ~3 weeks of entries), repos, services, routes, capabilities, optional adapters (Anthropic, Sarvam STT/TTS) behind ports.
- **Tests:** inject tests per route; adapters with fakes; boot with empty env.
- **Exit:** API tests green; `curl` walkthrough of setup → interpret → batch save → ledger works.

### Phase 5 — Web app (29–30 Nov, ~5 h)
- Voice adapters + `useVoiceTurn`; screens: Setup, Home, Confirm sheet, Workers, Worker ledger, Statement (public), Ask; i18n; capability banners; mobile-first layout.
- **Tests:** component + hook tests with fake speech APIs.
- **Exit:** user runs manual checklist on localhost (Chrome desktop + phone via LAN/HTTPS tunnel).

### Phase 6 — Hardening & packaging (30 Nov, ~2 h)
- Failure-matrix walkthrough, empty states, loading states, a11y (large targets, aria-live for transcript), README, ARCHITECTURE.md, final smoke from a fresh clone in a temp dir.
- **Exit:** CI green on `main`; fresh-clone smoke passes.

### Phase 7 — Ship (30 Nov, ~4 h, hard stop 10 PM)
- Deploy live link (HTTPS) with demo mode + persistent volume; verify mic on phone.
- Record ≤ 3-min demo; upload unlisted; check length/visibility.
- Deck → PDF (text-first); check ≤ 10 MB.
- Submit (once) by 11 PM, leaving an hour for the automatic verification bounce-back.

**Cut line if behind (in order):** Sarvam adapters → LLM fallback → rate changes → Ask screen (keep voice query on Home) → English UI. Never cut: setup by voice, daily entry, confirm/correct, statement playback, no-keys boot.

---

## 9. Configuration & dependencies

### 9.1 `.env.example`
```
PORT=3000
DATABASE_PATH=/data/hazri.db
DEMO_MODE=true                 # seed demo business on first boot; enables /api/dev/reset-demo
ANTHROPIC_API_KEY=             # optional: LLM fallback interpreter
LLM_MODEL=claude-haiku-5-5     # optional override
SARVAM_API_KEY=                # optional: server STT (saaras:v3) + TTS (bulbul:v3)
```

### 9.2 docker-compose.yml (intent)
- service `app`: build `.`, `ports: ["3000:3000"]`, `volumes: [hk-data:/data]`, `env_file: [{path: .env, required: false}]`, healthcheck on `/api/health`.

### 9.3 LLM choice
Default **`claude-haiku-5-5`** (chosen 28 Nov), `effort: low`, structured outputs, 4 s timeout, only on low-confidence utterances. Rough cost per fallback call ≈ 600 input + 300 output tokens ≈ $0.0002 on Haiku 5.5 ($0.10/$0.50 per MTok), vs ≈ $0.008 on Opus 5.5. Switching models is one env var.

---

## 10. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Web Speech `hi-IN` mis-hears Hinglish / names | High | Alternates, phonetic matching, confirmation step, text fallback, optional Sarvam |
| Hindi STT returns Devanagari, parser built for Roman | High (known) | Both-script lexicon + transliteration from day 1; corpus has both |
| Judges' browser has no mic / Firefox | Medium | Text input path fully equivalent; seeded data shows ledger immediately |
| `better-sqlite3` native build fails in Docker | Low | Pin Node 22 slim (prebuilds); CI docker build catches it early (Phase 0) |
| Mic blocked on live link | Medium | HTTPS host only; test on phone before recording |
| Time (solo, 2.5 days) | High | Cut line above; domain-first so the hardest logic is done early and tested |
| Docker Compose missing locally | Certain | Install in Phase 0 |
| No hi-IN TTS voice on judge's machine | Medium | Text always shown; Sarvam TTS optional |

---

## 11. Demo video script (≤ 3:00)

0:00 Problem in one line + the ironing-stall story (photo-free; voice-over).
0:15 `docker compose up` → app opens (shows no-keys boot).
0:25 Setup by voice: owner + "Raju 600 roz, Sunita 12 hazaar mahina" + old advance → defaults → done.
1:05 Daily sentence with 3 workers → read-back → "nahi, 400 tha" correction → "haan".
1:35 Failure moments: unknown name "Sonu", two Rajus, noise retry → text fallback.
2:05 "Raju ka kitna bana?" → spoken breakdown (₹10,600 example).
2:25 Worker link → ▶ statement in Hindi; correction history visible.
2:45 Close: works without paid APIs; providers are optional upgrades.

---

## 12. Deck outline (text-first PDF)

1. Title + one-line pitch
2. Problem (paper/memory wages, payday disputes, illiterate workers) + the real story
3. Solution: voice ledger shared by owner & worker; 4 screenshots with captions in text
4. Why voice first
5. Users & market: 12.81 crore workers / 7.92 crore establishments (ASUSE 2025, cited); first-year goal + assumptions
6. How it works (pipeline in words)
7. Failure handling (the matrix, condensed)
8. Dependencies & risks: Web Speech (free, Google-hosted, browser-dependent), Sarvam (₹30/hr STT, ₹30/10K chars TTS), Claude (per-token, optional), SQLite; what happens if each gets costly/disappears → rule parser + text input keep core working; provider ports to swap; on-device ASR roadmap (IndicConformer)
9. Unit economics per owner/month (keyless = ₹0; with Sarvam ≈ ₹30 for ~1 h of speech)
10. Launch plan: one Delhi society/market → 20-owner pilot (metrics from Round 1) → owner referrals, worker-side word of mouth, kirana/wholesaler partnerships, labour NGOs; Maithili/Magahi next
11. Roadmap & Round 3 plan
12. Team (solo) + links

---

## 13. Decisions (answered 28 Nov)

1. **GitHub account:** personal account. Log `gh` into it before creating the repo. Commits carry no AI co-author trailers.
2. **Live link:** yes, on **Render** (Docker deploy, HTTPS, persistent disk). Set up in Phase 7.
3. **Demo keys:** undecided. Build every adapter; the demo can show the no-keys path only.
4. **LLM default model:** **Claude Haiku 5.5** (`LLM_MODEL=claude-haiku-5-5`); the deck uses its cost numbers.
