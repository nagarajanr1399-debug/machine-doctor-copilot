# Security Policy

## Secrets

- `GEMINI_API_KEY` and `MAINTAINX_API_KEY` are **server-only** secrets.
- Store them in AI Studio Secrets, Cloud Run environment variables / Secret Manager, or an untracked `.env`.
- They are never sent to the browser, logged, or written to the repository.
- If a key is ever exposed (chat, screenshot, commit), **rotate it immediately** in the provider console.

## Safety-critical behaviour

Machine Doctor gives maintenance guidance for industrial machines. Repair steps are blocked by the server until Lock-Out / Tag-Out is confirmed. If you find a way to get repair instructions or a CMMS write without LOTO and read-back confirmation, treat it as a security issue.

## Reporting a vulnerability

Please do not open a public issue. Contact the maintainers privately through GitHub (repository owner profile) with steps to reproduce. We aim to respond within 72 hours.
