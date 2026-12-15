# Project Rules | AI-Assisted Development

## Operating principles
1. Build only what is needed for the current task; prefer simple, maintainable solutions.
2. Treat `brief.md` as scope, `architecture.md` as technical boundaries and `style-guide.md` as UI source of truth.
3. Do not invent standards requirements, acceptance limits, survey facts or instrument capabilities.
4. Preserve the distinction between raw measurements, screening calculations and engineer judgement.
5. Keep all records editable, traceable and exportable; avoid destructive migrations.
6. Default to offline-first operation and no backend until there is a proven need.

## AI coding workflow
- One prompt = one small feature or fix, with desired behaviour and acceptance criteria.
- Before editing, inspect only relevant files and briefly identify the change.
- Reuse existing components and patterns; avoid new dependencies unless justified.
- Make the smallest coherent changes; no unrelated refactoring or speculative features.
- Do not rewrite entire files unnecessarily or generate long planning documents.
- Ask only when a missing decision materially affects safety, data integrity or architecture; otherwise state a reasonable assumption.
- After edits, report changed files, tests run, unresolved risks and next action in a few bullets.

## Engineering quality gates
- TypeScript strict mode; clear types for Survey, Reading, Defect and exports.
- Pure, unit-tested calculations for threshold, repeat difference and summary counts.
- Validate missing, negative, malformed and implausible numeric inputs without inventing universal engineering limits.
- Test below/equal/above threshold, absent threshold, unreliable reading and inconsistent repeats.
- Test CSV round trips, escaping and formula-injection protection.
- Test PDF page breaks, long records, missing photos and incomplete surveys.
- Verify IndexedDB persistence, offline reload, backup merge/replace, invalid and legacy backups, restore rollback, and schema migrations.
- Manually test touch usability on a phone before marking a feature complete.

## Definition of done
Feature matches acceptance criteria, passes relevant tests, works on mobile and offline where applicable, has accessible labels/errors, preserves existing records and exports, and introduces no undocumented dependency.

## Lean project cadence
Implement in slices: (1) survey setup/storage, (2) readings/calculations, (3) defects/photos, (4) review/hold points, (5) CSV/PDF, (6) offline/mobile QA. Keep a short task list in the coding conversation rather than creating extra project documents.

## Boundaries
No hardcoded project identity as the only usable option. No automatic structural acceptance. No silent averaging or omission of questionable data. No cloud upload of site records/photos without approval. No requirement for admin rights or globally installed tools.

Push