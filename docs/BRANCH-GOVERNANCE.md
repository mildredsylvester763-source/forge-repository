# FORGE Branch and Documentation Governance

This rule extends `docs/ENGINEERING-STANDARDS.md`. Where the two overlap, the stricter rule applies.

## 1. Source of truth

- The **code** and the **feature-catalogue documents** (Feature Catalog Parts 01/02/03, Parts 34/35/36, Plan Hooks build notes) are the source of truth.
- `docs/PROGRESS.md` is a **log only**. It records what happened; it never overrides code or the catalogue, and a feature is never complete because the log says so.
- When code and a document disagree, reconcile against the catalogue first, then fix the code or the document with evidence.

## 2. Consolidation rules

- Work from diverged branches is consolidated into `port` through curated, per-branch pull requests.
- Where branches contain identical code, keep it unchanged.
- Where branches diverge on the same feature, keep the **hardened** version (quality, tests, completeness), not simply the newest.
- Anything one branch has that the others lack is brought in, unless it conflicts with a hardened implementation already in `port`; in that case the exclusion and the reason are written in the PR description.

## 3. Branch lifecycle

- All new work goes to `port` (see Engineering Standards). Staging branches (`port-*`) are never force-pushed and are kept until the owner says otherwise.
- Source branches persist and stay synced after their work lands in `port`.
- `port` is **not** merged into `main` until the owner gives explicit word.
- No branch is deleted until all of the following are true: everything is ported, tested, merged to `main` and audited against the catalogue, and the owner has approved the deletion.

## 4. Verification before `main`

- Typecheck, tests, build and relevant CI checks are run and the exact results recorded.
- A formal audit compares ported features against the catalogue documents and lists any gap.
- Owner-only configuration and provider registration remain listed as outstanding until confirmed live (see Engineering Standards, external integrations).
