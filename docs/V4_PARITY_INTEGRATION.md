# SSI Training — V4 React integration (strict-parity iteration)

Base: `e0c4799ced00d1b23b54381be85e543a3c5b7a15` of SSI-Learning.
The approved two V4 HTML prototypes are the visual reference; this implementation is real React/TypeScript, not a demo HTML engine.

## Scope and safe integration

- Preserve existing API client, backend, Supabase migrations/database, authorization, route keys and native/PWA runtime.
- Preserve workflow callbacks, dialogs, API payloads, visibility rules for grades/KPI, existing fullscreen counter and server timing.
- New UI: shared Segoe UI V4 styling, real React layouts, responsive overview, course directory, learner KPI/journal/activity views, attendance week view and controls, calendar views, result and admin attendance/settings tabs, approval cards, exam consent and instructions.
- Demo-only values are NOT hardcoded in the production app. Chart goals, cohort metrics and data fields absent from server reports are not invented. Operational charts, role-dependent fields and genuine additional actions are retained. The original V4 welcome banner has low contrast, so the text color is deliberately corrected. Dashboard views with substantially different workflows (admin People, Program, Reports and details/forms) have shared V4 styling but are not pixel-identical reconstructions.
- Browser fullscreen requires an available Fullscreen API and user activation; fallback on refusal remains existing behavior. Do not guarantee automatic fullscreen on every device or browser.
- No database integration test was executed; local browser testing used isolated synthetic API responses, not live DB or credentials.

## Installation

Use Node per repository system requirements. Install dependencies using the existing lock file, configure the same environment variables as the original app. No new environment variables are required. Run:

```sh
npm ci
npm run typecheck
npm test
npm run build
```

For local visual QA (fixture API only), start `npm run preview -- --host 127.0.0.1 --port 4180 --strictPort` then in a separate terminal run `node tests/v4-local-ui.mjs`. Chrome installed is required. Set `V4_QA_REFUSE_FULLSCREEN=1` for refusal simulation. This test is intentionally loopback-only. For real integration follow the original repository setup for the server/Supabase with a staging database, run the original integration and E2E tests and check role scopes before merging. Existing Vercel deploy workflow and environment are not altered.

Do not replace main with demo HTML. If applying the patch to a different revision, use `git apply --check` first and resolve conflicts in the affected React files. Review the visual comparison before promoting a staging build. This is a substantial V4 parity iteration, not a claim of exact pixel equality for all screens.
