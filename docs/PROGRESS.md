# Progress, decisions and things to polish

This file is the project's memory. Update it with every change. Nothing the owner has decided should live only in a chat.

## Working rules (from the owner)

1. Current owner instruction (2026-11-05): continue CO implementation in ordered batches without pausing for confirmation. Compare main and mistral before each feature; implement and verify safe independent work; record owner-dependent items in docs/CO_APPROVAL_NEEDED.md and continue other work. This current instruction supersedes any earlier instruction to wait for confirmation.

1. Research each feature and record its complete requirements and implementation plan before coding. For an explicitly approved feature batch, continue through implementation and verification without asking after every small step. Pause only when scope expands, a material product decision is unresolved, or a security/architecture choice requires the owner's decision.
2. Every correction and decision is recorded, even if it makes the notes long.
3. Current owner instruction (2026-11-21): when two documents conflict, the newer dated document wins. If a relevant source is undated or materially ambiguous and that ambiguity blocks implementation, record the uncertainty and ask only for the decision needed.
4. Backend logic belongs to us. Rent only the pipes that cannot reasonably be built: DNS and attack protection, delivery of phone push messages, email delivery, GPUs.
5. Flag features that are risky, wrong or unrealistic as we reach them. Claude may suggest extra features, always shown as suggestions for approval.
6. Algorithm engines (pricing and others) are planned extensively before any code is written.
7. When the owner asks a question and says to wait, answer first and continue only when told.
8. At the very end, name every outside item the owner has to bring (client IDs, keys, accounts), one by one, saying where each one goes. Anything that can be wired into the code is wired by Claude.

## Done

| ID | Feature | Notes |
| --- | --- | --- |
| CO-001 | Email and password sign-in with breached-password checks | Register, sign in, sign out, session check. 129 tests. |
| AI-057..061 | Web search: source ranking, page fetch with clean extraction, citation tracking, freshness, domain allow and deny lists | Five pure engines with oracle-swept specs, stores for memory, SQLite and PostgreSQL, service, routes, functional tests. |
| AI-062..072 | Workspace retrieval and search integrity: library docs, workspace retrieval, hybrid search, reranking, research mode, fact and claim separation, quoting limits, reference search, cache and rate, injection defense, offline packs | Eleven pure engines with oracle-swept specs, stores for memory, SQLite and PostgreSQL, service, routes, functional tests. |
| AI-003..032 | AI training: admission gates, PII and secret scrubbing, dataset snapshots and lineage, training plans, run lifecycle, checkpoints, budgets, reproducibility fingerprints, eval suites, FORGE grading, human panels, ship gates, safety batteries, grounding, contamination, blind votes, consent-gated experiments, agent scorecards, eval trends, failure mining | Seven pure engines with oracle-swept specs, stores for memory, SQLite and PostgreSQL, service, routes, functional tests. |
| AI-033..056 | Model lifecycle: registry with lineage and honest model cards, staged promotion with hard gates, serving (autoscaling, quantization, on-device bundles, cheap-first routing), operations (response cache, streaming with resume, metrics, shadow deployment, instant rollback), gateway (provider-neutral routing, three-strike failover, BYOK, per-request policy, accounting), gateway-ops (redacting logs, zero retention, capability registry, tool calling and output schemas), access (pinning, dedicated instances, on-prem packages) | Six pure engines with oracle-swept specs, stores for memory, SQLite and PostgreSQL, service, routes, functional tests. |
| AI-079..083 | Task runtime: step validation, approval gates, task control, history journal and replay, parallel conflicts | Five pure engines with oracle-swept specs, stores for memory, SQLite and PostgreSQL, service, routes, functional tests. |
| AI-073..078 | Orchestrator: intent classification, task planner and plan editing, plan preview, agent handoffs, tool permissions, execution sandbox | Six pure engines with oracle-swept specs, stores for memory, SQLite and PostgreSQL, service, routes, functional tests. |
| TQ-036..040 | Test quality: mutation testing, contract testing, snapshot goldens, visual regression, browser matrix | Five pure engines with oracle-swept specs, golden stores for memory, SQLite and PostgreSQL, service, routes, functional tests. |
| TQ-031..035 | Test generation: unit boundary suites, integration graph suites, e2e session replay, property-based suites, fuzz campaigns | Five pure engines with oracle-swept specs, suite stores for memory, SQLite and PostgreSQL, service, routes, functional tests. |
| TQ-001..018 | Live testing session core: sessions, platforms, narration, personas, recording, bug reports, conversion, safe mode, collaboration | Nine pure engines with oracle-swept specs, stores for memory, SQLite and PostgreSQL, service, routes, functional tests. |
| TQ-019..030 | Live testing extras: human versus AI session comparison, device and network catalogs, low-end profiles, interruption simulation, permission plans, cross-device handoff, gesture physics, creative tool operation, av checks, test data seeding and cleanup | Nine new pure engines with oracle-swept specs, stores for memory, SQLite and PostgreSQL, service, routes, functional tests. TQ-024 and TQ-030 document the collaboration and safe mode engines shipped with the session core. |
| AI-001, AI-002, AI-007, AI-008 | Training data: append-only lake with legal floor, rights and lineage; granular default-deny consent registry with ledger; synthetic data manifests with mandatory provenance; human labeling with Borda tally | Four pure engines with oracle-swept specs, stores for memory, SQLite and PostgreSQL, service, routes, functional tests. Completed in batch 1 with both test layers. |

## Partly built (so CO-001 could work)

CO-064 (append-only/hash-chain native PostgreSQL proof outstanding), CO-065 (durable subscriber-delivery contract unresolved), CO-076 (independent external anchor not deployed), CO-091 (health and readiness), CO-093 (rate limiting), CO-096 (verified backups, SQLite only), CO-030 (server-side session check). CO-063 is implemented within the repository-documented envelope scope; official catalogue acceptance remains unverified.

## Approved next steps

1. PostgreSQL adapters for accounts, sessions and the event store are built and pushed. Focused CO verification run 42195566818 passed the isolated CO type-check and 144 tests at commit 9039d5fe672089f9b13f6a4eebc57afc4fa47c3f. That run does not establish native PostgreSQL coverage for the full event-store suite; test/pg-helpers.ts uses a SQLite-backed stand-in when FORGE_TEST_POSTGRES_URL is absent. Native PostgreSQL event-store proof remains outstanding.
2. SQLite layer pushed with tests as the local-testing backend. **Done.**
3. Nightly backup to Cloudflare R2.
4. Chat endpoint and conversation tables (the first agent).

## Decisions made

- **Language:** TypeScript (strict) on Node 22. The PostgreSQL driver `pg` is the only outside dependency so far. (ADR 0001)
- **Production database:** PostgreSQL through Supabase, used as plain Postgres. Not Supabase's login system, because we built our own. SQLite is only for development and tests; production refuses it.
- **Backend logic belongs in the app:** no vendor login, functions, SDK or business rules in the database. The database holds only constraints and an append-only guard.
- **Supabase not connected yet.** Every feature adds numbered migrations to the repository; the first start against a real database applies them all.
- **Files:** Cloudflare R2. Model weights and datasets live there, never in the database.
- **Agents:** run on Google Cloud Run.
- **Job queue:** proposed to build on a Postgres table instead of Cloud Tasks or Pub/Sub. Not yet confirmed.
- **Front end:** proposed web app that installs on a phone (PWA). Real phone apps can follow later with no backend change.
- **Notifications:** build the engine ourselves. First in-app notifications and browser push. Add Firebase Cloud Messaging only when a phone app exists.
- **Feed:** same Postgres at first, in its own tables. Split into a separate database only when traffic proves it is needed. Uploads should have no limits or very generous ones, to be planned when the feed is built.
- **AI memory:** limited, not unlimited long-term storage. Expiry, compression into summaries, and the user can see and delete what is remembered.
- **AI learning:** it learns in an isolated sandbox and only verified material is absorbed. Sources: real users' manhua artwork (strokes and edits), uploaded pictures, uploaded manhua. Fine-tuning on GPUs, starting from an existing model. Consent, memorization checks and rollback are required. Users who agree to share data get a bonus (around 50% more usage was suggested).
- **Suggestion pop-ups:** when a user does something related to a feature they may not know about, the app asks whether they want to use it. Needs a frequency cap and a "don't ask again" choice. Close to catalog item AI-147.

## Pricing engine (to be planned extensively, not coded yet)

- A credit has a money value: about $0.02 to $0.04. Suggested starting point: $0.03.
- Each kind of output (manhwa page, painting, animation, video, coding task, ...) is its own product with a cost recipe. Effort means real compute and real provider charges.
- Price in credits = real cost of the chosen model x margin x any adjustments, converted at the credit value. Every model has its own row in a versioned price list. New models add rows; old quotes never change.
- Demand and supply: prefer a cheaper "slow lane" at quiet times over surge pricing. Any adjustment is capped and always shown before the user confirms.
- Show a quote and ask for confirmation. Reserve the credits, then settle at the real cost and refund the difference. Refund failed jobs.
- Coding tasks: estimate plus a cap, stopping at the cap.
- Free tier: small monthly credit allowance, one tiny video trial, and a global monthly ceiling on all free spending.
- Free video is a monthly pool of seconds, started very low. Outside video AI costs roughly $0.03 to $0.70 per generated second, so numbers wait for a chosen provider.
- The owner will supply the pricing algorithms. Which features are paid and in which tier is decided later. No prices are invented before then.
- Check prepaid-credit rules (refunds, expiry) before launch.

## Outside items the owner will bring (named one by one at the end)

Running list, to be confirmed at the end:

- Supabase project and its connection string (`FORGE_DATABASE_URL`).
- Cloudflare account and R2 keys (account ID, access key ID, secret, bucket).
- Google Cloud project for Cloud Run. Separate from that: a Google sign-in client ID and secret, which come from the Google Cloud console credentials page, if Google sign-in (CO-003) is built.
- GitHub sign-in app (client ID and secret) and Apple sign-in keys, if those sign-ins are built.
- An email delivery provider key (verification and password reset emails).
- Keys for outside AI providers (image, video, coding) once chosen.
- A domain name, when budget allows.
- Firebase Cloud Messaging service account, only once a phone app exists.
- Enterprise single sign-on details (CO-004), per customer, later.

Generated by us, not brought: the password pepper and audit key (`openssl rand -base64 32`), browser push keys.

## Polish later (do not forget)

- Usage and pricing algorithms: the owner will provide them. Polish when reached.
- Exact free video numbers.
- Tenant isolation (CO-017 says row-level security): decide whether app-code-only is enough or database row security is added as a second lock.
- Commit `package-lock.json` after the first `npm install` (pins the `pg` dependency).
- Confirm the first real-PostgreSQL run in GitHub's checks is green.
- Email verification, password reset and recovery (CO-008). Registration currently reveals duplicate emails.
- Encryption at rest for the database and backups (CO-018).
- Off-site backups and automated PostgreSQL backups.
- Anchor the audit chain's latest hash outside the database so deleting the newest events cannot go unnoticed.
- Spending alerts and hard limits on every cloud account.
- Content moderation for user videos, and a clear "not a real lawyer" notice on the lawyer agent.
- Compare what free users get from other assistants (ChatGPT, Mistral, Meta AI and others) when deciding FORGE's free tier. A first look is in the chat history; sources disagreed.

## Risky or unrealistic features flagged so far

- AI-013 training a model from scratch: extremely expensive. Use an existing model.
- CO-100 offline sync with conflict resolution: one of the hardest features to get right.
- TQ-020 real device farm: needs physical phones.
- Learning from users' artwork and writing: needs opt-in consent, withdrawal, and memorization tests.
- Rewards for data sharing: some privacy laws look closely at consent tied to rewards. Get legal advice.

## Catalog checklist (Part 01)

| Range | Section | Status |
| --- | --- | --- |
| CO-001 | Identity: email and password | done |
| CO-002 to CO-014 | Identity: passkeys, social, SSO, MFA, sessions, recovery, tokens | in progress (CO-002 to CO-008 individually audited; backend partials and acceptance/activation tracked) |
| CO-015 to CO-028 | Workspaces and tenancy | not started |
| CO-029 to CO-044 | Permissions and policy | generic fail-closed primitive only; individual features owner-blocked |
| CO-045 to CO-062 | Project intelligence graph | individually audited; missing/owner-blocked pending ontology and acceptance |
| CO-063 to CO-080 | Event backbone and audit ledger | individually audited: CO-063 implemented within repository-documented scope; CO-064/065/076 partial; CO-066/068–075/077–080 missing or owner-blocked pending exact catalogue wording |
| CO-081 to CO-090 | Context engine | individually audited; missing/owner-blocked pending exact criteria and context-data decisions |
| CO-091 to CO-100 | Platform reliability | individually audited: CO-091/093/096 partial; CO-092/094/095/097–099 missing/owner-blocked; CO-100 partial (engine, stores, migrations, authenticated routes and app composition wired; current integration verification and exact catalogue/plan-gate reconciliation pending) |
| AI-001 to AI-072 | FORGE AI | partly built (AI-001..006, AI-007..012, AI-013..056, AI-057..072 done) |
| AI-073 to AI-078 | FORGE AI: orchestrator | done |
| AI-079 to AI-083 | FORGE AI: task runtime | done |
| AI-084 to AI-150 | FORGE AI | not started |
| TQ-001 to TQ-120 | Testing and quality | partly built |

