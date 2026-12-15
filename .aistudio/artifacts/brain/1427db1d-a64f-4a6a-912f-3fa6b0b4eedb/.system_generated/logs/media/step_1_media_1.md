# Product Brief | Cover Survey

## Purpose
Mobile-first web application for recording electromagnetic reinforcement cover surveys on construction sites and exporting traceable PDF reports and CSV data. Digitises the supplied targeted survey procedure and site workbook; supports engineering review rather than making structural acceptance decisions.

## Users and context
- Primary: materials engineer or technician using a phone at a concrete structure.
- Secondary: structural engineer reviewing findings and exported reports.
- First use case: targeted survey of a precast concrete base affected by cracking and settlement; design for reuse across assets and projects.

## MVP workflow
1. Create/open survey: project, asset/base ID, pour, date, operator, face, drawing/revision, nominal cover, permitted negative deviation, bar arrangement, surface condition, approver and notes.
2. Record instrument make/model, serial, verification block, pre-use result and post-use result. Clearly show pre-use hold point; do not present quantitative assessments as valid without satisfactory verification and sufficient reinforcement information.
3. Define face, origin and zones (A cracking, B settlement, C reference, D additional); capture X/Y coordinates in mm.
4. Add cover reading: unique ID, zone, bar direction/ID, assumed diameter, cover and repeat cover (mm), crack link, surface condition, photo reference, reliability and interference comments. Allow questionable/unreliable records without treating them as accepted results.
5. Add defect: unique ID, type, location, width/length, orientation, over-bar status, settlement/profile, photo and follow-up.
6. Review results and outstanding checks; capture engineer review/disposition and further-investigation status.
7. Export a readable PDF report and separate CSV files for survey metadata, cover readings and defects. Preserve units, identifiers and raw readings.

## Calculations and controls
- Screening threshold (mm) = nominal cover - permitted negative deviation; calculate only when both values are supplied and valid.
- Repeat difference = absolute difference between cover and repeat cover; never silently average inconsistent measurements.
- Flag individual readings below threshold for review; otherwise show at/above threshold, or not assessed when threshold is missing.
- Summary: count of numeric cover readings, minimum, maximum, mean, below-threshold count and not-assessed count. Clearly distinguish all numeric readings from reliable/assessable readings.
- Missing checks, unreliable readings, possible inadequate cover and significant defect concerns must be prominent review items, not automated pass/fail decisions.

## Acceptance criteria
- Usable with one hand on a typical smartphone, with large controls and minimal typing.
- Works offline after initial load; drafts survive refresh/restart on the same device.
- Records can be edited and deleted with confirmation; no arbitrary 200-row limit.
- PDF and CSV export work offline and agree with the on-screen records.
- Incomplete survey remains clearly marked draft; exports show limitations and review status.
- Users can recover a survey via an export/backup mechanism before clearing browser data.

## Out of scope for MVP
Automatic Bluetooth covermeter integration, CAD/drawing overlay, multi-user collaboration, cloud sync, formal digital signatures, automatic structural approval and compliance certification.

## Assumptions to validate
- Manual transcription from the covermeter, not live instrument connection.
- Single operator/device initially; browser-local data is not shared between devices.
- Phone camera may be used for photos, with explicit consent and local storage limits.
- Survey procedure is a draft and requires technical approval before use as controlled site instruction.
