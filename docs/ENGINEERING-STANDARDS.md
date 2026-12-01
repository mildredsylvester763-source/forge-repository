# FORGE Engineering Standards

**Owner direction, effective 2026-12-01.** All new FORGE engineering work is developed and pushed to the Git branch `port`. Do not push new work to `main`, `forge-part02-audit`, or another branch unless the owner explicitly changes this instruction. Preserve all existing branches and history.

These standards govern implementation quality across backend, frontend, integrations, infrastructure and product workflows. They supplement—not replace—the exact feature catalogue, Plan Hooks, approved product decisions and security requirements.

## Product and architecture quality

- Build complete, usable product capabilities, not decorative controls, fake data, mock integrations, hard-coded success responses or placeholder-only routes.
- Prefer a modular, provider-neutral architecture with clear contracts, adapters and explicit capability boundaries. Keep the implementation extensible without introducing unnecessary abstraction or speculative dependencies.
- Keep domain logic in FORGE. Use external services only where they provide a genuine external capability (for example, email delivery, DNS, push delivery or compute).
- Make policy, provider selection, limits and operational behavior configurable where legitimate owner or deployment variation exists. Use typed schemas, validation, documented defaults and explicit feature switches; avoid scattering provider-specific assumptions through domain code.
- Preserve existing catalogue order, source wording, feature IDs, branch history and previously verified behavior. Reconcile the live code and ledger before modifying a feature.

## Security baseline

Every feature must receive a threat-aware review proportionate to its risk. Apply least privilege, deny-by-default authorization, tenant and resource ownership checks, strict input/output validation, bounded resource use, safe error handling, and auditability.

For sensitive flows, implement the relevant controls rather than merely documenting them: CSRF/state protections, PKCE where applicable, strict redirect/origin validation, cryptographic signature verification, replay prevention, idempotency, constant-time secret comparisons, rate limits, request size/time limits, outbound destination restrictions, TLS, retries with bounded backoff, dead-letter handling, credential redaction, and security-focused negative tests.

Secrets and provider credentials must never be committed, logged, returned to browsers, embedded in client bundles, or stored in plaintext. Use the repository's established secret-management/encryption boundary; if it is not sufficient for a proposed integration, build or document the missing secure boundary before enabling the integration. Production must fail closed when a required security configuration is absent or invalid. Development-only fallbacks must be explicit, visibly warned, and impossible to mistake for production configuration.

## External integration placeholders and owner setup

Do not block independent engineering because an owner-only provider registration or credential is unavailable. Implement the complete safe app-side capability first, including provider adapter contracts, persistence, lifecycle, authorization, callback/webhook routes, signature validation, event normalization, idempotency, retries, audit records, health/status reporting, tests and operator-facing setup documentation as applicable.

Use clearly named, typed configuration placeholders for values the owner must supply, such as:

- `<PROVIDER>_CLIENT_ID`
- `<PROVIDER>_CLIENT_SECRET`
- `<PROVIDER>_ACCOUNT_ID` or tenant/project/workspace external IDs
- `<PROVIDER>_WEBHOOK_SIGNING_SECRET`
- `APP_BASE_URL` / validated public callback origin
- provider-specific region, audience, scope, endpoint or key identifiers

These are examples of placeholder names, not actual credentials or approved environment-variable contracts. Choose final names to match the repository's existing configuration conventions and document each exact value, its purpose, where to obtain it, where it is stored, and the provider-console registration step that consumes it. Keep owner-only values unset and integrations disabled until valid configuration and required approval exist. Never invent IDs, secrets, URLs, account identities, pricing, tax rules, thresholds, retention rules or legal/business policy.

Clearly distinguish:
1. app-side implementation completed;
2. owner configuration still required;
3. provider-side registration completed;
4. live end-to-end connection verified.

Do not report a live integration merely because its callback endpoint or adapter exists.

## Verification and delivery

- Add focused unit, integration, authorization, tenant-isolation, failure-path and security-negative tests appropriate to each feature.
- Run typecheck, tests, build and relevant CI checks. State exactly what ran and what did not.
- Verify the target branch head before writing and use non-force, race-safe updates. Commit only to `port`.
- Update `docs/PROGRESS.md`, the relevant feature ledger and security documentation with evidence, exact remaining work and the next feature. Never mark a feature complete based on scaffolding alone.
- Report commit SHA, changed files, test/CI evidence and owner-only inputs. If an external dependency blocks one item, isolate it and continue safe independent work.

## Quality bar

“Premium” means dependable behavior, thoughtful failure handling, accessibility and usability where UI is involved, maintainability, observability, operational readiness, security by design and honest product states—not complexity for its own sake. Prefer robust, understandable systems over rushed feature counts.