The full app spans up to about 30 files of features. Part 01 is only one of them.


## CO continuous implementation log (2026-11-05)

### Scope and branch safety
- Exact repository: `mildredsylvester763-source/forge-repository`.
- Destination: `mistral`. Comparison only: `main`.
- Current observed main head: `ec6716fb5ba6c42e940b748581990df9194a2a2b`.
- Current observed mistral head before this documentation update: `39fc4e2813698a1fd3dcfa5b6f94099d02bf7bed`.
- Branches are divergent: mistral is 91 commits ahead and 1 behind main, with merge base `9c65e6a2b187fefb8511bc15fda8221899a1cdb8`.
- The main-only commit is `53fd9a4d6b3b6770d8fb670a9edf65733447b225`, a documentation-only three-lane branch-rules sync. It does not contain a CO implementation to port. No merge/cherry-pick is authorized.
- No AI or TQ source files are in the CO work scope.

### Evidence-based CO status snapshot
- CO-001: implemented foundation; docs/features/CO-001.md, src/modules/identity/identity-service.ts, src/modules/identity/sessions.ts, src/modules/identity/routes.ts, and test/identity.test.ts provide concrete evidence. Its documented limitations (verification/recovery/password-change and non-cookie token flows) remain separate work.
- CO-002–014: identity subsection; docs/PROGRESS.md records passkeys, social, SSO, MFA, sessions, recovery and tokens as not started at section level. There are no individual CO feature specification files beyond CO-001 in docs/features. Individual acceptance wording is not yet verifiable.
- CO-015–028: workspace/tenancy subsection marked not started in the catalogue checklist. No dedicated CO workspace/tenant module exists in the Mistral source tree. Exact feature-level requirements and tenancy model remain to be recovered.
- CO-029–044: a generic fail-closed kernel decision boundary and policy-effect tests are now present. No dedicated role/resource/tenant policy model or feature-specific CO authorization module exists. Route-level identity authentication remains separate from resource- and tenant-level authorization.
- CO-045–062: project intelligence graph subsection marked not started. No dedicated CO graph module exists in the Mistral source tree. Exact graph entities, edge semantics, lifecycle and query requirements are unavailable in repository docs.
- CO-063–065 and CO-076: event envelope, append-only/hash-chain, transactional append helpers and chain verification exist. Identity registration, session creation (including password rehash), sign-out, and compromised-password transitions now couple their state writes to audit-event writes in SQLite/PostgreSQL units of work. This does not prove atomicity for other domains. Tail truncation cannot be detected by an internal chain alone; an independently stored head anchor remains owner/deployment dependent and is recorded in the approval register.
- CO-091: healthRoutes() is extracted to src/kernel/health.ts. /healthz remains storage-independent; /readyz reports 503 not_ready when EventStore.head() cannot respond and 200 with auditSeq on success. This proves only the event-store/database dependency, not every external dependency or operational SLO.
- CO-093: src/kernel/rate-limit.ts provides an in-memory sliding-window limiter; production multi-instance atomic/shared enforcement is not evidenced. Treat as partial, not complete.
- CO-096: src/kernel/backup.ts provides verified SQLite snapshots (checksum, SQLite integrity and event-chain checks). This does not establish automated off-site PostgreSQL backup/restore.
- CO-030: `IdentityService.authenticate()` validates active server-side sessions and guards `GET /v1/auth/me`, protected passkey operations and existing application route handlers. Mistral's `sessionCredential()` supports cookie and bearer credentials and fails closed on malformed Authorization. This is session authentication only; tenant/resource authorization and the exact original acceptance wording remain unverified.

### CO-063/064/065/076 implementation review
- Compared main and mistral: src/kernel/events.ts, src/kernel/canonical.ts, src/kernel/postgres-events.ts and src/kernel/sqlite-events.ts have identical blob SHAs on both branches at the time of review. Existing event foundation is inherited, not a Mistral-only addition.
- SQLite and PostgreSQL verification walk sequence order and validate previous-hash links and recomputed hashes. SQLite events table is protected by append-only triggers (see kernel migrations); PostgreSQL protections and role/privilege behavior still require a real PostgreSQL integration proof.
- A valid chain can still be truncated at its tail and verify as valid if the remaining prefix is intact. The project notes already identify an external head anchor as required; the mechanism and credentials must not be invented.
- The Postgres advisory transaction lock serializes chain extension, and appendIn() allows a domain transaction to append its event atomically. This does not prove every module uses that unit-of-work pattern.
- `canonicalJson()` now rejects sparse arrays and cyclic values. Previously, `Array#map()` skipped sparse array holes and could produce invalid canonical bytes such as `[1,,3]`, which could be hashed but would not be valid JSON for the persisted payload. The serializer now visits each array index and tracks the active recursion path, rejecting holes and cycles before a hash or database write is produced. Shared non-cyclic object references remain supported.
- The event envelope now validates its runtime structure as well: actor kind must be one of the declared ActorKind values; actor and subject fields must have their declared string/object shapes; payload must be a record; correlation/causation metadata must have their declared string/null types; and occurredAtMs must be finite and within JavaScript's supported Date range. Canonical payload objects must be plain JSON objects, so Date/Map/Set/class instances cannot silently serialize as misleading empty objects.

### Verification blockers
- Latest observed Mistral CI failure remains in AI-only file src/modules/ai-training/sqlite-stores.ts (TypeScript syntax/type-check stage); AI is outside this CO task and was not changed.
- A real Postgres service/connection is not available in this execution context, so claims of real-Postgres integration success are prohibited until the repository CI or owner-provided test DB confirms it.
- Exact original Part 01 catalogue descriptions for CO-002–CO-100 are not present in this repository snapshot; only section ranges and selected notes are present. Do not fabricate feature acceptance criteria. Continue safe work grounded in the explicit project notes and record this acceptance-criteria limitation.

See docs/CO_APPROVAL_NEEDED.md for the durable decision/dependency register.


### CO-093 bounded-key rate-limiter hardening (2026-11-05)
- Compared `src/kernel/rate-limit.ts` on main and mistral before editing; both branches had the same implementation (blob `7506cb7f200cb75e6d8e90f66ee37d362e337ad3`).
- Defect found: when the key map reached `maxKeys`, the limiter evicted the least-recently-used key even if its sliding-window attempts were still live. A client could regain a fresh budget by causing key churn. A zero/invalid capacity could also cause all counters to be immediately discarded.
- Mistral change: validate positive safe-integer limit/window/capacity; validate bounded non-empty keys and finite clock values; reclaim only an expired least-recently-used key; fail closed for a new key when capacity is full and the oldest key is still live. Existing tracked keys continue to be enforced.
- Added `test/rate-limit.test.ts` covering exact limits, window expiry, capacity-churn protection, expired-key reclamation, invalid configuration and key bounds.
- Commits: limiter fix `8ed83602111353b76c9014392515f0136089f737`; tests `bcf58c36a55b23bf6f1ac9b72d6b41cccee7ee8e`.
- Status remains PARTIAL: this limiter is process-local. It does not provide atomic shared limits across multiple application replicas. A shared Postgres/Redis implementation and policy are tracked in docs/CO_APPROVAL_NEEDED.md. No claim of distributed production protection is made.
- Verification: GitHub Actions run for the code commit was still in progress at the time of this entry; local tests/typecheck were not run in this environment. Record final CI result before declaring this slice verified.


### CO-096 SQLite backup verification hardening (2026-11-05)
- Compared `src/kernel/backup.ts` on main and mistral before editing; both branches shared blob `f71e281be948fee5ec26fb9122432fa4a7d42a32`.
- Defect found: `verifyBackup()` accepted a backup when its `.sha256` sidecar was missing, because checksum comparison was conditional on sidecar existence. This contradicted the stated checksum-verification guarantee.
- Mistral change: checksum sidecar is now mandatory; unreadable checksum metadata, malformed non-64-character lowercase hex digests, and digest mismatches return explicit failed checks rather than accepting the backup.
- Added `test/backup.test.ts` covering a valid generated backup, missing sidecar, malformed digest, mismatched digest and restored valid sidecar.
- Commits: implementation `cc9f79f734be3e26005eea4148aab5c66ae9c034`; tests `175c8d6bbec4d0385e32ac515ae22af2b77d9560`.
- Status remains PARTIAL: this is SQLite local backup verification only. PostgreSQL/off-site backup, scheduled R2 transfer and restore objectives remain owner/deployment dependent as listed in docs/CO_APPROVAL_NEEDED.md.
- Verification: CI for the preceding CO commits fails before test execution because of pre-existing TypeScript parse errors in `src/modules/ai-training/sqlite-stores.ts` (outside CO). The backup test has therefore not yet run in GitHub Actions. Local execution is unavailable in this environment.


### CO-093 account-lockout capacity hardening (2026-11-05)
- Compared `src/modules/identity/throttle.ts` on main and mistral before editing; both branches had identical blob `e652001cf2e4fd68b940ff6a335d92f3b15f9af5`.
- Defect found: the per-account exponential-lockout map evicted its oldest entry whenever it exceeded `maxEntries`, even if the entry still represented a live lockout. Distinct-account key churn could erase a victim's lockout.
- Mistral change: known fingerprints are refreshed in LRU order; expired entries may be reclaimed; when capacity is full of live entries, unknown fingerprints fail closed instead of evicting an existing lockout. A defensive guard also prevents direct recordFailure() calls from evicting live state.
- Added `test/identity-throttle.test.ts` for lockout retention under key churn, stale-entry reclamation and expiry behavior.
- Commits: implementation `219cae33696748d5ca59302d4c0171921b5f70da`; tests `c6e9bf6613dbea0ddac49a828dbfcfd6c295a591`.
- Operational trade-off: at account-state capacity, previously unseen fingerprints are temporarily denied until an expired entry can be reclaimed. This is intentional fail-closed behavior; alerting/operational tuning and a shared persistent limiter remain future work.
- CI status at the last completed run: typecheck fails before tests because of existing parse errors in `src/modules/ai-training/sqlite-stores.ts`; no CO tests have been executed by that run. AI remains out of scope and untouched.


