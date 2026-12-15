# Style Guide | Murphy Cover Survey

## Design direction
A practical Murphy-branded engineering field application, based on the supplied Murphy logo and hand shear vane worksheet. Translate the worksheet's strong section headers, restrained grey field labels and clear data hierarchy into a mobile-first interface. Do not recreate its dense spreadsheet grid on a phone.

## Brand palette
- Murphy dark green `#225A40`: primary navigation, section headings and primary buttons (sampled from the worksheet).
- Murphy lime `#8EC63F`: small accents, active indicators and selected states (worksheet reference).
- Dark text `#222222`; white `#FFFFFF` for cards and green headers.
- Field label grey `#BFBFBF`; lighter surface `#F2F2F2`; subtle border `#D5D9D5`.
- Status colours: amber `#9A5B00` for caution, red `#B42318` for engineer review, dark green for confirmed actions. Never rely on colour alone.
- Colours are working UI tokens derived from the reference worksheet, not a verified corporate brand specification. Verify with Murphy's official brand guidelines if available.

## Logo use
- Use the supplied Murphy logo asset, not recreated text, in the application header and PDF report cover/header.
- Preserve aspect ratio, original colours, legibility and clear space; do not stretch, recolour or place over busy imagery.
- The logo's tagline must remain readable; on small screens use a compact header with enough width or a separately approved compact logo variant.

## Typography and layout
- Arial or system sans-serif; 16px body text on mobile, bold labels and clear section headings.
- One-column mobile forms; optional two-column layout on larger screens.
- White form surfaces, pale-grey labels, thin borders, generous spacing and restrained corners (4-6px).
- Use worksheet-like green section bands: `PROJECT INFORMATION`, `SURVEY INFORMATION`, `INSTRUMENT CHECKS`, `COVER READINGS`, `DEFECT LOG`, `ENGINEERING REVIEW`.
- Avoid decorative gradients, large shadows, excessive icons and unnecessary animations.

## Mobile interaction
- Compact branded header with asset ID, draft status and save/offline indicator.
- Bottom navigation: Setup, Readings, Defects, Review, Export.
- Large `Add reading` action; minimum 44 x 44px touch targets.
- Show each reading as a compact card with location, bar ID, cover (mm), repeat (mm) and screening flag; edit to reveal further fields.
- Numeric keyboard for measurements; display `mm` next to inputs; keep field labels visible.
- Prefer short forms, sensible defaults for non-measurement metadata, autosave and clear validation.

## Engineering language and reporting
- Use UK English, dates `DD/MM/YYYY`, and explicit units.
- Match workbook field names where practical: `Project Name`, `Test Reference`, `Location/Section`, `Tested By`, `Checked By` adapted to survey context.
- Use `Below screening threshold - engineer review required`, not `Fail`; `At/above screening threshold`, not `Pass`.
- Distinguish `Not assessed`, `Questionable` and `Unreliable`; flag verification hold points prominently.
- PDF reports should echo the worksheet: Murphy logo, green title/section bands, grey label cells, white data areas, clear tables, document reference/version, page numbers and review fields.

## Accessibility and consistency
- Maintain readable contrast, visible keyboard focus, persistent labels and text alongside status colours.
- Use the same tokens, field labels, button hierarchy and validation states throughout.
- Prioritise daylight legibility, fast site entry and accurate transcription over visual novelty.

## Reference and assumptions
- Reference: supplied Murphy logo and `FRM_HandShearVane_V1.0_20251022.xlsx` (green `#225A40`, lime `#8EC63F`, grey `#BFBFBF`, Arial 11 in worksheet).
- This is an application design interpretation of the provided materials, not a claim of official Murphy digital brand standards.
