# Architecture | Cover Survey

## Design choice
Local-first static Progressive Web App (PWA). No backend, accounts, API keys or administrator-level machine setup for MVP. Host the built site on an organisation-approved HTTPS static host. Confirm company policy before using external hosting or storing project photographs.

## Stack
- React + TypeScript + Vite: simple component-based UI and build.
- Tailwind CSS: consistent styling from shared design tokens.
- IndexedDB via Dexie: persistent structured local survey records and photo blobs.
- Service worker/PWA support: cached application shell and offline use after first successful load.
- pdf-lib (or equivalent browser-side library): deterministic PDF report generation.
- Browser-native Blob downloads: CSV export, using explicit UTF-8 and safe quoting.
- Vitest: calculations, validation, persistence mapping and export tests.

## Core modules
- `surveys`: survey setup, instrument and verification records, zone/origin definitions, review status.
- `readings`: individual readings, repeats, bar data, reliability, interference and linked defects.
- `defects`: cracks/settlement observations, dimensions, photos and follow-up.
- `assessment`: pure functions for threshold, difference, flags, statistics and unresolved review items.
- `exports`: versioned PDF and CSV mapping, with units and metadata.
- `storage`: IndexedDB access, schema migrations, backup/import.
- `ui`: reusable form controls, navigation, review cards and confirmation dialogs.

## Data model
- Survey `id` -> many Zones, Readings, Defects and Photos.
- Reading links to Survey, Zone and optionally Defect; Defect links to Survey and Zone.
- UUIDs for internal identifiers; human-readable IDs for site references.
- Store raw measured values separately from derived results; recompute derived values from validated inputs.
- Use ISO timestamps internally; display UK dates and mm units.
- Include schema/export version, created/updated timestamps and survey status.

## Data and reporting safeguards
- Autosave after each completed field or record edit; show saved/error state.
- Never erase a record without confirmation; provide JSON backup/import for disaster recovery in addition to PDF/CSV.
- JSON restore offers two explicit modes: merge upserts matching IDs and preserves records not present in the backup; replace clears all local survey data and restores the validated backup atomically. Replace requires confirmation. Unsupported versions, invalid records, duplicate IDs and broken relationships reject the entire restore with a record path; no rows are silently skipped.
- Backup schema versions are validated independently of IndexedDB migrations. Legacy versions are accepted only with their historically available collections and documented defaults (for example, pre-Quick surveys default to detailed mode).
- CSV: one file per record type, stable columns, escape delimiters/quotes/newlines and mitigate spreadsheet formula injection.
- PDF: title and scope, asset/drawing, instrument checks, zones, all readings, defects/photo references, summary, limitations, hold points and engineer review. Page breaks and long tables must be tested.
- Flag incomplete pre/post verification and unreliable readings; do not convert screening flags into engineering acceptance.
- Limit/compress photos deliberately and warn about storage quota; local browser storage is not a guaranteed archival system.

## Deployment and future growth
1. Develop locally with user-space Node.js tools; do not require global installs or admin rights.
2. Test on Android/iOS browsers and offline mode before site use.
3. Deploy static build to an approved HTTPS host, ideally via repository-based CI. The GitHub Pages workflow derives `VITE_BASE_PATH` from the Pages base path; local builds default to `/`. Set the repository's Pages source to **GitHub Actions** and adjust the workflow branch if the default branch is not `main`.
4. Add Supabase or another approved hosted backend only if cross-device sync, authentication or team access becomes necessary. Keep storage behind a small interface to make migration easier.

## Known constraints
No sync or central backup in MVP; uninstalling the PWA, clearing site data or losing the device can destroy unexported records. Offline availability depends on the app having been loaded and cached previously. Browser photo capture and downloads vary by device.
