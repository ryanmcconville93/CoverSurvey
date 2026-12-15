import 'fake-indexeddb/auto';
import fs from 'fs';
import path from 'path';
import { strFromU8, unzipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import {
  buildCsvZipArchive,
  formatCsvCell,
  sanitiseCsvFormulaInjection,
} from '../csvExport';
import { generateSurveyPdfReport, sanitisePdfText } from '../pdfReport';
import { loadSurveyExportBundle } from '../surveyExportData';
import {
  defectRepository,
  engineeringReviewRepository,
  photoRepository,
  readingRepository,
  surveyRepository,
  verificationRepository,
  zoneRepository,
} from '../surveyRepository';

const MURPHY_LOGO_BYTES = fs.readFileSync(
  path.resolve(process.cwd(), 'public/assets/aistudio/murphy-logo_3e4a2712.png')
);

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('CSV escaping and formula injection protection', () => {
  it('neutralises dangerous spreadsheet formula prefixes on strings while preserving negative numbers', () => {
    expect(sanitiseCsvFormulaInjection('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitiseCsvFormulaInjection('+cmd|calc')).toBe("'+cmd|calc");
    expect(sanitiseCsvFormulaInjection('-2+3')).toBe("'-2+3");
    expect(sanitiseCsvFormulaInjection('@SUM(1,2)')).toBe("'@SUM(1,2)");
    expect(sanitiseCsvFormulaInjection('\t=1+1')).toBe("'\t=1+1");
    expect(sanitiseCsvFormulaInjection(' =1+1')).toBe("' =1+1");
    expect(sanitiseCsvFormulaInjection('Normal note')).toBe('Normal note');

    // Negative coordinate numeric values remain numeric
    expect(formatCsvCell(-150)).toBe('-150');
    expect(formatCsvCell(42.5)).toBe('42.5');
    expect(formatCsvCell(null)).toBe('');

    // Commas, quotes, and newlines are properly quoted per RFC 4180
    expect(formatCsvCell('Crack, "diagonal"\nzone A')).toBe(
      '"Crack, ""diagonal""\nzone A"'
    );
  });
});

describe('Offline CSV ZIP archive and Murphy PDF export parity', () => {
  it('exports all 6 Excel-safe CSVs in a ZIP and preserves relationships, UK dates, and accuracy without mutating status', async () => {
    const survey = await surveyRepository.create({
      projectName: 'Substation Concrete Base',
      testReference: 'CMS-005',
      assetId: 'Base B1',
      locationSection: 'North Plinth',
      surveyDate: '2026-12-10',
      testedBy: 'R. Technician',
      checkedBy: 'S. Reviewer',
      surveyedFace: 'Top face',
      barArrangement: 'T16 @ 150 c/c',
      nominalCoverMm: 50,
      permittedNegativeDeviationMm: 10,
      notes: '=HYPERLINK("http://evil.example","check")',
    });

    const [zoneA, zoneB] = await zoneRepository.listBySurvey(survey.id);

    const r1 = await readingRepository.create(survey.id, {
      zoneId: zoneA.id,
      barId: 'H1',
      barDirection: 'Horizontal',
      xCoordMm: -150,
      yCoordMm: 200,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 35, // below threshold (40 mm)
      repeatCoverMm: 37,
      reliability: 'reliable',
      interferenceNotes: 'Near corner tie wire, check',
    });

    const r2 = await readingRepository.create(survey.id, {
      zoneId: zoneB.id,
      barId: 'V1',
      barDirection: 'Vertical',
      xCoordMm: 300,
      yCoordMm: 400,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 46,
      repeatCoverMm: 46,
      reliability: 'reliable',
      interferenceNotes: '',
    });

    const r3 = await readingRepository.create(survey.id, {
      zoneId: zoneB.id,
      barId: 'V2',
      barDirection: 'Vertical',
      xCoordMm: 350,
      yCoordMm: 400,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 20, // unreliable -> excluded from assessed stats
      repeatCoverMm: null,
      reliability: 'unreliable',
      interferenceNotes: 'Steel plate adjacent',
    });

    const defect = await defectRepository.create(survey.id, {
      defectType: 'crack',
      zoneId: zoneA.id,
      xCoordMm: -140,
      yCoordMm: 205,
      description: 'Diagonal crack over H1 bar',
      crackWidthMm: 0.4,
      crackLengthMm: 520,
      crackOrientation: 'Diagonal',
      overReinforcement: 'yes',
      settlementObservations: '',
      recommendedFollowUp: 'Breakout verification',
      followUpStatus: 'further_investigation',
      linkedReadingIds: [r1.id],
    });

    await photoRepository.addPhoto(survey.id, defect.id, {
      blob: new Blob([MURPHY_LOGO_BYTES], { type: 'image/png' }),
      mimeType: 'image/png',
      width: 350,
      height: 121,
      sizeBytes: MURPHY_LOGO_BYTES.byteLength,
      caption: 'Crack overview',
    });

    await verificationRepository.upsert(survey.id, {
      manufacturer: 'Proceq',
      model: 'Profometer 630 AI',
      serialNumber: 'PF-8899',
      calibrationReference: 'CAL-2026',
      calibrationExpiryDate: '2026-12-01', // expired before survey date
      calibrationNotes: 'Overdue calibration',
      verificationBlockRef: 'BLK-40',
      preSurveyCheck: {
        status: 'satisfactory',
        date: '2026-12-10',
        time: '08:15',
        result: '40 mm on 40 mm block',
        observations: 'OK',
      },
      postSurveyCheck: {
        status: 'not_completed',
        date: '',
        time: '',
        result: '',
        observations: '',
      },
    });

    await engineeringReviewRepository.create(survey.id, {
      reviewerName: 'S. Reviewer',
      reviewDate: '2026-12-11',
      outcome: 'reviewed',
      comments: 'Initial review',
      followUpActions: '',
    });

    // Mutate a reading AFTER review to force outdated review flag
    await readingRepository.update(r2.id, { primaryCoverMm: 48 });

    const bundle = await loadSurveyExportBundle(
      survey.id,
      '2026-12-14T10:30:00.000Z'
    );
    expect(bundle.reviewSummary.isLatestReviewStale).toBe(true);
    expect(bundle.reviewSummary.thresholdMm).toBe(40);
    // Reliable assessed stats only include r1 (35) and r2 (48), NOT r3 (20 unreliable)
    expect(bundle.reviewSummary.readingSummary.minAssessedCoverMm).toBe(35);
    expect(bundle.reviewSummary.readingSummary.maxAssessedCoverMm).toBe(48);
    expect(bundle.reviewSummary.readingSummary.meanAssessedCoverMm).toBe(41.5);

    const { zipBytes, artifacts } = buildCsvZipArchive(bundle);
    expect(artifacts).toHaveLength(6);

    const unzipped = unzipSync(zipBytes);
    expect(Object.keys(unzipped)).toHaveLength(6);

    expect(artifacts[0].content.startsWith('\uFEFF')).toBe(true);
    const rawSurveyBytes = unzipped[artifacts[0].filename];
    expect(Array.from(rawSurveyBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const surveyCsv = strFromU8(rawSurveyBytes);
    expect(surveyCsv).toContain('10/12/2026');
    expect(surveyCsv).toContain("'=HYPERLINK");
    expect(surveyCsv).toContain('41.5'); // mean assessed cover

    const readingsCsv = strFromU8(unzipped[artifacts[2].filename]);
    expect(readingsCsv).toContain('R001');
    expect(readingsCsv).toContain(',-150,'); // signed negative number preserved
    expect(readingsCsv).toContain('Below threshold');
    expect(readingsCsv).toContain('D001'); // linked defect ref
    expect(readingsCsv).toContain(r3.id);

    const defectsCsv = strFromU8(unzipped[artifacts[3].filename]);
    expect(defectsCsv).toContain('D001');
    expect(defectsCsv).toContain('P001');
    expect(defectsCsv).toContain('R001');

    const reviewsCsv = strFromU8(unzipped[artifacts[5].filename]);
    expect(reviewsCsv).toContain('REV-001');
    expect(reviewsCsv).toContain('Yes'); // data_changed_since_review

    // Export did NOT alter survey status or review history
    const surveyAfterExport = await surveyRepository.getById(survey.id);
    expect(surveyAfterExport?.status).toBe('reviewed');
    expect(await engineeringReviewRepository.listBySurvey(survey.id)).toHaveLength(
      1
    );
  });

  it('generates multi-page Murphy A4 PDFs with photos, incomplete drafts, and missing/corrupt photo fallback', async () => {
    const survey = await surveyRepository.create({
      projectName: 'Long Multi-Page Viaduct Pier',
      testReference: 'CMS-LONG',
      assetId: 'Pier P14',
      surveyDate: '2026-12-14',
      testedBy: 'Inspector',
      nominalCoverMm: 50,
      permittedNegativeDeviationMm: 10,
      notes: 'Unicode test: ≤ 40 mm, ≥ 30 mm, −5 mm offset → check',
    });
    const [zoneA] = await zoneRepository.listBySurvey(survey.id);

    // Create 45 readings to force multi-page table breaks and repeated headers
    for (let i = 1; i <= 45; i += 1) {
      await readingRepository.create(survey.id, {
        zoneId: zoneA.id,
        barId: `B${i}`,
        barDirection: i % 2 === 0 ? 'Horizontal' : 'Vertical',
        xCoordMm: i * 100,
        yCoordMm: 150,
        assumedBarDiameterMm: 16,
        primaryCoverMm: i % 5 === 0 ? 36 : 46,
        repeatCoverMm: i % 5 === 0 ? 38 : null,
        reliability: i === 45 ? 'questionable' : 'reliable',
        interferenceNotes: i === 1 ? 'Tie wire interference noted' : '',
      });
    }

    const defect = await defectRepository.create(survey.id, {
      defectType: 'spalling',
      zoneId: zoneA.id,
      xCoordMm: 500,
      yCoordMm: 150,
      description: 'Minor spalling at soffit arris',
      crackWidthMm: null,
      crackLengthMm: null,
      crackOrientation: '',
      overReinforcement: 'yes',
      settlementObservations: '',
      recommendedFollowUp: 'Patch repair review',
      followUpStatus: 'open',
      linkedReadingIds: [],
    });

    // 1 valid PNG photo + 1 corrupt/unreadable photo blob to test graceful fallback
    await photoRepository.addPhoto(survey.id, defect.id, {
      blob: new Blob([MURPHY_LOGO_BYTES], { type: 'image/png' }),
      mimeType: 'image/png',
      width: 350,
      height: 121,
      sizeBytes: MURPHY_LOGO_BYTES.byteLength,
      caption: 'Valid site photo',
    });
    await photoRepository.addPhoto(survey.id, defect.id, {
      blob: new Blob([new Uint8Array([0, 1, 2, 3])], { type: 'image/jpeg' }),
      mimeType: 'image/jpeg',
      width: 100,
      height: 100,
      sizeBytes: 4,
      caption: 'Corrupted photo test',
    });

    // Incomplete draft (no verification, no review) still generates valid multi-page PDF
    const bundle = await loadSurveyExportBundle(
      survey.id,
      '2026-12-14T11:00:00.000Z'
    );
    const pdfResult = await generateSurveyPdfReport(bundle, {
      logoPngBytes: MURPHY_LOGO_BYTES,
    });

    expect(pdfResult.pageCount).toBeGreaterThanOrEqual(2);
    expect(pdfResult.pdfBytes.byteLength).toBeGreaterThan(2000);
    expect(pdfResult.filename).toContain('cms-long-cover-survey-report');

    const loadedPdf = await PDFDocument.load(pdfResult.pdfBytes);
    expect(loadedPdf.getPageCount()).toBe(pdfResult.pageCount);

    // Ensure survey remains draft after export
    expect((await surveyRepository.getById(survey.id))?.status).toBe('draft');

    // Sanitiser converts non-WinAnsi symbols safely
    expect(sanitisePdfText('≤ 40 ≥ 30 − 5 → ok 😀')).toBe('<= 40 >= 30 - 5 -> ok ??');
  });

  it('exports streamlined Quick Cover Survey CSVs (3 tables) and Quick Survey A4 PDF without zones, defects, or review history', async () => {
    const quickSurvey = await surveyRepository.create({
      surveyMode: 'quick',
      projectName: 'Quick Gantry Check',
      testReference: 'QCS-101',
      assetId: 'Gantry Base G1',
      locationSection: 'North Pier',
      surveyDate: '2026-12-14',
      testedBy: 'J. Operator',
      drawingReference: 'DRG-Q-01',
      nominalCoverMm: 50,
      permittedNegativeDeviationMm: 10,
      notes: 'Routine quick cover check',
    });

    await readingRepository.create(quickSurvey.id, {
      zoneId: null,
      locationRef: 'Pier Face East',
      barId: 'B1',
      barDirection: 'Vertical',
      xCoordMm: null,
      yCoordMm: null,
      assumedBarDiameterMm: 16,
      primaryCoverMm: 35,
      repeatCoverMm: 36,
      reliability: 'reliable',
      interferenceNotes: 'Low cover at starter bar',
    });

    await verificationRepository.upsert(quickSurvey.id, {
      manufacturer: 'Proceq',
      model: 'Profometer 630 AI',
      serialNumber: 'PF-100',
      calibrationReference: 'CAL-Q-1',
      calibrationExpiryDate: '2027-05-01',
      calibrationNotes: '',
      verificationBlockRef: 'BLK-40',
      preSurveyCheck: {
        status: 'satisfactory',
        date: '2026-12-14',
        time: '09:00',
        result: '40 mm on 40 mm block',
        observations: 'Verified',
      },
      postSurveyCheck: {
        status: 'satisfactory',
        date: '2026-12-14',
        time: '10:00',
        result: '40 mm on 40 mm block',
        observations: 'No drift',
      },
    });

    const bundle = await loadSurveyExportBundle(
      quickSurvey.id,
      '2026-12-14T10:30:00.000Z'
    );
    const { zipBytes, artifacts } = buildCsvZipArchive(bundle);
    expect(artifacts.map((a) => a.id)).toEqual([
      'survey',
      'readings',
      'verification',
    ]);

    const unzipped = unzipSync(zipBytes);
    expect(Object.keys(unzipped)).toHaveLength(3);

    const surveyCsv = strFromU8(unzipped[artifacts[0].filename]);
    expect(surveyCsv).toContain('Quick Cover Survey');

    const readingsCsv = strFromU8(unzipped[artifacts[1].filename]);
    expect(readingsCsv).toContain('location_ref');
    expect(readingsCsv).toContain('Pier Face East');
    expect(readingsCsv).not.toContain('linked_defect_refs');

    const pdfResult = await generateSurveyPdfReport(bundle, {
      logoPngBytes: MURPHY_LOGO_BYTES,
    });
    expect(pdfResult.pageCount).toBeGreaterThanOrEqual(1);
    const loadedPdf = await PDFDocument.load(pdfResult.pdfBytes);
    expect(loadedPdf.getPageCount()).toBe(pdfResult.pageCount);
  });
});
