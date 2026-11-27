# Hazri Khata (हाज़िरी खाता)

A voice-first attendance and wage ledger for small employers in India. The owner speaks one sentence
("Raju half day tha, Sunita ko 500 advance diya"), hears it read back, confirms by voice, and each worker
can listen to their month's pay explained in Hindi, from the same ledger.

> Built for the Wispr Flow "India Runs on Voice" hackathon, Livelihoods & small business theme.

## Run it

```bash
docker compose up --build
```

Open <http://localhost:3000>. No `.env` file or API keys are needed: speech uses the browser's built-in
speech recognition and synthesis, and understanding uses a built-in Hinglish parser. Optional providers
(Sarvam speech, Claude fallback) switch on when their keys are set. See `.env.example`.

## Develop

```bash
pnpm install
pnpm dev          # server on :3000, web on :5173 (proxies /api)
pnpm check        # lint + typecheck + tests
pnpm smoke        # docker build + no-keys boot check
```

## Layout

| Path              | What                                                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `packages/domain` | Pure TypeScript: number/date/name parsing, Hinglish interpreter, voice dialog state machines, ledger and payroll |
| `apps/server`     | Fastify API + SQLite, serves the built web app                                                                   |
| `apps/web`        | React app: voice I/O, screens                                                                                    |
| `docs/PLAN.md`    | Scope, research, architecture, phases                                                                            |