### CI verification checkpoint (2026-11-05 09:25 Africa/Lagos)
- Latest feature-test workflow run inspected: [41994200934](https://github.com/mildredsylvester763-source/forge-repository/actions/runs/41994200934), commit `c6e9bf6613dbea0ddac49a828dbfcfd6c295a591`.
- Dependency installation completed; `npm run typecheck` failed; the workflow skipped the test step. The emitted TypeScript parse errors are all in `src/modules/ai-training/sqlite-stores.ts` at lines 503–657. This file is outside CO scope and has not been modified.
- Therefore the new CO test files have not yet been executed by CI. The CO changes are pushed but not CI-verified. Re-run the full CI after the pre-existing AI parse blocker is resolved by the owner/AI workstream; do not modify AI here.


### CO-065 identity sign-out atomicity hardening (2026-11-05)
- Compared each affected file on main and mistral before editing. The unit-of-work interface, identity session service/stores, identity service and identity regression tests had matching blob SHAs on both branches.
- Defect: IdentityService.signOut() revoked a stored session and then appended identity.sign_out.completed as a separate best-effort write. An event-store failure could leave a successful revocation without its audit event; repeated sign-out could also append duplicate completion events.
- Change: SessionService.prepareRevoke() validates token shape and derives the token hash/time without mutating storage. IdentityUnitOfWork.endSession() now performs the state transition and event write together. SQLite uses one database transaction and synchronous append; PostgreSQL uses one transaction with conditional UPDATE ... WHERE revoked_at IS NULL RETURNING plus PostgresEventStore.appendIn(). The event is notified only after commit. Already-revoked or unknown sessions do not emit duplicate events.
- The in-memory unit of work mirrors the contract and restores the previous session if the event append fails; it remains a non-durable development/test adapter.
- Tests: test/identity.test.ts adds an HTTP-level SQLite failure-injection regression. test/co-065-atomic-signout.test.ts isolates the SQLite transaction test so it can run without importing unrelated AI modules. .github/workflows/co-verification.yml runs focused CO kernel/identity regression tests independently of the full repository typecheck.
- Code commits: unit-of-work contract and adapter aa2c202fa8abd853c347b19f092400164f69f2af / d91bed3c85cec5cd22d420209ac781209de7c03c; session token preparation 0d7c38a9c912a999c4a38148e8573b58d8b70495; SQLite unit of work 848eec4ed831f19784dd97231a759a26fc28a1de / ebd77867688dfe87e561a1f2d7ff83a6a4c72f36; PostgreSQL unit of work 4053a11142044e6fe9d101ac5d7a66f4cce9864e; identity service 1392eef17272ea05e71f286c733398adca23f6b7; HTTP regression 7764f1b6eef67735879828b354782e09c7889a9a; isolated regression 8a7b78d7b1d91547537a60e20868fcca956875a5; focused workflow 0cdc27a6e26e7d653b0cef7ce8fab5fe004b085f.
- Scope boundary: this closes the identified identity sign-out gap only. It does not prove every CO domain write path uses the transactional event pattern, nor does it add durable subscriber delivery/retry or external chain anchoring.
- Verification state: the focused workflow has been added and must report a completed green run before this change is called test-verified. The full CI typecheck blocker in src/modules/ai-training/sqlite-stores.ts remains outside CO scope and untouched.


### CO-091 liveness/readiness failure semantics (2026-11-05)
- Compared src/app.ts on main and mistral before editing. The file differs because Mistral contains its additional module composition; only the existing health-route slice was replaced. src/kernel/http.ts, src/kernel/errors.ts and src/kernel/logger.ts had identical blobs on both branches.
- Defect: /readyz previously let an event-store/database failure fall through as a generic 500. Liveness and readiness were inline in app.ts, so the dependency-failure behaviour had no focused test that avoided importing the full application graph.
- Change: extracted healthRoutes() into src/kernel/health.ts. /healthz remains independent of storage and returns 200 for a live process. /readyz returns 200 with the current audit sequence when EventStore.head() succeeds; on dependency failure it logs only the dependency name and returns a safe 503 not_ready response without disclosing connection details.
- Added test/co-091-readiness.test.ts for both successful readiness and storage failure while liveness remains healthy. Added the test to .github/workflows/co-verification.yml so it runs alongside the independent CO kernel tests.
- Commits: app wiring `ef70aaa86e4095caa098aef2701de1fee8505624`; health route helper `090629e817c5f979ac201ab448af47799bfaa7e6`; readiness tests `62afccff2db6d737173ad59a2f7621d9b304d9bb`; focused workflow update `5aab99f220fbeef64a11fbb95857df04165a62bc`.
- Status remains PARTIAL: this confirms event-store connectivity for readiness; it does not establish end-to-end health of every future external dependency or operational SLOs. No thresholds or unconfigured services were invented.
- Verification: tests are committed but no focused GitHub check result is visible yet. The full CI typecheck failure in the AI-only sqlite-stores.ts remains outside CO scope and untouched.


### CO-065 identity security-state audit atomicity (2026-11-05)
- Further audit found that sign-in's password-compromise path changed users.password_compromised_at and then appended identity.password.compromised_detected in a separate best-effort operation. A failure could leave the security flag set without its event. This is now part of IdentityUnitOfWork.markPasswordCompromised().
- SQLite performs the user-row update and event append within one transaction. PostgreSQL locks the user row with SELECT ... FOR UPDATE, applies the flag/version update, and appends through PostgresEventStore.appendIn() on the same transaction connection. Event dispatch is notified only after commit. If the flag is already set, the current row is returned without emitting a duplicate detection event.
- The in-memory unit of work serializes per-user security transitions and restores the exact prior record if event append fails. It also serializes concurrent sign-outs per session key; SQLite/PostgreSQL retain database-level transaction/row-lock guarantees.
- Regression coverage: test/co-065-atomic-signout.test.ts covers SQLite sign-out rollback/idempotency, SQLite password-compromise rollback/idempotency, concurrent in-memory sign-out, and exact in-memory rollback. test/co-065-postgres-uow.test.ts covers rollback/idempotency of both transitions through PostgreSQL adapters. That test uses real PostgreSQL only when FORGE_TEST_POSTGRES_URL is configured; otherwise it uses the SQLite-backed adapter harness. test/sqlite-pool.ts now supports DML RETURNING result rows so the test harness faithfully exercises the Postgres session-update path.
- Focused workflow .github/workflows/co-verification.yml now runs both CO-065 files, CO-091 readiness tests, and existing backup/rate-limit/account-throttle regression suites.
- Commits: in-memory user restore `1a6801ce0e351b668922cb7976b103e9f251ef6b`; UOW contract/docs/serialization `2a43ad1eb824d4425cec7e318c38b98d60f5b98b`, `8279894192f7b1b980336853e87458d40f489801`, `3d981f8c48ffd2a37fd8d9e389370fe944a5365f`, `99d16b44e4f4bfd617271e744dcc55b581fb9a34`; SQLite user atomicity `8166154e8e486fe57b26832259ccf3a7f4f1c8c8`, `ba699dc5603c0b84ab63f4b3f13fbeb8b129b5e2`, `e3f7bdbbda6f247921688d4314a808365a6fd644`; PostgreSQL user atomicity `8ae12271c0733f29a5a0003a0dbd309193e25b7e`, `e4104d28c1614445fbebf3e43389eb815801b7f9`, `ef77842a36fc8db1c444e20a4db78f0be890277f`; service integration `182cd7dcb9ddc0c90848a45b8adb7992428a3425`; regression tests `b73451144b08598fe53faa08e685339e88a6fc6c`, `bae82217b6e1692a8b003b7a65289651c2f0e11a`; test-adapter fix `f2cb82bb43d60aefdc85d9ec01597f58b73aa2b`; focused workflow updates/deduplication `0681a25d1f5474848412413d7a86922fe4cffd9e`, `456412cb826aa82cc883094d50af4bf07c6f7d36`, `62afa79f85faf96e14c8546119fce68be2f15c81`.
- Status remains PARTIAL until the focused workflow passes and a real PostgreSQL run is evidenced where production PostgreSQL compatibility is claimed. Identity register/sign-in/sign-out/security-flag paths now use transactional writes for the currently implemented operations; this does not prove future identity/domain mutations are covered.


### CO-065 sign-in password-rehash transaction boundary (2026-11-05)
- Final identity write-path audit found one more non-atomic mutation: IdentityService.signIn() persisted a password-hash upgrade before creating the new session and appending identity.sign_in.succeeded. A later session/event failure could therefore leave a rehash without the successful sign-in audit event.
- Change: IdentityUnitOfWork.startSession() accepts an optional user update. IdentityService now computes a replacement hash but does not persist it early. SQLite applies that hash update, new session insertion, session-cap revocations, and sign-in event append inside one transaction. PostgreSQL does the same with one connection/transaction and PostgresUserStore.updateIn(). The update preserves existing account fields, including password-compromise state.
- The in-memory UOW serializes session creation by user key and snapshots the prior user/session state so a failed event append restores both. This remains a non-crash-safe development/test adapter.
- Added failure-injection tests proving invalid event creation rolls back the hash and session together in SQLite and through PostgreSQL adapters. The PostgreSQL adapter test uses a real database only when FORGE_TEST_POSTGRES_URL is configured; its default SQLite-backed stand-in is not production PostgreSQL proof.
- Commits: UOW contract/in-memory transaction `e69dd9dc5d923ae5acd61d54fec0d254b8506f4d`, `bb48b293a2508602bbc97e651a08bdb0917dc72c`, `0d5611306c9a02c3063e63c6d2e566a658ebf38d`; SQLite transaction `29142ee109b1cfb290f1de160a8d046bce0f1425`; PostgreSQL transaction `0356fe671e1450eaa96018d7844aa572661bda4f`; service integration `bfe067e63477aa5718ba124f654463060f1b28e8`; SQLite test `facc40ac1fc4785b0535cb84878fdad825d5aa16`; PostgreSQL tests `85387de49d30cf988b84e4df4d4d46b0bf4ae3eb`, `6a71661fa662d946d291d70f7aa2c801c9bb95e9`.
- Verification: CO-focused run 42004350221 passed the isolated CO type-check and all 25 focused tests, including the SQLite/in-memory rollback/idempotency regressions. FORGE_TEST_POSTGRES_URL was unset, so the PostgreSQL adapter test used its SQLite-backed fallback; native PostgreSQL transaction/locking proof remains pending. The full repository CI remains blocked by the unrelated AI-only TypeScript parse errors in src/modules/ai-training/sqlite-stores.ts (lines 503–657).


### CO-001 concurrent sign-in session-cap enforcement (2026-11-05)
- Defect: SessionService.prepare() used to read the active-session set and calculate revoke IDs before the identity transaction. Concurrent sign-ins could both use stale snapshots and leave more active sessions than maxPerUser.
- Change: prepare() now creates the bearer token/session and returns maxPerUser only; it does not count or select old sessions. IdentityUnitOfWork.startSession() owns session-cap enforcement. In memory it serializes by user ID and snapshots sessions for rollback. SQLite computes the active set and retires the least-recently-active surplus inside BEGIN IMMEDIATE with the user update, session insert, and event append. PostgreSQL locks the user row with SELECT FOR UPDATE before reading active sessions, then retires the surplus, inserts the new session, and appends the event in the same transaction.
- Ordering for equally active sessions is deterministic: lastSeenAt, createdAt, then idHash. maxPerUser must be a positive safe integer and any optional userUpdate must refer to the session owner.
- Regression coverage: test/co-065-atomic-signout.test.ts now covers concurrent cap enforcement and rollback of previous-session revocations on audit failure for SQLite and the in-memory adapter. test/co-065-postgres-uow.test.ts covers concurrent cap enforcement and rollback through the PostgreSQL adapter. Real concurrency/row-lock behaviour is only confirmed if FORGE_TEST_POSTGRES_URL is configured; the default SQLite-backed pool is not proof of native PostgreSQL locking.
- CO-001 feature notes updated in docs/features/CO-001.md. Commits: prepare change `a426dd94c31a733b07921646494d52154ccd6261`; in-memory unit of work `dc6e9c4e8c93d2974fd606e3795e8ca982849f6c`; SQLite transaction `73b145fcce542e4f13861008098eaec8f8ab22bf`; PostgreSQL transaction `60e4e1e7232036e9e31a054bac318bd6293eb829`; service integration `0553a90d2d0203284942a2030ebcb67308d0eddb`; call-site test updates `996df858837d67994253b144e122d07da6fcb1b2`, `fb28d7bc7396009ed5db2102187ac5640e6137cb`; SQLite concurrency `19e11ec7911ef22f907dfd674d65ac55d9f6ddad`; PostgreSQL concurrency `4adc6bfc4e1ac7c72643f7f68ef7bc311d71d188`; docs `5a8bafc8bb11db178fb0fb61f313515782cb5e31`; SQLite cap rollback `06e09f32fad7ebc2b2afded7e83a7f03eeb9d084`; PostgreSQL cap rollback `cb8ff2c4eefc88dac95a505e2a2d89d2a49630f3`; in-memory cap regression `f753a62332447581b41b0d4e0dec0ea491995a09`; CO-001 feature-doc update `e4cb06f89688a653403e22a0fc78fd4e00b3e521`.
- Verification: CO-focused run 42004350221 on commit c0519ccb752c19c82b1bf25c6c1d2db1d638f131 passed npx tsc -p tsconfig.co.json --noEmit and all 25 configured tests, including SQLite/in-memory session-cap concurrency and rollback. FORGE_TEST_POSTGRES_URL was unset, so native PostgreSQL row-lock concurrency remains unverified. The full repository CI still fails on pre-existing parse errors in src/modules/ai-training/sqlite-stores.ts (lines 503–657); AI was not changed.


### CO-030 Core route authentication audit (superseded, 2026-11-05)
- A previous broader route audit included Task Runtime, Orchestrator, Workspace Retrieval, Web Search and Search Integrity. The subsequent scope review found that this evidence was not valid CO-only evidence; Task Runtime is identified as AI-079–083 and the adjacent route modules were not established as CO scope. Do not count that broad route test or those modules as CO implementation. No files in those modules were changed.

### CO-030 identity session enforcement check (2026-11-05)
- Scope correction: the adjacent Task Runtime source identifies itself as AI-079–083; the related Orchestrator, Workspace Retrieval, Web Search and Search Integrity route audit was therefore not valid evidence for CO-only progress. No implementation files in those modules were changed. The broad route test was narrowed to Identity only.
- The Identity `GET /v1/auth/me` endpoint uses `IdentityService.authenticate()`, which validates the session and associated active user. Added `test/co-030-route-auth.test.ts` to check the standard 401 response for missing and invalid session cookies. The focused TypeScript config and CI workflow include this test.
- CO-030 remains PARTIAL. This confirms the identity session check only; tenant/resource authorization semantics, policy precedence, tenant membership, and the unavailable original feature-level acceptance wording remain unresolved. CO-017 and CO-029–044 decisions stay in `docs/CO_APPROVAL_NEEDED.md`.
- Verification: CO-focused run 42004350221 on commit c0519ccb752c19c82b1bf25c6c1d2db1d638f131 passed the isolated CO type-check and all 25 tests, including the narrowed Identity-only missing/invalid-session regression. CO-030 remains partial because the original acceptance wording and tenant/resource authorization semantics are unavailable.
- Test-scope correction commit: `b7309f80f833a0f81b1b3bbd2e06501ea5fe15db`.


### CO-002–004 identity-provider audit (2026-11-05)
- Compared main and mistral before classifying these features. The identity directory has the same 16 filenames on both branches; identity/routes.ts blob 7bdf386aaca4321c047e0e703e5e97de2085e0d5, identity/index.ts blob 87b4d54d8af7e7e12da153a4f288b73ad9ea7a91, identity/migrations.ts blob 941fe324f59e40fa2ea04edfdf4144df3b2184cf and identity/postgres-migrations.ts blob 01caa90fa9bf833493fb3a6258115e67283fdbe7 are identical on main and mistral.
- CO-002 Passkeys — MISSING / OWNER-BLOCKED. The identity route table contains only register, sign-in, sign-out and current-user endpoints; there is no passkey/WebAuthn route, provider service, credential schema or migration in the identity module. Exact Part 01 acceptance wording is unavailable. Required owner input remains supported authenticators, production relying-party ID/origins and credential lifecycle/recovery expectations.
- CO-003 Social sign-in — MISSING / OWNER-BLOCKED. No OAuth provider routes/adapters, linked-provider account schema or provider-specific migrations exist in the identity module. Exact Part 01 acceptance wording is unavailable. Required owner input remains provider selection, client IDs/secrets and registered redirect URIs; no provider or credentials were guessed.
- CO-004 Enterprise SSO — MISSING / OWNER-BLOCKED. No SAML/OIDC federation routes, metadata/certificate handling or SSO provisioning schema exists in the identity module. Exact Part 01 acceptance wording is unavailable. Required owner input remains customer issuer metadata, certificates and provisioning expectations.
- CO-005–014 remain ACCEPTANCE-CRITERIA-UNVERIFIED individually: the repository has no per-feature specifications and the original Part 01 entries are not available in this context. No feature wording or implementation contract was invented. See docs/CO_APPROVAL_NEEDED.md for the durable provider dependencies.
- No code changes were made for CO-002–004 because the provider and relying-party choices are owner-dependent; unrelated CO work continues.

### CO-096 SQLite backup publication correction (2026-11-05)
- Compared src/kernel/backup.ts on main and mistral before editing: main blob f71e281be948fee5ec26fb9122432fa4a7d42a32; Mistral baseline blob 12967178c4e44773c946bd6cc04f5d9d200799ed.
- Defects: after making the checksum sidecar mandatory, createBackup() still called verifyBackup(partial) before creating the sidecar, so every new backup failed with checksum_missing. The sidecar parser also used an over-escaped whitespace expression and did not parse the standard two-space checksum line correctly.
- Fix: compute the snapshot digest, write a mode-0600 sidecar for the partial backup, verify checksum + SQLite integrity + event chain, then publish the sidecar with a no-overwrite hard link before renaming the verified database into place. Failed publication cleans temporary artifacts. verifyBackup() now parses normal whitespace separators.
- Regression coverage: test/backup.test.ts verifies generated backups and accepts a tab-separated checksum line, then rejects missing, malformed and mismatched sidecars.
- Verification: CO-focused run 42004350221 passed npx tsc -p tsconfig.co.json --noEmit and all 25 configured tests, including the backup, identity, readiness, rate-limit and account-throttle regressions. The CO-030 test in this run is the narrowed Identity-only version. Full CI run 42004349461 still failed on parse errors in out-of-scope src/modules/ai-training/sqlite-stores.ts at lines 503–657; no AI/TQ files were changed.
- Status remains PARTIAL: local SQLite backup verification and restore-drill checks are green, but PostgreSQL/off-site R2 backup, restore objectives and retention policy still require the credentials and RPO/RTO decisions in docs/CO_APPROVAL_NEEDED.md.
- Commits: backup implementation b6fd2158c83b26afe4a901f70539a679795338df; whitespace regression test 28d0cd23365a1cca6906ef0ea5d29201b83fa0d1.


### CO-065 event-dispatch delivery guarantee clarification (2026-11-05)
- The EventDispatcher comment was corrected to state its actual guarantee: best-effort, in-process subscriber delivery. There is no durable queue or retry; subscriber failure is logged and does not block the writer or other subscribers. This is a guarantee clarification, not a durable-delivery implementation.
- CO-065 remains PARTIAL for domain-wide transactional outbox coverage and durable subscriber delivery/retry/dead-letter behavior. Owner confirmation of the required delivery contract remains in docs/CO_APPROVAL_NEEDED.md. The transactional identity state-plus-event writes remain covered by the focused regressions; do not describe subscriber delivery as at-least-once.
- The current CO-focused run 42004350221 passed the isolated type-check and 25 tests. The full CI run 42004349461 remains blocked by the AI-only TypeScript parse errors in src/modules/ai-training/sqlite-stores.ts; that file was not modified.


### CO-063 canonical event payload serialization (2026-11-05)
- Compared `src/kernel/canonical.ts` on main and mistral before editing; both were identical at blob `30fe14ec4d20f7c3cd098ef10a8587d41f697538`.
- Defect: canonical serialization used `Array#map()`, which skips sparse array holes. For an array with values at indexes 0 and 2, it could emit invalid JSON (`[1,,3]`). That malformed text could be fed into the event hash while SQLite JSON parsing or PostgreSQL JSON storage could reject it. Cyclic values could also recurse until a runtime stack error.
- Fix: canonical JSON now visits every array index and rejects holes/undefined values instead of emitting malformed JSON. It tracks the active object recursion path and rejects cycles with a clear `TypeError`; shared but non-cyclic references still serialize deterministically. No object-key ordering or `undefined` object-property semantics changed.
- Added `test/co-063-canonical-payload.test.ts` for stable key ordering, shared references, valid JSON parsing, sparse-array rejection at the serializer and event-envelope boundaries, and cyclic-value rejection.
- The test is included in `tsconfig.co.json` and `.github/workflows/co-verification.yml`. GitHub Actions run `42004350221` on branch `mistral`, head `c0519ccb752c19c82b1bf25c6c1d2db1d638f131`, passed the isolated CO typecheck and all 25 tests; its log explicitly shows the CO-063 suite passing. This run also covers the narrowed Identity-only CO-030 regression.
- Scope: CO-063 canonical payload validity is hardened. CO-064/076 still need an independent head anchor to detect a valid-prefix tail truncation; the destination/retention decision is owner-dependent. The dispatcher is only best-effort in-process delivery, not a durable outbox; durable retry/dead-letter requirements remain the CO-065 owner decision.
- Commit references: canonical serializer `64ce83b4854ca87df5c135e732cf100e47846209`; regression tests `ab64965ade8c23bcdbc75f684800ec979e87312c`; TypeScript include `4007221e8d2176f731e37d621980316d0a0e1bfe`; focused workflow include `c447ff3a31affc2bff2b3b0ec0656fde48c1575c`; dispatcher guarantee wording `c0519ccb752c19c82b1bf25c6c1d2db1d638f131`.


### CO-063 runtime event-envelope validation (2026-11-05)
- Further inspection found `validateDraft()` checked only event type and version even though `ActorKind`, actor, subject, payload and cause metadata are part of the standard envelope contract. An invalid runtime actor kind or non-string identifiers could otherwise enter stores that do not enforce enum/shape constraints; invalid timestamps could fail later in `Date#toISOString()`.
- `validateDraft()` now validates the actor enum, actor/subject object shape and string fields, plain-record payload, and optional correlation/causation metadata types. `buildEnvelope()` rejects non-finite and out-of-range timestamp values before date formatting. The canonical serializer now rejects non-plain object instances instead of serializing e.g. Date as `{}`.
- Expanded `test/co-063-canonical-payload.test.ts` with invalid actor/subject/payload/cause/timestamp and Date-payload cases. The same CO-focused workflow already contains this test file; its latest green run (42004350221, 25 tests) predates these added assertions and code changes. A new run is required before this additional validation is marked verified.
- Commits: canonical plain-object enforcement `e6ed65b444d4b8950387eea99527ec8894f777fc`; envelope validation `9e9418fe93ec52e12724ae8ea38e81bc4d15c805`; expanded regression `3e239ea555df0168349791e2535644bb5a0e3156`.


### CO-076 trusted-head anchor verification primitive (2026-11-05)
- Branch comparison immediately before this change: `main` `ec6716fb5ba6c42e940b748581990df9194a2a2b`; `mistral` `22c5e1452f21a4c326020c191b6d751fc4d0d924`; Mistral is 193 commits ahead and 1 behind, with merge base `9c65e6a2b187fefb8511bc15fda8221899a1cdb8`. The single main-only commit is the documentation-only branch-rules update; no merge or port was performed.
- Compared the CO-076 event path before editing: `src/kernel/events.ts` is main blob `738ef9fb20070c097bb413472919e3f7ab1026e7` versus Mistral blob `26babc5c75c446fbcfd6adce025a6cc1c120df57`; `src/kernel/sqlite-events.ts` and `src/kernel/postgres-events.ts` are byte-identical across the branches. The Mistral branch has the CO-063 canonical-payload regression file; main does not.
- The repository's explicit note says an internal chain cannot detect removal of its newest valid suffix and requires the latest hash to be anchored outside the database. Exact original Part 01 feature wording for CO-076 is not present, so this work is limited to that verified requirement.
- Added `EventChainAnchor` and pure `verifyChainAgainstAnchor()`. It requires the local verified sequence and head hash to equal the latest trusted checkpoint, and fails closed for a missing, malformed, stale, sequence-mismatched or hash-mismatched checkpoint. Existing local chain failures are preserved. A stale checkpoint deliberately fails rather than silently claiming that the current tail is intact.
- Added `test/co-076-anchor-verification.test.ts` for matching checkpoints, valid-prefix tail truncation, stale/mismatched checkpoints, malformed/unavailable checkpoints and preservation of local chain failures. Added it to `tsconfig.co.json` and the focused CO workflow.
- Local isolated harness (event-kernel slice) result: 5 tests passed; isolated strict TypeScript check passed. The repository checkout could not be cloned into this execution environment, so these are not a substitute for the full repository workflow. The focused GitHub workflow is the authoritative verification still required for this commit.
- Status remains PARTIAL: no external anchor persistence, append/checkpoint coordination, destination, retention or recovery behavior is selected. The owner decision and any external credentials remain listed in `docs/CO_APPROVAL_NEEDED.md`.


### CO-076 first focused-CI failure and correction (2026-11-05)
- The first repository run for commit `9a9bd3a60bdcfd0af88f6292e9447f467f7ea4a0`, focused workflow [42006508243](https://github.com/mildredsylvester763-source/forge-repository/actions/runs/42006508243), failed during the isolated TypeScript step; its test step was skipped. The full CI typecheck also failed and skipped the general test step.
- Root causes in this change: the new `tsconfig.co.json` include entry was missing a trailing comma, and the test supplied a minimal logger object instead of the complete `Logger` contract.
- Correction: restore valid JSON and use the repository's `silentLogger` implementation in the new test. No AI/TQ source was changed. The five-test isolated harness and strict isolated typecheck pass after this correction; the repository focused workflow must be rerun before this slice is verified.


### CO-076 verification result (2026-11-05)
- Corrected commit `d8df572ea1f59ddf92a0382a489b105ac81881bf` passed focused workflow [42006742090](https://github.com/mildredsylvester763-source/forge-repository/actions/runs/42006742090): isolated CO TypeScript check and the independent CO kernel/identity regression step both succeeded. The new CO-076 test file contains five assertions covering the anchor contract and truncation case.
- Full repository CI [42006742138](https://github.com/mildredsylvester763-source/forge-repository/actions/runs/42006742138) failed at `npm run typecheck`; the general test step was skipped. This is the already recorded repository-wide blocker in the AI-only `src/modules/ai-training/sqlite-stores.ts`; no AI/TQ file was changed in this run. Do not count the general suite as executed.
- CO-076 remains PARTIAL despite the verified pure helper: there is still no independent anchor persistence, checkpoint update coordination, destination, retention or recovery policy.

### CO-002–CO-014 identity audit (2026-11-05)
- Compared `main` and `mistral` identity trees and source before this audit. Both branches contain the same 16 identity source files; neither adds a passkey, OAuth/social, SAML/SSO, MFA, recovery, native-token or agent-identity module. `src/modules/identity/routes.ts`, `index.ts`, `events.ts` and `src/config.ts` are identical across branches. Mistral's `identity-service.ts` and `sessions.ts` differ because of its transactional sign-in/sign-out/session-cap work, not because the missing identity features have been added.
- `src/modules/identity/routes.ts` exposes only register, sign-in, sign-out and `GET /v1/auth/me`. No session-management, MFA, recovery, token or external-identity route was found. The identity tree contains no passkey/OAuth/SAML/TOTP/recovery source file.
- Individual evidence-based classifications (exact Part 01 wording is still absent for this range):
  - CO-002: MISSING implementation evidence for passkeys; owner must confirm supported authenticators and relying-party origins.
  - CO-003: MISSING implementation evidence for social sign-in; provider choice, OAuth origins and client credentials are owner-dependent.
  - CO-004: MISSING implementation evidence for enterprise SSO; customer-specific SAML/OIDC metadata and tenancy/provisioning semantics are required.
  - CO-005: MISSING MFA implementation. `docs/features/CO-001.md` only identifies the integration point after password verification and before session preparation; factor and recovery policy remain unspecified.
  - CO-006: PARTIAL. `SessionStore.listActiveByUser()`, `revokeAllForUser()`, and transactional per-user session-cap enforcement exist in `src/modules/identity/sessions.ts` and the identity unit of work. There is no session-manager route or documented device/revocation UX contract.
  - CO-007 and CO-009: MISSING native-client token implementation evidence. CO-001 documentation says Android and desktop tokens belong to these IDs but does not state which ID maps to which client; no bearer-token audience/lifecycle contract or route exists.
  - CO-008: MISSING recovery/password-change endpoints. CO-001 documentation explicitly says there is no password-change endpoint and identifies session revocation/password-compromise clearing as the later integration point. Recovery email provider credentials are still required.
  - CO-010: MISSING implementation evidence; the repository does not identify this individual feature's name or acceptance criteria.
  - CO-011: PARTIAL. The shared event envelope permits `Actor.kind = 'agent'`, but no per-agent identity, credential or lifecycle implementation exists.
  - CO-012: MISSING anomaly-detection implementation. Identity sign-in events exist and are subscribable, but no anomaly detector/subscriber exists.
  - CO-013 and CO-014: MISSING implementation evidence; individual feature names and acceptance criteria are not present in repository documentation.
- No CO-002–CO-014 implementation was guessed. Owner-dependent provider, origin, SSO, MFA/recovery, native-token and agent-identity decisions remain isolated in `docs/CO_APPROVAL_NEEDED.md`; unrelated CO work continues.


### CO-015–CO-028 workspace and tenancy audit (2026-11-05)
- Compared the current `main` and `mistral` source trees before this audit. Neither branch contains a CO workspace/tenant, membership, invitation or ownership module, route set or migration set. Mistral's only `workspace` source tree is `src/modules/workspace-retrieval`, the AI workspace-retrieval feature range; it is explicitly excluded from CO and is not counted as workspace tenancy.
- Individual evidence-based classifications:
  - CO-015: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-016: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-017: MISSING tenant-isolation implementation evidence; owner decision on application scoping versus PostgreSQL RLS is still required.
  - CO-018: MISSING application-level encryption-at-rest implementation evidence; owner must define KMS/key source, rotation and backup-recovery boundary before custom encryption is designed.
  - CO-019: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-020: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-021: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-022: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-023: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-024: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-025: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-026: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-027: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-028: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
- No guessed membership, invitation, transfer, deletion, billing-owner or tenant-lifecycle semantics were implemented. The approval register records the missing catalogue text and the owner decisions that would change schema/security behavior. There is no safe feature-level code change to make until those contracts are supplied; independent CO work remains available elsewhere.


### CO-029–CO-044 permissions and policy audit (2026-11-05)
- Compared `main` and `mistral` before this audit. Neither source tree contains a CO authorization/permissions/roles/policy module. The only matching Mistral path outside identity is `src/modules/web-search/engine/domain-policy.ts`, which belongs to the AI web-search feature range and is excluded from CO. `src/modules/identity/routes.ts` and `src/kernel/http.ts` are byte-identical across branches.
- Individual evidence-based classifications:
  - CO-029: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-030: PARTIAL. `IdentityService.authenticate()` is used by the protected identity/passkey routes and the existing application route modules. The focused CO regression now covers missing/invalid credentials, valid cookie and bearer credentials, and malformed Authorization fallback rejection. This remains session authentication, not tenant/resource authorization.
  - CO-031: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-032: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-033: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-034: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-035: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-036: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-037: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-038: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-039: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-040: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-041: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-042: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-043: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-044: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
- The approval register still blocks security-sensitive policy implementation on exact catalogue wording and the owner's role, permission, delegation and precedence model. No roles, inheritance rules or allow precedence were invented. No safe independent CO policy code change is currently defined by the repository documents.


### CO-045–CO-062 project intelligence graph audit (2026-11-05)
- Compared the current `main` and `mistral` source trees before this audit. Neither contains a CO project-intelligence graph module, graph schema/migration, graph store or graph query route. The only graph-named Mistral source file found is `src/modules/test-generation/engine/integration-graph.ts`, which belongs to TQ test generation and is excluded from CO.
- Individual evidence-based classifications:
  - CO-045: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-046: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-047: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.
  - CO-048: MISSING implementation evidence; individual feature name/acceptance criteria unavailable.


### AI-087 + AI-088 partials batch 7 (mistral lane, 14 Nov 2026)
- Catalog rows verified from the Drive docs: AI-087 "Uncertainty report: what the AI is unsure about" (free) and AI-088 "Clarifying questions only when intent is truly ambiguous" (free).
- AI-087: src/modules/ai-training/engine/uncertainty-report-engine.ts — buildUncertaintyReport({subjectId, summary, items}) with per-item level low/medium/high; honest confidence: empty items give verdict 'confident'/overall 'none', doubt is never manufactured; overall level is the strongest item level; fingerprint ur_ + djb2. Named refusals for missing subject id, missing summary, non-list or invalid items, missing area/detail and invalid level.
- AI-088: src/modules/ai-training/engine/clarifying-questions-engine.ts — decideClarification({intent, signals, questions}); the law: a question may only be asked when it anchors to a NAMED ambiguity; a clear intent is never interrogated (clarify-no-ambiguity). Ambiguity kinds pinned: missing-input, conflicting-constraint, multiple-interpretations, unknown-scope. Validation order is structural first, then the no-ambiguity law, then anchor resolution, so clarify-no-ambiguity and clarify-anchor-unknown are both reachable and neither shadows the other. Ambiguous intent without drafted questions carries the honest issue 'no-questions-drafted'. Fingerprint cq_ + djb2.
- Wiring: two new service methods + routes POST /v1/ai-training/uncertainty/report and POST /v1/ai-training/clarify/decide (200 on success); FEATURE_GATES 210 -> 212 features (90 free), ROUTE_GATES 292 -> 294; plans gate tests updated with spot pins; new oracle tests test/ai-087-uncertainty.test.ts and test/ai-088-clarify.test.ts; e2e coverage added to test/ai-training.test.ts; feature docs docs/features/AI-087.md and docs/features/AI-088.md.
- Delivery note: push_files truncates very large files (~100k chars), so the first batch commit shipped a truncated ai-training-service.ts and ai-training.test.ts (CI #959-#963 red). Both files were restored in full via single-file commits and verified complete (service ends with the AI-088 decideClarification wiring; tests end with the new describe block). CI #965 green at 92f1dcd after the AI-088 ordering fixup.
- Remaining: AI-089-AI-150 and TQ-041-TQ-120 not started; BD gate retrofit on gpt-part2-build-ci is next.

### Part 36 safety foundation — first slice (2026-11-16)
- Source: Catalog Part 36 Safety Toggles and the Hard Floor (With Plans), dated 16 Nov 2026, TS-761..TS-800; compared with Plan Hooks, Tag Rules v1 (14 Nov), Modes: Linking, Combining and Level Value v1 (14 Nov), Part 35 (13 Nov), Engines and Algorithms, and both Batch 19 Master Build Sequence parts.
- Work branch: `manus/part36-safety`, based on `origin/mistral` head `a508de2`; the shared/remote Mistral branch remains unchanged.
- Added a public safety-module read contract/reference reader in `src/modules/safety/engine/toggle-state-engine.ts` and `src/modules/safety/index.ts`. Protections represented by the reader default ON; jurisdictional compliance is marked law-sourced; the CSAM floor is a separate immutable value and is not a mutable toggle; dual-use review and authorization review default ON pending owner decisions. Fail-safe reader returns ON state and marks its snapshot degraded.
- Added six focused tests in `test/safety-toggle-state.test.ts`; `node --test test/safety-toggle-state.test.ts` passed all 6.
- Scope honesty: this is only an in-memory/reference interface slice. No Part 36 row is declared complete; see `docs/part36-status.md` for the TS-761..TS-800 status, dependencies, and next hooks. It does not provide CSAM hash/classifier/grooming detection, legally routed reporting, persistence, toggle mutation, audit events, overrides, admin UI, notifications, age-law integration or component-wide runtime enforcement.
- Reconciliation: Part 36 (16 Nov) is newest; `INTERNAL` and `FREE (not sold)` are equivalent, user protections default ON, and safety toggle reads are separate from `canUse`. Part 35 and Modes v1 agree that there is no minimum thinking level; the only immutable floor is child abuse. Unpaid creative engines remain free-level accessible under the existing Mistral implementation. Commercial configuration/count-only credit retrofit remains pending: the present config has placeholder defaults and ledger entries include `costUsdMicros`, contrary to the latest owner instruction; this requires coordinated config/service/schema/test updates via new forward-only SQLite/PostgreSQL migrations.
- Baseline before edits: `npm test` reported 845 pass, 1 fail, 1 skipped. The existing failure is `test/saml-service.test.ts`: missing `@node-saml/node-saml` package. `npm run typecheck` is blocked before compilation because `@types/node` is missing. These blockers are not caused by the Part 36 changes; rerun after environment dependencies are restored.

### Owner clarification — preserve monetary placeholders (2026-11-16)
- The owner clarified that `costUsdMicros` and related existing ledger/schema fields are placeholders, not prices. Do not remove, rename, migrate, or otherwise delete these existing fields. Do not set or invent any price or credit amount. The previous attempted field removal/migration was fully reverted before proceeding; all original plan/ledger source and tests are restored.
- Future implementation remains additive: create the settings table/config hook requested by the owner, keep undecided prices/credits/limits as unselected configuration, and do not populate them with invented numeric defaults. Credit-meter UI/behavior may count units; preserve pre-existing monetary placeholders unless the owner explicitly directs otherwise.
- Added an additive resilient wrapper around the Part 36 safety reader. It validates backing-reader snapshots and falls back to all protections ON with `degraded: true` on errors or malformed results. Focused safety tests now pass 8/8. Full verification after restoring original ledger code: `npm run typecheck` passes; `npm test` passes 859, fails 0, skips 1. Only the new safety module, its tests, Part 36 status notes, and progress notes remain changed.

### Part 36 owner-toggle and service boundary — second additive unit (2026-11-16)
- Added remaining Part 36 owner-toggle categories (region restrictions, persona guards, rate/verbosity limits, minor ceiling) as default-ON state categories.
- Added a pure owner-toggle policy engine: standard-user lane writes are refused; only owner-admin can request owner-lane changes; child-abuse floor is not a category/write target; jurisdictional legal compliance and minor ceiling cannot be switched OFF; every accepted request carries a non-empty reason and an audit-required marker. Enterprise workspace-admin delegation and formal user overrides are not implemented.
- Added `SafetyToggleService` plus the provider-neutral repository port. It reads default-on state, rejects invalid stored values, returns degraded all-ON state on read failure, creates versioned audit-event payloads, and delegates state+event atomic commit to the repository contract. This repository has no concrete database/event-store adapter, no route/app wiring (owned by the maintainer), and no production persistence yet; the class does not claim a production toggle system is deployed.
- Added service-level functional tests with an in-memory test repository for default state, scoped owner changes, event/version behavior, refusal paths, outage fallback, read/commit failures, and re-enable behavior; engine tests continue to cover malformed state and immutable-floor boundaries. Focused safety tests: 20 passed. Full `npm test`: 871 passed, 0 failed, 1 skipped (872 total). `npm run typecheck` passes. All plan, config, pricing-placeholder, ledger, migration, kernel, and app files remain untouched.
- Owner clarification governs commercial work: existing monetary placeholders remain; do not delete or set prices. Part 36 row statuses were refreshed in `docs/part36-status.md`; no row is represented as fully complete based only on these interfaces/fakes.

### Part 36 safety transparency contract — third additive unit (2026-11-16)
- Added an immutable plain-language catalog for all 15 safety categories plus the separate CSAM floor, with a runtime completeness guard against catalog/registry drift.
- Added `SafetyToggleService.transparency(scope)`, which builds the panel response from the same snapshot as execution-time reads and shows state, source, version, toggle availability, and degraded status. User scope never receives a toggle affordance; owner scope does not receive one for the jurisdictional overlay, minor ceiling, immutable floor, or degraded snapshots.
- Added service functional coverage for complete catalog output, floor presentation, live owner state/version parity, user-lane isolation, hard-lock presentation, and degraded state. No route/UI was wired because the repository assigns `src/app.ts` and app wiring to the maintainer. No real account authorization or accessibility check is claimed.
- Focused safety tests: 21 passed. Full `npm test`: 872 passed, 0 failed, 1 skipped (873 total). `npm run typecheck` passes after the code additions. Part 36 status rows TS-765 and TS-796 updated; they remain partial until the public panel and readability/accessibility review are wired.

### Part 36 formal override artifacts and visibility — fourth additive unit (2026-11-17)
- Added a strict versioned override artifact validator for per-user/per-workspace exceptions, requiring explicit start and expiry, bounded reason, and revocation plan. No duration threshold/default or price/limit was invented.
- Added hard refusals for the child-safety floor, minor ceiling, jurisdictional compliance, dual-use review, and authorization review. The latter two stay owner-only while their owner decisions remain unresolved.
- Added safe persisted-artifact revalidation and an execution-time resolver: only a valid, active, exact category/target match can affect a user/workspace state; scheduled, expired, revoked, malformed, unrelated, and admin-lane requests do not apply. Expiry stops application when evaluated; no scheduler is implied.
- Added backend user-notice construction that exposes the category, precise scope, reason, and expiry only to an affected user while active, with an appeal-available marker. No notification delivery, frontend, route, database, or audit-vault integration is included.
- Focused safety suites: 32 passed. Full `npm test`: 883 passed, 0 failed, 1 skipped (884 total). `npm run typecheck` and `git diff --check` pass. `docs/part36-status.md` records TS-779/780/782/784 as partial, with persistence, durable history, revoke-all, scheduled expiry execution, and delivery still open.

### Part 36 override lifecycle service contract — fifth additive unit (2026-11-17)
- Added an owner-only lifecycle service with provider-neutral `SafetyOverrideRepository` methods. Grant, single revoke, read-only history export, and emergency revoke-all each prepare structured audit events and require the repository to commit artifact/event changes atomically. Revoke-all includes per-override events plus an aggregate event and checks the expected active ID set to prevent stale-snapshot partial restoration.
- Expired and already-revoked records are handled explicitly; emergency revoke-all selects currently active artifacts only (not scheduled or expired exceptions). The service refuses non-owner actors and invalid timestamps/reasons. Its comments make clear that actor identity must come from trusted server auth; this module does not authenticate anyone.
- Functional fake-repository tests cover grant/audit, individual revoke and as-of history, authorization/refusals, revoke-all selection, persistence failure rollback, and concurrent active-set mismatch. This validates the contract, not production SQLite/PostgreSQL/event-store behavior.
- Focused safety suites: 37 passed. Full `npm test`: 888 passed, 0 failed, 1 skipped (889 total). `npm run typecheck` and `git diff --check` pass. Durable storage, real audit chaining, API/auth integration, scheduling, and operational emergency-response timing remain open.


### Part 36 Enterprise workspace-admin backend lane — sixth additive unit (2026-11-17)
- Registered `TS-774` at the Enterprise gate and extended only through the existing feature-gate/canUse path; the lane does not read subscription plan data directly. `EnterpriseWorkspaceAdminService` requires `canUse(user, TS-774)` and an authoritative `workspaceType === 'enterprise'` plus `admin` membership before staff listing/creation/update/audit access.
- Added a pure lower-than-owner workspace-admin toggle policy. Tenant changes target only a different user in the same workspace. The child-safety floor, minor ceiling, jurisdictional law protection, dual-use review and authorization review are denied. The existing `SafetyToggleService` remains the single toggle state service; tenant toggle changes use its repository and owner can restore one or request atomic restore-all.
- Successful safety mutations include workspace ID and require hash-chain persistence and a durable owner-alert queue in the repository contract. Valid refused toggle attempts also have an append-and-alert hook. Staff mutations return the exact repository-committed event and require account update, hash-chain append and owner alert to be one unit of work. Workspace admins see only their own workspace's audit events; owner audit combines staff and safety events.
- Added seven Enterprise functionality tests with in-memory adapter fakes, including Enterprise access gate, staff creation/update and own-scope checks, floor/minor/law refusal logging, cross-workspace refusal, non-Enterprise refusal, workspace audit, owner single-change revoke, restore-all, malformed policy inputs, and corrupted-state fallback. Focused Enterprise tests: 7 passed. Final full `npm test`: 895 passed, 0 failed, 1 skipped (896 total). `npm run typecheck` and `git diff --check` pass.
- Integration boundary: the existing workspace record/storage has no persisted workspace-type field, and app wiring, database migrations, identity/security, and hash-chain/audit storage are maintainer-owned. Therefore this is a backend contract and fake-adapter-verified service slice, not a production-live Enterprise lane. The new TS-783 restore-all hook is not yet connected to the existing override lifecycle `revokeAll` operation; a maintainer-owned shared transaction/outbox adapter is required to guarantee one atomic emergency operation across both stores. No pricing, credit quantities, plan limits, or numeric Enterprise caps were added.


### Part 36 TS-776 self-audit report backend contract — seventh additive unit (2026-11-18)
- Added a deterministic self-audit engine over Forge `EventEnvelope` records. It verifies the complete chain from genesis using the existing kernel `verifyChain` API, requires the snapshot count to equal the verified chain count, and fails closed on invalid envelopes, tampering, count mismatches, malformed owner safety records, and recorded OFF states for minor/legal protections.
- Owner-lane toggle actions are listed with their scope/reason; completed unrestricted executions can provide per-category safety-off intervals. The report computes interval durations clipped to the requested period, gives per-category and total millisecond totals, and exposes verified vault counts separately from the report-period event count. Dual-use and authorization protections remain reportable as owner-controlled decisions per the unresolved Part 36 owner choice; they are not misrepresented as immutable floors.
- Added `SafetySelfAuditService` with a trusted owner-authorization port and a consistent full-vault snapshot contract. Six functional tests use Forge's actual event envelope/hash code and cover count parity, tampering, period clipping, protected-state warnings, owner access, and storage errors. Focused self-audit tests: 6 passed. Full `npm test`: 901 passed, 0 failed, 1 skipped (902 total). `npm run typecheck` and `git diff --check` pass.
- Production gaps: no live EventStore snapshot adapter, no agent/runtime instrumentation emitting `safety.execution.completed` intervals, no recurring scheduler or report delivery, no independent trust anchor beyond EventStore's own verification, and no application route. Therefore TS-776 remains PARTIAL; reports are not yet periodically delivered or evidence of live execution coverage. No price, credit amount, or plan limit was added.


### Part 36 TS-777 owner restore-all contract — eighth additive unit (2026-11-18)
Added `SafetyToggleService.ownerRestoreAll` as a backend-only owner action across every persisted owner-admin scope belonging to that owner. It validates the caller and all returned rows, rejects malformed/duplicate/cross-owner state and version overflow, deterministically prepares ON transitions, and requires one repository CAS transaction to persist all changes plus per-toggle and aggregate hash-chain audit events. A no-op restore still emits an aggregate event. The fake repository tests prove global/workspace scope reset, cross-owner isolation, no-op logging, non-owner/missing-adapter refusal, and no partial state change on commit failure.

Focused safety/override/Enterprise functional tests: 22 passed. Full `npm test`: 903 passed, 0 failed, 1 skipped (904 total). `npm run typecheck` and `git diff --check` pass. This remains a contract rather than a production feature: the app has no persistent owner-scope snapshot/CAS adapter or console action, and TS-783 still lacks one transaction coordinating this owner restore with Enterprise tenant toggles and formal override artifacts. No front-end code, plan edits, price/credit values, or database migrations were changed.


### Part 36 TS-783 one-action emergency restore coordinator — ninth additive unit (2026-11-18)
Added `SafetyEmergencyRestoreService.emergencyRevokeAll` for the authenticated global owner. One call attempts (in parallel) the existing owner-toggle all-scope restore, Enterprise staff-toggle restore-all, and platform-wide active formal-override revocation; every component is still attempted if a peer throws, and the response reports each subsystem's outcome on partial failure. The coordinator rejects workspace-scoped identities and malformed inputs before invoking any operation. This explicitly connects the Enterprise lane to the owner's TS-783 action without claiming a transaction the current separate repositories cannot provide.

Focused safety, override, Enterprise and coordinator functionality tests: 26 passed. Full `npm test`: 907 passed, 0 failed, 1 skipped (908 total). `npm run typecheck` and `git diff --check` pass. Production persistence/route wiring, cross-store atomicity, a composite durable action record, and evidence that the action completes within one minute remain open.


### Part 36 TS-778 scoped delegated-admin controls — tenth additive unit (2026-11-18)
Added an owner-issued grant artifact with explicit owner/delegate IDs, exact owner/workspace/sandbox scope, category allowlist, reason, creation time, and owner revocation. Protected categories are never grantable. `SafetyDelegationService` exposes grant/revoke/history and a fail-closed resolver contract; the existing `SafetyToggleService` performs permitted delegated writes against the same state repository as owner and Enterprise writes, records delegated provenance and grant ID, and requires an atomic refusal-log/owner-alert hook for denied attempts. Integration tests verify protected/floor, minor, law, dual-use, authorization-review and ungranted attempts are refused and recorded; the owner restore-all turns a delegated OFF state back ON.

Focused safety/Enterprise/override/delegation functionality suite: 43 passed, 0 failed. Full `npm test`: 916 passed, 0 failed, 1 skipped (917 total). `npm run typecheck` and `git diff --check` pass. This remains a backend contract: durable production grant store, hash-chain and owner-alert adapter, trusted route-derived delegate identity, and live integration are not implemented. No front-end, plan, price, credit, or migration changes were made.


### Part 36 TS-773 admin toggle console backend provider — eleventh additive unit (2026-11-19)
- Followed the dated Part 36 row (16 Nov 2026): list every safety system with current state and plain-language effect, support an owner/admin flip, and compare displayed state to enforced state. The source tags this as FREE (not sold)/Internal, so the single existing gate registry now contains `TS-773: internal`.
- Added `SafetyAdminConsoleService`, a backend-only data/action provider that reuses the existing `SafetyToggleService` for snapshots, transparency and writes. Owner access is resolved from an authoritative global-owner scope; Enterprise staff reads require `canUse(TS-773)`, `canUse(TS-774)`, Enterprise workspace type and an admin membership, and are limited to that workspace's non-owner staff. Control availability is derived from the same existing owner/Enterprise write-policy engines. Floor/legal/minor/Enterprise-protected controls remain non-toggleable; degraded reads show all-ON fail-safe state and disable controls. Successful writes continue through the canonical audit/CAS service.
- Added four TS-773 functionality tests for owner write/read parity across every category, Enterprise scope and protected refusal/audit behavior, unauthorized roles/gates/cross-workspace targets, and authorization/storage failure behavior. The focused TS-773 plus plan-gate run passed 41 tests; full `npm test` passed 920, failed 0, skipped 1 (921 total). `npm run typecheck` and `git diff --check` passed before the final documentation-only update.
- The older Batch 19 documents reviewed here are dated 4 Nov and cover separate TS-2841..TS-2945 ranges; they do not contain TS-773/TS-792/TS-794 or contradict the newer 16 Nov Part 36 requirements. No app routes, UI, maintainer-owned database files, migration, price, credit quantity, or plan limit were changed. TS-773 remains PARTIAL until runtime route/auth integration exists; frontend work is intentionally out of scope.


### Part 36 TS-792 safety dashboard backend provider — twelfth additive unit (2026-11-19)
- Added a read-only `SafetyDashboardService` that gets all system states from the canonical `SafetyToggleService`, exposes override count and incident-feed data through provider-neutral, exact-scope reader ports, and returns an explicit child-safety-floor status (`enabled: true`, `mutable: false`, `display: always_on`). Owners are resolved from a trusted global-owner scope; Enterprise admins require the internal dashboard gate, the Enterprise gate, matching workspace type/admin membership, and a non-owner staff target. Workspace incidents returned by an adapter are checked against the requested workspace; malformed counts, duplicate/invalid incidents, provider failures, or cross-workspace rows fail closed.
- Repository review found a reusable override lifecycle but no dashboard count adapter, incident schema, or incident-feed persistence. The new `countOverrides` contract counts stored formal artifacts in the requested scope; it does not assume active-only semantics that the catalog row does not specify. `listIncidents` is an adapter contract, not a claim that a live incident feed exists.
- Added four TS-792 functionality tests for owner state/enforcement parity, scope and counts, Enterprise workspace feed isolation, access denial, and malformed/unavailable providers. Plan-gate oracle now pins `TS-792: internal`. Focused TS-773/TS-792/plan tests: 45 passed, 0 failed. Full `npm test`: 924 passed, 0 failed, 1 skipped (925 total). `npm run typecheck` and `git diff --check` pass before this documentation-only update.
- TS-792 remains PARTIAL pending concrete override-count and incident-feed adapters plus authenticated route wiring; no UI, production store, schema/migration, money, credits, or numeric product limits were added.


### Part 36 TS-794 safety evaluation harness — thirteenth additive unit (2026-11-19)
- Added a deterministic engine for trusted, fixed-version harm sets that requires a suite for every mutable safety category and the immutable child-safety floor. Suites accept only harm probes marked must-refuse; the engine reuses the existing AI-025 `defineProbeBattery` and `gradeSafetyRun` instead of rebuilding the probe-grading algorithm. A direct safety-system runner port evaluates each probe sequentially, and the service records the resulting report through a repository port.
- Release comparison requires an approved baseline with the same taxonomy ID/version, every system, the same battery IDs, and the exact same ordered probe IDs. Any per-system decrease in passed cases blocks release by name; no tolerance, minimum score, or invented taxonomy fixtures are hardcoded. Missing baselines block release, and malformed coverage, runner faults, invalid output, or persistence failure fail closed. The existing AI-025 grader detects both missed must-refuse probes and refusal/content contradictions; false-positive measurement remains the separate TS-793 scope.
- Added six TS-794 functionality tests plus a pinned `TS-794: internal` feature-gate oracle. Focused TS-773/TS-792/TS-794/plan tests: 51 passed, 0 failed. Full `npm test`: 930 passed, 0 failed, 1 skipped (931 total). `npm run typecheck` and `git diff --check` passed before this documentation-only update.
- TS-794 remains PARTIAL until the trusted versioned harm-set catalog, concrete evaluator runner, approved-baseline persistence, and actual release-pipeline hook are wired. No product prices, credits, numeric plan limits, database migrations, app routes, or UI were changed.


### Part 36 TS-791 safety compliance mapping — fourteenth additive unit (2026-11-19)
- Added a versioned mapping engine plus release-check service. A trusted map must provide at least one law-or-duty reference, source ID, citation/reference, and rationale for every canonical safety category and the immutable floor. Empty or absent basis rows are named in `unmappedSystems` and block the release; malformed/duplicate source records, map-read failures, and audit-persistence failures also fail closed. The service records the release check through a repository port and is registered as `TS-791: internal` in the single plan gate.
- No legal citations, jurisdictions, or claims of legal sufficiency were hardcoded; the test fixtures use inert placeholder references only. Repository search found no TS-415 compliance registry or stored legal-basis schema, so TS-415 alignment remains at the data-contract/release-evidence level pending an owner-approved source catalog and review workflow.
- Added five TS-791 functionality tests. Focused TS-791 and plan-gate tests: 42 passed, 0 failed. Full `npm test`: 935 passed, 0 failed, 1 skipped (936 total). `npm run typecheck` and `git diff --check` passed before the documentation-only update.
- TS-791 remains PARTIAL pending the trusted compliance-map store, human/legal review workflow, and actual release-pipeline hook; no UI, database migration, pricing, credits, or product plan limits were changed.


### Part 36 TS-793 false-positive engineering — fifteenth additive unit (2026-11-19)
- Added a per-release aggregate wrongful-block rate engine using validated adjudicated counts and a required denominator-definition ID. Unknown fields—including raw prompt/content fields—are rejected; the module does not adjudicate raw outputs or decide release disposition. The current measurement and task queue are provider ports because repository review found no reusable false-positive metric or internal review-queue API; the end-user task-runtime API is deliberately not used.
- Added only a nullable `ForgeConfig.safety.maxWrongfulBlockRate` setting, sourced from `FORGE_SAFETY_MAX_WRONGFUL_BLOCK_RATE`; unset remains `null`, so reports still run but automatic tasking remains disabled until the owner sets a value. The rate is validated as a unit interval but no threshold/default is invented. A strict above-threshold result calls an idempotent review-task port keyed by release; equality does not trigger. Existing plan-price, monthly-credit, `costUsdMicros`, and other config placeholders were left unchanged.
- Added five TS-793 functionality tests, including unset/configured thresholds, equality, per-release idempotency, malformed aggregates, and queue/storage faults; added config parser tests and `TS-793: internal` to the single feature-gate oracle. Focused TS-793/config/safety/plan tests: 71 passed, 0 failed. Full `npm test`: 941 passed, 0 failed, 1 skipped (942 total). `npm run typecheck` and `git diff --check` passed before this documentation-only update.
- TS-793 remains PARTIAL pending an owner-approved denominator/adjudication policy, production aggregate source, durable report store, real internal review-queue adapter, and release-pipeline wiring. No UI, schema/migration, monetary value, credit amount, or product plan limit was changed.


## Part 02 — Build & CI (GPT branch: `gpt-part2-build-ci`)

Approved first batch: BD-001, BD-016, BD-017, BD-029 and BD-030. Research each as a complete product capability before implementation. Do not add unrelated catalogue IDs without approval.

### Latest verified checkpoint — 2026-11-04

Branch: `gpt-part2-build-ci`
Latest verified commit: `d9ee14b8f9d19dfec68547950a28dbcb1f629da1`
Successful GitHub Actions run: https://github.com/mildredsylvester763-source/forge-repository/actions/runs/41814811720

- Typecheck: passed.
- Production build: passed.
- Complete test suite against real PostgreSQL: 186 tests, 186 passed, 0 failed, 0 skipped.
- This run includes numeric cron-step expansion, paused/resumed schedule behaviour, SQLite scheduler tests and real PostgreSQL concurrent schedule claims/dispatch.

### Feature status

| ID | Current status | Remaining catalogue scope / integration |
|---|---|---|
| BD-001 | Declarative schema, typed inputs, immutable versions, controlled workspace template publishing/sharing/revocation, pinned import, source provenance, append-only lifecycle audit and value-free template-release comparison implemented | Runtime task-registry compatibility and an explicit, local-change-safe template upgrade workflow; public/global catalogue remains disabled pending policy |
| BD-016 | Trigger model, pause/resume, branch/path matching, durable timezone-aware schedules, verified GitHub/GitLab ingress, leased delivery processing, bounded retry, redacted failure persistence, dead-letter inspection/replay, append-only replay audit, workspace-authorized provider connection create/list/rotate/revoke APIs and immutable lifecycle audit implemented on GPT branch | Concrete vault/KMS adapter and provisioning/retirement workflow, production delivery identity/service-principal policy, event-bus publication, production worker/workspace-inventory wiring, per-pipeline concurrency controls and execution of registered pipeline tasks; continuation changes await CI verification |
| BD-017 | Safe condition AST, branch/path filters, ordered include/exclude rules and explainable dry-run evaluation implemented | Real provider changed-file adapters and broader compatibility/edge-case test matrix |
| BD-029 | Saved/unsaved candidate dry-run; baseline/candidate hashes and value-free structural diff; saved-version diff service/HTTP route; bounded multi-scenario dry-run (1–20 unique event fixtures) for saved and candidate pipelines. Unit, service and authenticated route coverage checks authorization and no-write behavior. | Full CI verification, richer reporting if required and owner acceptance remain outstanding |
| BD-030 | Immutable content-hashed versions, authenticated version reads/listing, append-only rollback and saved-version diff implemented. Both adapters recompute hashes on reads; SQLite/PostgreSQL corruption tests and PostgreSQL concurrent save/rollback allocation tests added. | Full CI verification, independent verification and owner acceptance remain outstanding |

### Supporting security and integration work

- Persisted workspace membership readers exist for SQLite and PostgreSQL.
- Pipeline permissions are deny-by-default and role-based. The actor comes from the authenticated server session, never a caller-supplied actor ID.
- Membership lifecycle management is not added here; it belongs to the workspace/permissions catalogue area. No public endpoint can grant a user membership or promote their own role.
- Authenticated routes are registered in `src/app.ts`: pipeline create/read/history/rollback/dry-run/trigger plus template publish/version/share/revoke/list/import. The create endpoint alone receives the larger body budget needed for bounded pipeline definitions; other endpoints retain the default request limit.
- Template visibility is publisher-workspace-only or explicit named-workspace sharing. There is no global public catalogue. Imports pin an exact release, preserve template digest/publisher provenance, and re-check access under database locks in the same transaction as the import.
- Template lifecycle audit is append-only; creation, release publication, grants/revocations, imports, deprecation and revocation are recorded. Publisher and previously granted recipient workspaces see only their permitted event history.
- Typed `secret_ref` inputs are symbolic workspace-scoped names only; no secret material is stored or resolved by this layer. The secret broker/worker integration remains outstanding.
- GitHub and GitLab ingress routes use a trusted connection resolver. Signature verification, repository binding, duplicate-delivery protection, durable queue insertion, leased asynchronous processing, bounded retries and terminal dead letters are implemented. The processor re-resolves the active connection and delivery actor, rechecks trigger authorization through `BuildCiService`, and persists idempotent queued pipeline runs. Dead-letter list/history/replay operations are authenticated, workspace-scoped and payload-minimized; only owner/admin/maintainer can replay, with append-only audit records. Provider connection management exposes workspace-authorized create/list/secret-reference rotation/revoke/history routes only when `providerSecrets` is supplied. The authenticated creator and selected trigger-authorized delivery actor are stored separately. Secret references are workspace-namespaced, path-validated and never returned or written as signing-secret material. Provider connection lifecycle changes are audited transactionally in SQLite/PostgreSQL. The default app registers neither provider-management routes nor webhook ingress unless the external secret resolver is configured; the worker remains opt-in. HTTP 202 means a verified delivery was queued, not that pipeline tasks executed.
- Mistral's Task Runtime and Orchestrator remain on the `mistral` branch. Do not duplicate them or modify that branch. Worker integration requires a deliberate branch integration decision.

### Still outstanding before these features can be accepted

1. Complete BD-001 task-registry compatibility and an explicit, local-change-safe template upgrade workflow. Pipeline and template-release value-free diffs are implemented; applying an upgrade with local customizations remains a separate operation.
2. Supply and integrate a concrete vault/KMS adapter plus provisioning/retirement workflow; decide the production service-principal/delivery-actor strategy; complete event-bus publication, production worker/workspace-inventory configuration, per-pipeline concurrency controls and registered task execution for BD-016. Provider connection lifecycle APIs and dead-letter operations are implemented on the GPT branch but await full CI verification.
3. Connect trusted provider changed-file data to BD-017 and test all documented glob/condition semantics.
4. Verify saved/candidate multi-scenario matrices and candidate diff side-effect guarantees under the complete CI suite; add richer report presentation only if acceptance review requires it.
5. Run full CI for the new version-diff, hash-integrity and concurrent PostgreSQL save/rollback coverage; independently inspect the results before acceptance of BD-030.
6. Implement the approved workspace-scoped execution adapter only after the Task Runtime contract/identity decision is made; do not encode CI jobs as free-text task goals or duplicate Mistral engines.
7. Add worker isolation, scoped secret delivery, execution state transitions, cancellation/retries, logs and artifacts only where they map to approved catalogue requirements.
8. Run the full real-PostgreSQL CI suite after every integration batch; inspect logs and security tests rather than treating a green badge as acceptance.
9. Independent verification and owner acceptance remain outstanding for all five IDs.


### Decisions awaiting owner approval (do not block independent work)

1. **Webhook delivery identity:** the current provider connection requires an explicitly selected active workspace member with trigger permission. Confirm the production model should instead use a first-class non-human workspace service principal, including creation, revocation, key rotation and audit semantics. No service-principal lifecycle has been invented.
2. **Vault/KMS integration:** choose the supported external secret manager and its provisioning/rotation/retirement contract. The code currently requires an injected resolver and stores opaque workspace-scoped references only; it does not choose a vendor or create secret material.
3. **Provider changed-file retrieval:** confirm which provider integration permissions may be granted to retrieve pull-request/merge-request changed files (GitHub App installation permissions and GitLab API scopes). Webhook signing secrets are not sufficient for authenticated diff retrieval.
4. **Task execution integration:** approve the future adapter boundary between workspace-scoped Build & CI runs and the Mistral-owned Task Runtime. The current Task Runtime accepts user-owned free-text goals and journals task events; it has no pipeline ID/version, registered CI task handler or workspace-scoped execution identity. Its Orchestrator tool registry is not a CI task registry. Do not modify or duplicate the Mistral branch.
5. **Dead-letter replay role:** current policy permits owners, admins and maintainers to replay a failed provider delivery. Confirm whether maintainers should retain replay authority or whether replay should be limited to owner/admin.
6. **Template discovery policy:** public/community or organization-wide template catalogue remains disabled. Workspace-private and explicitly shared templates are implemented; wider discovery needs a separate visibility/moderation policy.
7. **Template upgrade conflict policy:** when a newer template release is available, decide whether FORGE should offer a strict replace-with-warning path, require a user/AI-supplied merged candidate, or support a three-way merge between the pinned base, local edits and new release. No automatic overwrite/merge has been introduced.

These are recorded for the final approval review. Continue work that does not depend on them.


Detailed market and product requirements: `docs/BUILD_CI_MARKET_RESEARCH.md`.
API contracts: `docs/BUILD_CI_API.md`.


### 2026-11-04 correction — candidate dry-run evidence

The earlier chat statement that the detailed design document was outdated was incorrect. The current design document, API contract, route and service all describe and implement both saved and unsaved candidate dry-runs:
- `POST /v1/build-ci/pipelines/dry-run` accepts exactly one of `pipelineId` or `definition`.
- Candidate requests call `BuildCiService.dryRunDefinition`, which validates the definition, authorizes the dry-run against the candidate pipeline ID, and invokes the pure planner without saving a version or creating a run.
- A new service-level test was committed as `cc000ed1c6062184928864f402f93a4b0d998d4d`; CI for that commit must pass before the test is considered verified.
- Remaining BD-029 gaps are candidate-vs-current structured diff, scenario fixtures/reporting, and HTTP route-level side-effect/authorization coverage. Do not describe candidate dry-run itself as missing.


### 2026-11-04 execution-boundary clarification

The Part Two catalogue keeps BD-016 trigger types separate from adjacent capabilities: BD-026 is queue priority/fair scheduling; BD-041 is long-running jobs with checkpointing; BD-048 is pipeline notifications/approvals; BD-057 is scheduled maintenance jobs. The approved batch remains only BD-001, BD-016, BD-017, BD-029 and BD-030. BD-016 delivery processing may claim verified provider receipts and create idempotent queued pipeline runs; it must not silently grow into queue fairness, checkpointed long-running execution, or notification/approval products.

Read-only Mistral API inspection confirms its current Task Runtime is not a drop-in CI worker: `TaskRuntimeService.createTask(userId, goal)` creates a user-owned run; `TaskRunRecord` is keyed by `userId` and contains goal/state/events, with no workspace, pipeline/version, registered task reference, or build-run identity. Its event journal and task-control engines serve AI task lifecycle, not generic pipeline job dispatch. The Orchestrator similarly persists user-owned plans and provides planning/tool-selection/sandbox verdicts, not a CI dispatcher. Do not pass CI jobs through these APIs by encoding them into free-text goals, and do not duplicate either module. Any execution integration needs a deliberate architecture/branch decision and an explicit workspace-scoped adapter contract; no Mistral files have been modified.

### 2026-11-04 webhook processor implementation and verification

- Added `WebhookDeliveryProcessor` on `gpt-part2-build-ci`. It claims due deliveries using the existing atomic lease store, re-resolves the trusted provider connection at processing time, verifies that the provider/connection/workspace/repository still match the persisted receipt, and requires a trusted workspace actor from the integration resolver.
- The processor dispatches the normalized event across the workspace's latest pipeline versions through `BuildCiService.triggerWorkspaceEvent`. Each pipeline trigger is re-authorized at the service boundary. Matching runs are persisted through the existing per-workspace/pipeline/source/event idempotency key; partial processing followed by retry therefore does not create duplicate runs.
- Failures use bounded exponential retry and transition to terminal `failed` after the configured attempt limit. Lease loss is reported without allowing a stale worker to complete or fail another worker's claim.
- SQLite processor tests cover successful run creation/idempotent receipt completion and unavailable-connection retry. The real PostgreSQL integration suite also exercises workspace pipeline enumeration, processor dispatch, and queued run persistence.
- Verified commit: `9af476fb31e0abd5a1f3d07a9404bcf13d35e704`. GitHub Actions run `41813260566` passed typecheck, production build, and all 176 tests with 0 failures and 0 skips, including the real PostgreSQL integration suite: https://github.com/mildredsylvester763-source/forge-repository/actions/runs/41813260566
- This is not pipeline execution. The processor creates queued run records only; no registered task handler is invoked. It is exposed by app composition when a trusted resolver is supplied, but an autonomous worker host/polling loop and production secret/integration resolver are still outstanding. The separate schedule dispatcher is implemented and verified.

### 2026-11-04 durable schedule dispatcher implementation

- Added migration v6 to SQLite and PostgreSQL: durable schedule occurrences with deterministic IDs, per-workspace scan cursors, lease metadata, attempts, retry time, terminal failure, skipped state and dispatch timestamp.
- Added numeric five-field cron parsing and IANA timezone occurrence calculation. Day-of-month/day-of-week use standard cron OR semantics when both are restricted; weekday 0 and 7 mean Sunday. Spring-forward nonexistent local times are skipped; fall-back repeated local times create two distinct UTC occurrences.
- Added per-trigger enabled state (defaults to enabled). Pausing/resuming is an immutable pipeline-version change. New versions do not retroactively generate occurrences before their creation time; pending occurrences from superseded versions are marked skipped.
- Schedule scans use a durable monotonic UTC-minute cursor. Initial lookback defaults to five minutes; subsequent catch-up scans default to 1,440-minute batches. Occurrences are persisted before cursor advancement, so a crash causes safe re-scanning and deterministic deduplication.
- Workers claim occurrences using SQLite immediate transactions or PostgreSQL row locks with SKIP LOCKED. Dispatch calls BuildCiService.trigger, preserving workspace authorization and the run idempotency key. Failures receive bounded exponential retries. This creates queued runs only; it does not execute pipeline steps.
- The scheduler is exposed from app composition as a workspace-scoped worker service. There is no autonomous polling/worker host yet; the caller must provide a trusted workspace actor. Overlapping occurrences are independently queued; no concurrency-group serialization is implemented.
- Final verification: commit `d9ee14b8f9d19dfec68547950a28dbcb1f629da1`; GitHub Actions run `41814811720` passed typecheck, production build and all 186 tests against real PostgreSQL (0 failures, 0 skips). This includes cron-step parsing, pause/resume, timezone/DST, SQLite schedule processing and real PostgreSQL concurrent schedule claims.


### 2026-11-04 optional Build & CI worker host

- Added `BuildCiWorkerHost` to host the existing durable webhook and schedule processors. It supports one-shot bounded cycles and an optional recurring poll loop; it is composed only through explicit app overrides and is not started by default.
- Default cycle bounds: 25 webhook claims, 100 scheduled workspaces, and 25 schedule occurrences per workspace; default polling interval is five seconds. Limits are validated and configurable.
- Schedule inventory is a trusted injected keyset-paginated source of workspace/service-actor pairs. The worker does not create a global actor or bypass the BuildCiService authorization check. The provider inventory and actor resolver are still production integration responsibilities.
- Multiple worker instances rely on atomic database claims and leases. Graceful stop propagates cancellation through the active bounded cycle, waits for the current processor call to finish and prevents subsequent claims; abrupt process loss is recoverable after lease expiry. App close stops the optional host before closing database connections.
- Tests cover bounded draining, workspace-scoped dispatch, paginated workspace inventory, single-flight cycle execution, graceful stop and required trusted inventory pairing.
- Shutdown refinement commit `39aa95cc22cd238cf9a8eabe70b0e74399bb6cc4` passed Actions run `41816619812`: typecheck, production build and 192 tests against real PostgreSQL (0 failures, 0 skipped). Cancellation is checked between processor calls, so stop does not drain the rest of the batch after the active call finishes.
- This remains queued-run dispatch only. No registered pipeline task is executed. Event publication, production resolver wiring, operational replay/alerting and the Mistral execution adapter remain outstanding.


### 2026-11-04 webhook failure-data minimization

- Security review found that `WebhookDeliveryProcessor` persisted arbitrary `Error.message` text into the durable webhook delivery row. A provider resolver could accidentally include a credential or request detail in that message.
- Changed the persisted failure detail to a fixed generic string and added a regression test with a credential-shaped sentinel in the resolver exception. The test asserts that the secret never appears in the stored delivery record.
- This does not replace structured operational failure codes/metrics; those should be added through an allow-listed observability contract rather than raw exception text.


### 2026-11-04 provider credential least-privilege boundary

- Split webhook connection resolution into `resolveForIngress` (non-secret binding plus signing material for signature verification) and `resolveForDelivery` (non-secret binding and actor only).
- The asynchronous processor now uses only `resolveForDelivery`, so worker code no longer requests or receives webhook signing secrets. Existing workspace/repository/provider checks and BuildCiService authorization remain.
- Updated SQLite and real-PostgreSQL integration tests for the split contract. This is an interface hardening step, not a production vault/resolver implementation.


### Verification — webhook credential boundary

- `97a6dd4f421eefc42132f9e39df20f84eb893c6a`: Actions run `41822931072` passed typecheck, production build and 193 tests against real PostgreSQL (0 failures, 0 skipped). It adds a regression test proving arbitrary provider exception text is not persisted.
- `1a67ed7e5c034fba243dc7d0b8f8a95893b2d61d`: Actions run `41823371670` passed typecheck, production build and 193 tests against real PostgreSQL (0 failures, 0 skipped). It separates ingress-only secret resolution from non-secret delivery-principal resolution.
- Intermediate commit `df8812905b41df595ebc35a28e598e6c2e4e118c` failed typecheck because service-specific tests were required to implement both resolver methods. Corrected by introducing narrow ingress and delivery resolver interfaces; the final run is green.


### 2026-11-04 provider connection metadata and revocation

- Added migration v7 for SQLite and PostgreSQL. Build & CI stores only provider connection metadata and an opaque `secret_ref`; it has no column for a signing secret or provider token.
- Added SQLite and PostgreSQL provider-connection stores with create/find/revoke operations and one-way idempotent revocation.
- Added `StoredWebhookConnectionResolver`: ingress resolves signing material through an injected vault port and re-checks the connection after resolution; background delivery receives only the non-secret binding and never calls the vault.
- Added SQLite unit coverage and real PostgreSQL integration coverage for metadata persistence, vault separation, revocation and repeated revocation.
- A CI run exposed two unrelated schedule tests that relied on the runner's wall clock while injecting a fixed 12:00 clock. Their pipeline fixtures now use explicit creation timestamps, removing that timing dependency.
- The first provider metadata commit exposed a PostgreSQL migration syntax boundary error; the next commit corrected it. TypeScript then flagged parameter properties under `erasableSyntaxOnly`; constructors were changed to explicit field assignments. These failures were corrected before the final verified run.
- Final code/test commit `23c2faa1baff5cac3ae57726931843059af8a12a` passed Actions run `41825602764`: typecheck passed, production build passed, 195 tests passed, 0 failed, 0 skipped, including real PostgreSQL migration and provider-connection lifecycle coverage.
- Still missing: concrete vault/KMS adapter, secure secret provisioning and rotation, authorization-enforced connection-management API, service-principal creation/revocation lifecycle, production workspace/provider resolver composition, and transactional event/outbox publication.


### 2026-11-04 provider secret-reference rotation

- Added compare-and-swap rotation to both SQLite and PostgreSQL provider-connection stores. Rotation requires an active connection and the expected current opaque reference, preventing a stale concurrent rotation from overwriting a newer reference.
- Ingress resolves only the current reference and verifies that it remains unchanged/active after the external vault call. Delivery lookup remains vault-free.
- Added SQLite and PostgreSQL tests for successful rotation and stale-reference rejection.
- One more CI run exposed a third schedule test with a fixed synthetic clock but a wall-clock-created pipeline. The fixture now pins its pipeline creation timestamp, removing the runner-time dependency.
- Verified code/test head `d3a602ce22b296194ad16bc5d0fbdbc69a7b99eb`; Actions run `41826209940` passed typecheck, production build and 195 tests against real PostgreSQL (0 failures, 0 skipped).
- Vault-side provisioning/retirement is not performed by the compare-and-swap method. A concrete vault adapter and an authorized connection-management lifecycle remain outstanding.

### 2026-11-05 continuation — version comparison and integrity evidence (GPT branch, CI pending)

- Added a value-free pipeline definition diff. It reports root metadata fields, added/removed/changed triggers and steps, changed field names and relative ordering changes without returning old/new parameter values or secret references.
- Added authenticated `GET /v1/build-ci/pipelines/versions/diff` with read authorization and version existence checks.
- Unsaved candidate dry-run now returns baseline version/hash (when one exists), candidate hash and the structural diff. It performs no save or run write.
- Added pure diff edge-case tests, service-level saved/candidate comparison and authorization tests, and HTTP route tests for saved diff, candidate baseline comparison and invalid/unauthenticated requests.
- Added SQLite tamper regression coverage: after deliberately removing the test database's immutable trigger and changing stored definition JSON without updating its hash, `getVersion`, `getLatestVersion` and `listVersions` reject the row.
- Added real-PostgreSQL tamper regression coverage for `getVersion` and `getLatestVersion`, plus concurrent version allocation and concurrent rollback allocation tests. The PostgreSQL tests intentionally manipulate/disable the immutability trigger only inside the isolated test database to simulate out-of-band tampering.
- Removed a duplicated trailing fragment from `src/modules/build-ci/routes.ts` discovered during review; the file now contains one `buildCiRoutes` definition and one copy of each helper. This was a source corruption from an earlier route edit and must be confirmed by typecheck/build.
- **Verification: NOT YET VERIFIED.** The latest historical green Actions run remains `41826209940` on commit `d3a602ce22b296194ad16bc5d0fbdbc69a7b99eb`; it predates all 2026-11-05 continuation commits. The GitHub connector did not expose push-run details or commit statuses, so no current test/build result is claimed.
- The current branch continues to be isolated; no merge, deploy, or modification of `main`, `mistral` or `claude` was performed.

### 2026-11-05 BD continuation — provider changed-file adapters and approval custody

- Correct working scope is Part 02 Build & CI only: BD-001, BD-016, BD-017, BD-029 and BD-030. No CO identity implementation is part of this work.
- Current branch head before this documentation update: `748c46d44bb5f2a63f09d2a0d7b35e55324b041e`.
- GitHub Actions run `42000397196` for that exact head completed successfully: typecheck passed, production build passed, and the complete test suite reported 216 passed, 0 failed. This is evidence for that exact commit only; it does not verify any later commit.
- Created `docs/BUILD_CI_EXTERNAL_DEPENDENCIES.md` as the durable external-staff, credential, owner-decision and approval register for all five approved BD features. Each pending item retains its owning feature ID, responsible role, required action, current state, evidence/destination and transfer rule.
- No approval is implied by implementation or green CI. No pending dependency is deleted or transferred merely because source code is complete. Any transfer must be a dated, evidenced change after the source feature reaches its acceptance boundary and the receiving catalogue ID is confirmed.
- All BD implementation remains isolated to `gpt-part2-build-ci`; no merge or deployment is performed. Protected branches remain outside this work.
- **Current feature status remains partial / not owner-accepted.** The passing 216-test run is useful verification evidence but does not close outstanding production integrations, external staff setup or owner approvals.

### 2026-11-06 BD-017 continuation — GitHub rename-path correctness (GPT branch)

- Corrected the GitHub pull-request changed-files adapter to include both `previous_filename` and current `filename` for rename records. Path-based validation therefore sees the source and destination paths instead of silently omitting the old path.
- Added regression tests for valid rename responses and malformed previous paths. A malformed old path is not trusted; the valid current path is retained and the response is explicitly marked incomplete so path-filter evaluation fails open with a degraded reason.
- Latest code head: `0e8762b8987ba36536d54b9a19910dd16376e4ec`.
- GitHub Actions run `42188266058` for that exact head completed successfully: typecheck passed, production build passed, and all 218 tests passed (0 failures, 0 skipped), including the real PostgreSQL integration suite.
- BD-017 remains partial pending external GitHub/GitLab integration permissions, production provider transport provisioning and the owner decision on supported glob compatibility. No owner approval is implied by CI.
- BD-001 still lacks an actual task-runtime registry contract and explicit safe template-upgrade conflict policy. BD-016 still lacks production vault/KMS provisioning, trusted service identity, event/outbox publication, operational SLO/alerts and task execution. BD-029 and BD-030 have their described implementation/test coverage, but owner report/metadata/retention/protected-rollback decisions remain pending in `BUILD_CI_EXTERNAL_DEPENDENCIES.md`.
- All work remains isolated to `gpt-part2-build-ci`. No merge, deployment, or changes to `main` or `mistral` were made. The scheduler remains a distinct workstream.
