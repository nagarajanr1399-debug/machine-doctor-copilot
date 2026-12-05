# Contributing to Machine Doctor

Thanks for helping! A few rules keep the safety and language guarantees intact.

## Setup

```bash
npm install
cp .env.example .env   # add your own GEMINI_API_KEY, never commit it
npm run dev
```

## Before you open a pull request

```bash
npm run lint
npm test
npm run build
```

Then start the server and confirm `GET /api/selftest` returns `"ok": true`.

## Protected areas — change only with review

| Area | Files | Why |
|---|---|---|
| Safety gate | `server/guard.ts`, `server/prompts.ts`, `tests/guard.test.ts` | LOTO, read-back and loop-breaker guarantees |
| Languages | `server/intents.ts`, `src/i18n/*`, `src/components/LanguagePicker.tsx` | 10 language modes + Auto must not regress |

Any change here must keep every existing test passing and add tests for new behaviour.

## Conventions

- TypeScript everywhere; no `any` in new code where avoidable.
- Commit messages: `feat:`, `fix:`, `docs:`, `test:`, `chore:`.
- Secrets only through environment variables. Never put keys in code, tests, fixtures or docs.
- New UI text must be added for all 10 languages in `src/i18n/strings.ts`.
