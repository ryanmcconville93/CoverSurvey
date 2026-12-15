import {
  PDFDocument,
  PDFFont,
  PDFImage,
  PDFPage,
  rgb,
  RGB,
  StandardFonts,
} from 'pdf-lib';
import {
  formatDefectFollowUpStatusLabel,
  formatDefectTypeLabel,
  formatEngineeringReviewOutcomeLabel,
  formatOverReinforcementLabel,
  formatSurveyModeLabel,
  formatSurveyStatusLabel,
  formatUkDate,
  formatUkDateTime,
  formatVerificationCheckStatusLabel,
  normaliseSurveyMode,
} from '../utils/formatting';
import {
  assessCoverReading,
  formatAssessmentShortLabel,
  formatReliabilityLabel,
} from './assessment';
import { sanitiseFileSlug, SurveyExportBundle } from './surveyExportData';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 36;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;
const MARGIN_BOTTOM = 44;
const CONTINUATION_TOP_Y = A4_HEIGHT - 68;

const COLORS = {
  murphyGreen: rgb(34 / 255, 90 / 255, 64 / 255),
  murphyLime: rgb(142 / 255, 198 / 255, 63 / 255),
  greyLabelBg: rgb(233 / 255, 236 / 255, 233 / 255),
  lightSurface: rgb(250 / 255, 250 / 255, 250 / 255),
  borderGrey: rgb(213 / 255, 217 / 255, 213 / 255),
  darkText: rgb(34 / 255, 34 / 255, 34 / 255),
  mutedText: rgb(74 / 255, 84 / 255, 79 / 255),
  redReview: rgb(180 / 255, 35 / 255, 24 / 255),
  amberCaution: rgb(154 / 255, 91 / 255, 0),
  softRedBg: rgb(254 / 255, 242 / 255, 242 / 255),
  softAmberBg: rgb(255 / 255, 251 / 255, 235 / 255),
  white: rgb(1, 1, 1),
};

const WIN_ANSI_EXTENDED = new Set([
  0x2013, // en dash
  0x2014, // em dash
  0x2018, // left single quote
  0x2019, // right single quote
  0x201c, // left double quote
  0x201d, // right double quote
  0x2022, // bullet
  0x2026, // ellipsis
]);

export function sanitisePdfText(input: string): string {
  const normalized = input
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, '  ')
    .replace(/\u2212/g, '-')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2192/g, '->');

  let out = '';
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    if (
      code === 0x0a ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      WIN_ANSI_EXTENDED.has(code)
    ) {
      out += normalized[i];
    } else {
      out += '?';
    }
  }
  return out;
}

function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const safe = sanitisePdfText(text);
  if (!safe) return [''];
  const paragraphs = safe.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (para.trim() === '') {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      if (!word) continue;
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }

      // Break oversized unbroken tokens safely so table cells never overflow
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        currentLine = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          const nextChunk = chunk + ch;
          if (font.widthOfTextAtSize(nextChunk, fontSize) <= maxWidth) {
            chunk = nextChunk;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        currentLine = chunk;
      }
    }
    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [''];
}

export interface PdfReportOptions {
  logoPngBytes?: Uint8Array | ArrayBuffer | null;
}

export interface PdfReportResult {
  pdfBytes: Uint8Array;
  filename: string;
  pageCount: number;
}

class ReportLayoutEngine {
  readonly doc: PDFDocument;
  readonly fontRegular: PDFFont;
  readonly fontBold: PDFFont;
  readonly bundle: SurveyExportBundle;
  readonly logoImage: PDFImage | null;
  page: PDFPage;
  y: number;

  constructor(params: {
    doc: PDFDocument;
    fontRegular: PDFFont;
    fontBold: PDFFont;
    bundle: SurveyExportBundle;
    logoImage: PDFImage | null;
    firstPage: PDFPage;
  }) {
    this.doc = params.doc;
    this.fontRegular = params.fontRegular;
    this.fontBold = params.fontBold;
    this.bundle = params.bundle;
    this.logoImage = params.logoImage;
    this.page = params.firstPage;
    this.y = A4_HEIGHT - 36;
  }

  drawFirstPageHeader(): void {
    const headerHeight = 62;
    const headerTop = A4_HEIGHT - 24;
    const headerBottom = headerTop - headerHeight;

    // Murphy dark green header bar + lime accent line
    this.page.drawRectangle({
      x: MARGIN_X,
      y: headerBottom,
      width: CONTENT_WIDTH,
      height: headerHeight,
      color: COLORS.murphyGreen,
    });
    this.page.drawRectangle({
      x: MARGIN_X,
      y: headerBottom - 3,
      width: CONTENT_WIDTH,
      height: 3,
      color: COLORS.murphyLime,
    });

    // Logo frame or fallback brand box
    const logoBoxW = 104;
    const logoBoxH = 38;
    const logoBoxX = MARGIN_X + 12;
    const logoBoxY = headerBottom + (headerHeight - logoBoxH) / 2;
    this.page.drawRectangle({
      x: logoBoxX,
      y: logoBoxY,
      width: logoBoxW,
      height: logoBoxH,
      color: COLORS.white,
    });

    if (this.logoImage) {
      const scaled = this.logoImage.scaleToFit(logoBoxW - 6, logoBoxH - 6);
      this.page.drawImage(this.logoImage, {
        x: logoBoxX + (logoBoxW - scaled.width) / 2,
        y: logoBoxY + (logoBoxH - scaled.height) / 2,
        width: scaled.width,
        height: scaled.height,
      });
    } else {
      this.page.drawText('MURPHY', {
        x: logoBoxX + 18,
        y: logoBoxY + 14,
        size: 14,
        font: this.fontBold,
        color: COLORS.murphyGreen,
      });
    }

    const titleX = logoBoxX + logoBoxW + 14;
    const isQuickMode =
      normaliseSurveyMode(this.bundle.survey.surveyMode) === 'quick';
    this.page.drawText(
      isQuickMode
        ? 'QUICK COVER METER SURVEY REPORT'
        : 'REINFORCEMENT COVER METER SURVEY REPORT',
      {
        x: titleX,
        y: headerBottom + 38,
        size: 12.5,
        font: this.fontBold,
        color: COLORS.white,
      }
    );

    const subtitle = sanitisePdfText(
      `Report Ref: ${this.bundle.reportReference}  |  Generated: ${formatUkDateTime(
        this.bundle.generatedAtIso
      )}`
    );
    this.page.drawText(subtitle, {
      x: titleX,
      y: headerBottom + 23,
      size: 8.5,
      font: this.fontRegular,
      color: COLORS.white,
    });

    const statusLine = sanitisePdfText(
      `${formatSurveyModeLabel(
        normaliseSurveyMode(this.bundle.survey.surveyMode)
      )}  |  Status: ${formatSurveyStatusLabel(
        this.bundle.survey.status
      )}  |  Asset: ${this.bundle.survey.assetId.trim() || 'Not specified'}`
    );
    this.page.drawText(statusLine, {
      x: titleX,
      y: headerBottom + 10,
      size: 8.5,
      font: this.fontBold,
      color: COLORS.murphyLime,
    });

    this.y = headerBottom - 14;
  }

  addContinuationPage(): void {
    const nextPage = this.doc.addPage([A4_WIDTH, A4_HEIGHT]);
    this.page = nextPage;

    const barTop = A4_HEIGHT - 22;
    const barHeight = 28;
    const barBottom = barTop - barHeight;

    nextPage.drawRectangle({
      x: MARGIN_X,
      y: barBottom,
      width: CONTENT_WIDTH,
      height: barHeight,
      color: COLORS.murphyGreen,
    });
    nextPage.drawRectangle({
      x: MARGIN_X,
      y: barBottom - 2,
      width: CONTENT_WIDTH,
      height: 2,
      color: COLORS.murphyLime,
    });

    const isQuickMode =
      normaliseSurveyMode(this.bundle.survey.surveyMode) === 'quick';
    nextPage.drawText(
      isQuickMode
        ? 'MURPHY  |  QUICK COVER SURVEY REPORT'
        : 'MURPHY  |  COVER METER SURVEY REPORT',
      {
        x: MARGIN_X + 10,
        y: barBottom + 10,
        size: 8.5,
        font: this.fontBold,
        color: COLORS.white,
      }
    );

    const rightLabel = sanitisePdfText(
      `${this.bundle.reportReference}  |  ${
        this.bundle.survey.assetId.trim() || 'Survey Record'
      }`
    );
    const rightWidth = this.fontRegular.widthOfTextAtSize(rightLabel, 8);
    nextPage.drawText(rightLabel, {
      x: MARGIN_X + CONTENT_WIDTH - rightWidth - 10,
      y: barBottom + 10,
      size: 8,
      font: this.fontRegular,
      color: COLORS.white,
    });

    this.y = CONTINUATION_TOP_Y;
  }

  ensureSpace(heightNeeded: number, onNewPage?: () => void): void {
    if (this.y - heightNeeded < MARGIN_BOTTOM) {
      this.addContinuationPage();
      if (onNewPage) {
        onNewPage();
      }
    }
  }

  drawSectionBand(title: string, subtitle?: string): void {
    this.ensureSpace(44);
    const bandHeight = 20;
    const bandBottom = this.y - bandHeight;

    this.page.drawRectangle({
      x: MARGIN_X,
      y: bandBottom,
      width: CONTENT_WIDTH,
      height: bandHeight,
      color: COLORS.murphyGreen,
    });
    this.page.drawRectangle({
      x: MARGIN_X,
      y: bandBottom - 2,
      width: CONTENT_WIDTH,
      height: 2,
      color: COLORS.murphyLime,
    });

    this.page.drawText(sanitisePdfText(title), {
      x: MARGIN_X + 8,
      y: bandBottom + 6,
      size: 9.5,
      font: this.fontBold,
      color: COLORS.white,
    });

    if (subtitle) {
      const safeSub = sanitisePdfText(subtitle);
      const subW = this.fontRegular.widthOfTextAtSize(safeSub, 7.5);
      this.page.drawText(safeSub, {
        x: MARGIN_X + CONTENT_WIDTH - subW - 8,
        y: bandBottom + 6.5,
        size: 7.5,
        font: this.fontRegular,
        color: COLORS.white,
      });
    }

    this.y = bandBottom - 8;
  }

  drawKeyValueGrid(
    rows: ReadonlyArray<{
      label: string;
      value: string;
      valueColor?: RGB;
      boldValue?: boolean;
    }>,
    columns: 1 | 2 = 2
  ): void {
    const colWidth = columns === 2 ? CONTENT_WIDTH / 2 : CONTENT_WIDTH;
    const labelWidth = columns === 2 ? 110 : 145;
    const valueWidth = colWidth - labelWidth;
    const fontSize = 8;
    const lineHeight = 10.5;
    const padX = 6;
    const padY = 5;

    const pairs: Array<typeof rows> = [];
    if (columns === 2) {
      for (let i = 0; i < rows.length; i += 2) {
        pairs.push(rows.slice(i, i + 2));
      }
    } else {
      for (const item of rows) {
        pairs.push([item]);
      }
    }

    for (const rowPair of pairs) {
      const cellLayouts = rowPair.map((item) => {
        const labelLines = wrapTextLines(
          item.label,
          this.fontBold,
          fontSize,
          labelWidth - padX * 2
        );
        const valFont = item.boldValue ? this.fontBold : this.fontRegular;
        const valLines = wrapTextLines(
          item.value || '-',
          valFont,
          fontSize,
          valueWidth - padX * 2
        );
        const maxLines = Math.max(labelLines.length, valLines.length);
        return {
          item,
          labelLines,
          valLines,
          valFont,
          height: maxLines * lineHeight + padY * 2,
        };
      });

      const rowHeight = Math.max(...cellLayouts.map((c) => c.height));
      this.ensureSpace(rowHeight + 2);

      const rowBottom = this.y - rowHeight;

      cellLayouts.forEach((cell, idx) => {
        const cellX = MARGIN_X + idx * colWidth;
        // Grey label box
        this.page.drawRectangle({
          x: cellX,
          y: rowBottom,
          width: labelWidth,
          height: rowHeight,
          color: COLORS.greyLabelBg,
          borderColor: COLORS.borderGrey,
          borderWidth: 0.6,
        });
        // White data box
        this.page.drawRectangle({
          x: cellX + labelWidth,
          y: rowBottom,
          width: valueWidth,
          height: rowHeight,
          color: COLORS.white,
          borderColor: COLORS.borderGrey,
          borderWidth: 0.6,
        });

        cell.labelLines.forEach((line, lIdx) => {
          this.page.drawText(line, {
            x: cellX + padX,
            y: this.y - padY - fontSize - lIdx * lineHeight + 1,
            size: fontSize,
            font: this.fontBold,
            color: COLORS.darkText,
          });
        });

        cell.valLines.forEach((line, vIdx) => {
          this.page.drawText(line, {
            x: cellX + labelWidth + padX,
            y: this.y - padY - fontSize - vIdx * lineHeight + 1,
            size: fontSize,
            font: cell.valFont,
            color: cell.item.valueColor ?? COLORS.darkText,
          });
        });
      });

      this.y = rowBottom;
    }

    this.y -= 10;
  }

  drawCalloutBox(params: {
    title: string;
    lines: string[];
    tone: 'red' | 'amber' | 'green' | 'neutral';
  }): void {
    const fontSize = 8;
    const lineHeight = 11;
    const padX = 10;
    const padY = 7;

    const wrappedBody: string[] = [];
    for (const line of params.lines) {
      wrappedBody.push(
        ...wrapTextLines(line, this.fontRegular, fontSize, CONTENT_WIDTH - padX * 2)
      );
    }

    const boxHeight =
      padY * 2 + 12 + wrappedBody.length * lineHeight + (wrappedBody.length > 0 ? 3 : 0);
    this.ensureSpace(boxHeight + 6);

    const boxBottom = this.y - boxHeight;
    const borderColor =
      params.tone === 'red'
        ? COLORS.redReview
        : params.tone === 'amber'
        ? COLORS.amberCaution
        : params.tone === 'green'
        ? COLORS.murphyGreen
        : COLORS.borderGrey;
    const bgColor =
      params.tone === 'red'
        ? COLORS.softRedBg
        : params.tone === 'amber'
        ? COLORS.softAmberBg
        : COLORS.lightSurface;
    const titleColor =
      params.tone === 'red'
        ? COLORS.redReview
        : params.tone === 'amber'
        ? COLORS.amberCaution
        : params.tone === 'green'
        ? COLORS.murphyGreen
        : COLORS.darkText;

    this.page.drawRectangle({
      x: MARGIN_X,
      y: boxBottom,
      width: CONTENT_WIDTH,
      height: boxHeight,
      color: bgColor,
      borderColor,
      borderWidth: 1,
    });

    this.page.drawText(sanitisePdfText(params.title), {
      x: MARGIN_X + padX,
      y: this.y - padY - 9,
      size: 9,
      font: this.fontBold,
      color: titleColor,
    });

    wrappedBody.forEach((line, idx) => {
      this.page.drawText(line, {
        x: MARGIN_X + padX,
        y: this.y - padY - 22 - idx * lineHeight,
        size: fontSize,
        font: this.fontRegular,
        color: COLORS.darkText,
      });
    });

    this.y = boxBottom - 10;
  }

  drawTable(params: {
    columns: ReadonlyArray<{
      header: string;
      width: number;
      align?: 'left' | 'right';
    }>;
    rows: ReadonlyArray<{
      cells: ReadonlyArray<{ text: string; color?: RGB; bold?: boolean }>;
      subNote?: string;
    }>;
    emptyMessage: string;
  }): void {
    const fontSize = 7.5;
    const lineHeight = 9.8;
    const padX = 4.5;
    const padY = 4;

    if (params.rows.length === 0) {
      this.ensureSpace(26);
      const boxBottom = this.y - 22;
      this.page.drawRectangle({
        x: MARGIN_X,
        y: boxBottom,
        width: CONTENT_WIDTH,
        height: 22,
        color: COLORS.lightSurface,
        borderColor: COLORS.borderGrey,
        borderWidth: 0.6,
      });
      this.page.drawText(sanitisePdfText(params.emptyMessage), {
        x: MARGIN_X + 8,
        y: boxBottom + 7.5,
        size: 8,
        font: this.fontRegular,
        color: COLORS.mutedText,
      });
      this.y = boxBottom - 10;
      return;
    }

    const drawHeaderRow = () => {
      const headerHeight = 19;
      const bottom = this.y - headerHeight;
      let cursorX = MARGIN_X;
      for (const col of params.columns) {
        this.page.drawRectangle({
          x: cursorX,
          y: bottom,
          width: col.width,
          height: headerHeight,
          color: COLORS.greyLabelBg,
          borderColor: COLORS.borderGrey,
          borderWidth: 0.6,
        });
        this.page.drawText(sanitisePdfText(col.header), {
          x: cursorX + padX,
          y: bottom + 6,
          size: fontSize,
          font: this.fontBold,
          color: COLORS.darkText,
        });
        cursorX += col.width;
      }
      this.y = bottom;
    };

    this.ensureSpace(44);
    drawHeaderRow();

    for (let rIdx = 0; rIdx < params.rows.length; rIdx += 1) {
      const row = params.rows[rIdx];
      const cellLines = row.cells.map((cell, cIdx) => {
        const col = params.columns[cIdx];
        const cellFont = cell.bold ? this.fontBold : this.fontRegular;
        return {
          cell,
          font: cellFont,
          lines: wrapTextLines(
            cell.text || '-',
            cellFont,
            fontSize,
            col.width - padX * 2
          ),
        };
      });

      const subNoteLines = row.subNote
        ? wrapTextLines(
            row.subNote,
            this.fontRegular,
            7,
            CONTENT_WIDTH - padX * 2
          )
        : [];

      const mainMaxLines = Math.max(...cellLines.map((c) => c.lines.length));
      const mainHeight = mainMaxLines * lineHeight + padY * 2;
      const subHeight =
        subNoteLines.length > 0 ? subNoteLines.length * 9 + 6 : 0;
      const totalRowHeight = mainHeight + subHeight;

      this.ensureSpace(totalRowHeight, drawHeaderRow);

      const mainBottom = this.y - mainHeight;
      const bg = rIdx % 2 === 0 ? COLORS.white : COLORS.lightSurface;
      let cursorX = MARGIN_X;

      cellLines.forEach((cellData, cIdx) => {
        const col = params.columns[cIdx];
        this.page.drawRectangle({
          x: cursorX,
          y: mainBottom,
          width: col.width,
          height: mainHeight,
          color: bg,
          borderColor: COLORS.borderGrey,
          borderWidth: 0.5,
        });

        cellData.lines.forEach((line, lIdx) => {
          let textX = cursorX + padX;
          if (col.align === 'right') {
            const w = cellData.font.widthOfTextAtSize(line, fontSize);
            textX = cursorX + col.width - padX - w;
          }
          this.page.drawText(line, {
            x: textX,
            y: this.y - padY - fontSize - lIdx * lineHeight + 1,
            size: fontSize,
            font: cellData.font,
            color: cellData.cell.color ?? COLORS.darkText,
          });
        });

        cursorX += col.width;
      });

      if (subHeight > 0) {
        const subBottom = mainBottom - subHeight;
        this.page.drawRectangle({
          x: MARGIN_X,
          y: subBottom,
          width: CONTENT_WIDTH,
          height: subHeight,
          color: bg,
          borderColor: COLORS.borderGrey,
          borderWidth: 0.5,
        });
        subNoteLines.forEach((line, sIdx) => {
          this.page.drawText(line, {
            x: MARGIN_X + padX,
            y: mainBottom - 10 - sIdx * 9,
            size: 7,
            font: this.fontRegular,
            color: COLORS.mutedText,
          });
        });
        this.y = subBottom;
      } else {
        this.y = mainBottom;
      }
    }

    this.y -= 10;
  }

  stampAllPageFooters(): void {
    const pages = this.doc.getPages();
    const total = pages.length;
    pages.forEach((pg, index) => {
      const footerY = 24;
      pg.drawLine({
        start: { x: MARGIN_X, y: footerY + 12 },
        end: { x: MARGIN_X + CONTENT_WIDTH, y: footerY + 12 },
        thickness: 0.6,
        color: COLORS.borderGrey,
      });

      const leftText = sanitisePdfText(
        `Murphy Cover Meter Survey App  |  ${this.bundle.reportReference}  |  Engineering screening record (non-compliance decision)`
      );
      pg.drawText(leftText, {
        x: MARGIN_X,
        y: footerY,
        size: 7,
        font: this.fontRegular,
        color: COLORS.mutedText,
      });

      const pageText = `Page ${index + 1} of ${total}`;
      const pageW = this.fontBold.widthOfTextAtSize(pageText, 7.5);
      pg.drawText(pageText, {
        x: MARGIN_X + CONTENT_WIDTH - pageW,
        y: footerY,
        size: 7.5,
        font: this.fontBold,
        color: COLORS.darkText,
      });
    });
  }
}

async function embedPhotoSafely(
  doc: PDFDocument,
  blob: Blob | undefined | null,
  mimeType: string
): Promise<PDFImage | null> {
  if (!blob || blob.size === 0) return null;
  try {
    const buffer = await blob.arrayBuffer();
    if (buffer.byteLength === 0) return null;
    if (mimeType.toLowerCase().includes('png')) {
      return await doc.embedPng(buffer);
    }
    return await doc.embedJpg(buffer);
  } catch {
    return null;
  }
}

export async function generateSurveyPdfReport(
  bundle: SurveyExportBundle,
  options: PdfReportOptions = {}
): Promise<PdfReportResult> {
  const doc = await PDFDocument.create();
  doc.setTitle(
    sanitisePdfText(
      `Murphy Cover Meter Survey Report - ${
        bundle.survey.assetId.trim() || bundle.reportReference
      }`
    )
  );
  doc.setAuthor('Murphy Cover Meter Survey App');
  doc.setSubject('Electromagnetic Reinforcement Cover Meter Survey');

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  let logoImage: PDFImage | null = null;
  if (options.logoPngBytes) {
    try {
      logoImage = await doc.embedPng(options.logoPngBytes);
    } catch {
      logoImage = null;
    }
  }

  const firstPage = doc.addPage([A4_WIDTH, A4_HEIGHT]);
  const layout = new ReportLayoutEngine({
    doc,
    fontRegular,
    fontBold,
    bundle,
    logoImage,
    firstPage,
  });

  layout.drawFirstPageHeader();

  const {
    survey,
    zones,
    readings,
    defects,
    photos,
    verification,
    reviews,
    reviewSummary,
  } = bundle;
  const { verificationEvaluation, readingSummary, thresholdMm } = reviewSummary;

  const isQuickMode = normaliseSurveyMode(survey.surveyMode) === 'quick';
  const modeLabel = formatSurveyModeLabel(normaliseSurveyMode(survey.surveyMode));

  // Top Status, Warnings & Limitations Callout
  const warningLines: string[] = [];
  if (survey.status === 'draft') {
    warningLines.push(
      isQuickMode
        ? '• QUICK SURVEY DRAFT: This quick cover survey record has not undergone formal detailed engineering review.'
        : '• DRAFT STATUS: This survey remains in Draft status and has not completed final engineering review.'
    );
  }
  if (verificationEvaluation.preSurveyHoldPointActive) {
    warningLines.push(
      verificationEvaluation.preSurveyUnsatisfactory
        ? '• PRE-SURVEY HOLD POINT FAILED: Pre-survey verification check was marked Unsatisfactory. Measurements are preserved, but quantitative cover assessments cannot be relied upon.'
        : '• PRE-SURVEY HOLD POINT INCOMPLETE: Pre-survey verification check is not marked Satisfactory. Measurements are preserved, pending instrument verification confirmation.'
    );
  }
  if (verificationEvaluation.postSurveyUnsatisfactory) {
    warningLines.push(
      '• POST-SURVEY CHECK UNSATISFACTORY: Instrument drift or fault indicated during post-survey verification check.'
    );
  } else if (verificationEvaluation.postSurveyNotCompleted) {
    warningLines.push(
      '• POST-SURVEY CHECK NOT COMPLETED: Post-survey verification block check has not been recorded.'
    );
  }
  if (verificationEvaluation.isCalibrationExpired) {
    warningLines.push(
      `• EXPIRED CALIBRATION: Calibration expiry date (${formatUkDate(
        verification.calibrationExpiryDate
      )}) has passed.`
    );
  }
  if (!isQuickMode) {
    if (reviewSummary.isLatestReviewStale && reviewSummary.latestReview) {
      warningLines.push(
        `• OUTDATED ENGINEERING REVIEW: Survey data changed after review ${reviewSummary.latestReview.reviewRef} (${formatUkDate(
          reviewSummary.latestReview.reviewDate
        )}). Re-review is required.`
      );
    } else if (!reviewSummary.latestReview) {
      warningLines.push(
        '• NO ENGINEERING REVIEW RECORDED: An engineer review entry has not yet been logged.'
      );
    }
  }
  if (
    readingSummary.questionableCount > 0 ||
    readingSummary.unreliableCount > 0
  ) {
    warningLines.push(
      `• UNRELIABLE / QUESTIONABLE READINGS: ${readingSummary.unreliableCount} unreliable and ${readingSummary.questionableCount} questionable reading(s) are retained in the log and excluded from assessed statistics.`
    );
  }
  if (readingSummary.belowThresholdCount > 0) {
    warningLines.push(
      `• BELOW-THRESHOLD READINGS: ${readingSummary.belowThresholdCount} reliable reading(s) fell below the ${thresholdMm} mm screening threshold and are flagged for engineering review.`
    );
  }
  warningLines.push(
    '• LIMITATIONS: This report presents raw field measurements and arithmetic screening against user-entered cover parameters. Screening flags support engineering judgement and do not constitute automated structural compliance or approval.'
  );

  const hasCriticalWarning =
    verificationEvaluation.preSurveyHoldPointActive ||
    verificationEvaluation.postSurveyUnsatisfactory ||
    verificationEvaluation.isCalibrationExpired ||
    (!isQuickMode && reviewSummary.isLatestReviewStale) ||
    readingSummary.belowThresholdCount > 0;

  layout.drawCalloutBox({
    title: hasCriticalWarning
      ? 'HOLD POINTS, WARNINGS & ENGINEERING LIMITATIONS'
      : 'SURVEY STATUS & LIMITATIONS',
    lines: warningLines,
    tone: hasCriticalWarning
      ? 'red'
      : survey.status === 'draft'
      ? 'amber'
      : 'green',
  });

  // 1. PROJECT & SURVEY INFORMATION
  layout.drawSectionBand(
    'PROJECT & SURVEY INFORMATION',
    isQuickMode
      ? 'Quick cover survey identification & parameters'
      : 'Asset identification & cover specification'
  );
  layout.drawKeyValueGrid(
    isQuickMode
      ? [
          { label: 'Survey Mode', value: modeLabel, boldValue: true },
          { label: 'Project Name', value: survey.projectName || 'Not set', boldValue: true },
          { label: 'Test Reference', value: survey.testReference || 'Not set', boldValue: true },
          { label: 'Asset / Base ID', value: survey.assetId || 'Not set', boldValue: true },
          { label: 'Location / Section', value: survey.locationSection || '-' },
          { label: 'Drawing Reference', value: survey.drawingReference || '-' },
          { label: 'Survey Date', value: formatUkDate(survey.surveyDate) },
          { label: 'Operator (Tested By)', value: survey.testedBy || 'Not set' },
          {
            label: 'Nominal Cover',
            value:
              survey.nominalCoverMm !== null ? `${survey.nominalCoverMm} mm` : 'Not set',
          },
          {
            label: 'Permitted Neg. Dev.',
            value:
              survey.permittedNegativeDeviationMm !== null
                ? `${survey.permittedNegativeDeviationMm} mm`
                : 'Not set',
          },
          {
            label: 'Screening Threshold',
            value: thresholdMm !== null ? `${thresholdMm} mm` : 'Not set',
            boldValue: true,
            valueColor: thresholdMm !== null ? COLORS.murphyGreen : COLORS.amberCaution,
          },
          {
            label: 'Report Generated',
            value: formatUkDateTime(bundle.generatedAtIso),
          },
        ]
      : [
          { label: 'Survey Mode', value: modeLabel, boldValue: true },
          { label: 'Project Name', value: survey.projectName || 'Not set', boldValue: true },
          { label: 'Test Reference', value: survey.testReference || 'Not set', boldValue: true },
          { label: 'Asset / Base ID', value: survey.assetId || 'Not set', boldValue: true },
          { label: 'Location / Section', value: survey.locationSection || '-' },
          { label: 'Pour Reference', value: survey.pourReference || '-' },
          { label: 'Drawing & Revision', value: survey.drawingReference || '-' },
          { label: 'Survey Date', value: formatUkDate(survey.surveyDate) },
          { label: 'Tested By', value: survey.testedBy || 'Not set' },
          { label: 'Checked By', value: survey.checkedBy || 'Not assigned' },
          { label: 'Surveyed Face', value: survey.surveyedFace || '-' },
          { label: 'Surface Condition', value: survey.surfaceCondition || '-' },
          { label: 'Bar Arrangement', value: survey.barArrangement || 'Not specified' },
          {
            label: 'Nominal Cover',
            value:
              survey.nominalCoverMm !== null ? `${survey.nominalCoverMm} mm` : 'Not set',
          },
          {
            label: 'Permitted Neg. Dev.',
            value:
              survey.permittedNegativeDeviationMm !== null
                ? `${survey.permittedNegativeDeviationMm} mm`
                : 'Not set',
          },
          {
            label: 'Screening Threshold',
            value: thresholdMm !== null ? `${thresholdMm} mm` : 'Not set',
            boldValue: true,
            valueColor: thresholdMm !== null ? COLORS.murphyGreen : COLORS.amberCaution,
          },
          {
            label: 'Report Generated',
            value: formatUkDateTime(bundle.generatedAtIso),
          },
          {
            label: 'Survey Status',
            value: formatSurveyStatusLabel(survey.status),
          },
        ],
    2
  );

  if (survey.notes.trim()) {
    layout.drawKeyValueGrid([{ label: 'Survey Notes', value: survey.notes }], 1);
  }

  // 2. SURVEY ZONES & METHODOLOGY (Detailed Investigation only)
  if (!isQuickMode) {
    layout.drawSectionBand(
      'SURVEY ZONES & COORDINATE ORIGINS',
      `${zones.length} zone${zones.length === 1 ? '' : 's'}`
    );
    const readingCountByZone = new Map<string, number>();
    for (const r of readings) {
      if (!r.zoneId) continue;
      readingCountByZone.set(r.zoneId, (readingCountByZone.get(r.zoneId) ?? 0) + 1);
    }
    const defectCountByZone = new Map<string, number>();
    for (const d of defects) {
      defectCountByZone.set(d.zoneId, (defectCountByZone.get(d.zoneId) ?? 0) + 1);
    }

    layout.drawTable({
      columns: [
        { header: 'Zone', width: 42 },
        { header: 'Zone Name', width: 105 },
        { header: 'Surveyed Face', width: 95 },
        { header: 'Coordinate Origin (mm)', width: 135 },
        { header: 'Description', width: 96.28 },
        { header: 'Counts', width: 50, align: 'right' },
      ],
      rows: zones.map((z) => ({
        cells: [
          { text: z.code, bold: true },
          { text: z.name, bold: true },
          { text: z.surveyedFace || '-' },
          { text: z.coordinateOrigin || 'Not set' },
          { text: z.description || '-' },
          {
            text: `${readingCountByZone.get(z.id) ?? 0}R / ${
              defectCountByZone.get(z.id) ?? 0
            }D`,
          },
        ],
      })),
      emptyMessage: 'No survey zones defined.',
    });
  }

  // 3. INSTRUMENT DETAILS & VERIFICATION CHECKS
  layout.drawSectionBand(
    'INSTRUMENT DETAILS & VERIFICATION CHECKS',
    'Calibration & pre/post verification'
  );
  layout.drawKeyValueGrid(
    [
      { label: 'Manufacturer', value: verification.manufacturer || 'Not entered' },
      { label: 'Model', value: verification.model || 'Not entered' },
      { label: 'Serial Number', value: verification.serialNumber || 'Not entered' },
      {
        label: 'Verification Block',
        value: verification.verificationBlockRef || 'Not entered',
      },
      {
        label: 'Calibration Ref',
        value: verification.calibrationReference || 'Not entered',
      },
      {
        label: 'Calibration Expiry',
        value: verification.calibrationExpiryDate
          ? `${formatUkDate(verification.calibrationExpiryDate)}${
              verificationEvaluation.isCalibrationExpired ? ' (EXPIRED)' : ''
            }`
          : 'Not entered',
        boldValue: verificationEvaluation.isCalibrationExpired,
        valueColor: verificationEvaluation.isCalibrationExpired
          ? COLORS.redReview
          : COLORS.darkText,
      },
      {
        label: 'Pre-Survey Status',
        value: formatVerificationCheckStatusLabel(verification.preSurveyCheck.status),
        boldValue: true,
        valueColor:
          verification.preSurveyCheck.status === 'satisfactory'
            ? COLORS.murphyGreen
            : verification.preSurveyCheck.status === 'unsatisfactory'
            ? COLORS.redReview
            : COLORS.amberCaution,
      },
      {
        label: 'Pre-Survey Date/Time',
        value: verification.preSurveyCheck.date
          ? `${formatUkDate(verification.preSurveyCheck.date)} ${
              verification.preSurveyCheck.time || ''
            }`.trim()
          : 'Not recorded',
      },
      {
        label: 'Pre-Survey Result',
        value: verification.preSurveyCheck.result || 'Not recorded',
      },
      {
        label: 'Pre-Survey Notes',
        value: verification.preSurveyCheck.observations || '-',
      },
      {
        label: 'Post-Survey Status',
        value: formatVerificationCheckStatusLabel(verification.postSurveyCheck.status),
        boldValue: true,
        valueColor:
          verification.postSurveyCheck.status === 'satisfactory'
            ? COLORS.murphyGreen
            : verification.postSurveyCheck.status === 'unsatisfactory'
            ? COLORS.redReview
            : COLORS.amberCaution,
      },
      {
        label: 'Post-Survey Date/Time',
        value: verification.postSurveyCheck.date
          ? `${formatUkDate(verification.postSurveyCheck.date)} ${
              verification.postSurveyCheck.time || ''
            }`.trim()
          : 'Not recorded',
      },
      {
        label: 'Post-Survey Result',
        value: verification.postSurveyCheck.result || 'Not recorded',
      },
      {
        label: 'Post-Survey Notes',
        value: verification.postSurveyCheck.observations || '-',
      },
    ],
    2
  );

  // 4. COVER READINGS & SCREENING RESULTS
  layout.drawSectionBand(
    'COVER READINGS & SCREENING RESULTS',
    `${readings.length} total reading${readings.length === 1 ? '' : 's'}`
  );

  const statsRangeText =
    readingSummary.assessedCount > 0
      ? `Min ${readingSummary.minAssessedCoverMm} mm / Mean ${readingSummary.meanAssessedCoverMm} mm / Max ${readingSummary.maxAssessedCoverMm} mm (${readingSummary.assessedCount} assessed)`
      : readingSummary.reliableCount > 0
      ? `Threshold not set (Reliable range: ${readingSummary.reliableMinCoverMm}-${readingSummary.reliableMaxCoverMm} mm)`
      : 'No reliable readings assessed';

  layout.drawKeyValueGrid(
    [
      {
        label: 'Total Readings',
        value: `${readingSummary.totalCount} (${readingSummary.reliableCount} reliable, ${readingSummary.questionableCount} questionable, ${readingSummary.unreliableCount} unreliable)`,
      },
      {
        label: 'Assessed Statistics',
        value: statsRangeText,
      },
      {
        label: 'Below Threshold',
        value: `${readingSummary.belowThresholdCount} reading(s)`,
        boldValue: readingSummary.belowThresholdCount > 0,
        valueColor:
          readingSummary.belowThresholdCount > 0
            ? COLORS.redReview
            : COLORS.darkText,
      },
      {
        label: 'At/Above & Not Assessed',
        value: `${readingSummary.atOrAboveThresholdCount} at/above  |  ${readingSummary.notAssessedCount} not assessed`,
      },
    ],
    2
  );

  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const linkedDefectsByReadingId = new Map<string, string[]>();
  for (const defect of defects) {
    for (const rid of defect.linkedReadingIds) {
      const list = linkedDefectsByReadingId.get(rid) ?? [];
      list.push(defect.defectRef);
      linkedDefectsByReadingId.set(rid, list);
    }
  }

  layout.drawTable({
    columns: isQuickMode
      ? [
          { header: 'Ref', width: 40 },
          { header: 'Location', width: 76 },
          { header: 'X / Y (mm)', width: 58 },
          { header: 'Bar / Dia', width: 64 },
          { header: 'Cover', width: 44, align: 'right' },
          { header: 'Repeat / Diff', width: 66, align: 'right' },
          { header: 'Reliability', width: 58 },
          { header: 'Screening Result', width: 117.28 },
        ]
      : [
          { header: 'Ref', width: 42 },
          { header: 'Zone', width: 52 },
          { header: 'X / Y (mm)', width: 68 },
          { header: 'Bar / Dia', width: 70 },
          { header: 'Cover', width: 46, align: 'right' },
          { header: 'Repeat / Diff', width: 70, align: 'right' },
          { header: 'Reliability', width: 58 },
          { header: 'Screening Result', width: 117.28 },
        ],
    rows: readings.map((r) => {
      const zone = r.zoneId ? zoneById.get(r.zoneId) : undefined;
      const assessment = assessCoverReading(r, thresholdMm);
      const coords =
        r.xCoordMm !== null || r.yCoordMm !== null
          ? `${r.xCoordMm ?? '-'} / ${r.yCoordMm ?? '-'}`
          : '-';
      const barInfo = [
        r.barId.trim() || '-',
        r.barDirection.trim(),
        r.assumedBarDiameterMm !== null ? `Ø${r.assumedBarDiameterMm}mm` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const repeatText =
        r.repeatCoverMm !== null
          ? `${r.repeatCoverMm} mm (d=${assessment.repeatDifferenceMm ?? 0})`
          : '-';

      const screeningColor =
        assessment.status === 'below_threshold'
          ? COLORS.redReview
          : assessment.status === 'at_or_above_threshold'
          ? COLORS.murphyGreen
          : COLORS.amberCaution;

      let screeningText = formatAssessmentShortLabel(assessment.status);
      if (assessment.status === 'below_threshold') {
        screeningText = 'Below threshold (Review)';
      } else if (assessment.isRawBelowThreshold) {
        screeningText = `Not assessed (Raw < ${thresholdMm}mm)`;
      }

      const linkedRefs = linkedDefectsByReadingId.get(r.id) ?? [];
      const subParts: string[] = [];
      if (!isQuickMode && r.locationRef?.trim()) {
        subParts.push(`Location: ${r.locationRef.trim()}`);
      }
      if (!isQuickMode && linkedRefs.length > 0) {
        subParts.push(`Linked defects: ${linkedRefs.join(', ')}`);
      }
      if (r.interferenceNotes.trim()) {
        subParts.push(`Notes: ${r.interferenceNotes.trim()}`);
      }

      return {
        cells: [
          { text: r.readingRef, bold: true },
          {
            text: isQuickMode
              ? r.locationRef?.trim() || '-'
              : zone
              ? `${zone.code}`
              : '-',
          },
          { text: coords },
          { text: barInfo },
          { text: `${r.primaryCoverMm} mm`, bold: true },
          { text: repeatText },
          {
            text: formatReliabilityLabel(r.reliability),
            color:
              r.reliability === 'unreliable'
                ? COLORS.redReview
                : r.reliability === 'questionable'
                ? COLORS.amberCaution
                : COLORS.darkText,
          },
          {
            text: screeningText,
            bold: assessment.status === 'below_threshold',
            color: screeningColor,
          },
        ],
        subNote: subParts.length > 0 ? subParts.join('  |  ') : undefined,
      };
    }),
    emptyMessage: 'No cover meter readings recorded in this survey.',
  });

  if (!isQuickMode) {
    // 5. DEFECTS, OBSERVATIONS & PHOTOGRAPHS (Detailed Investigation only)
    layout.drawSectionBand(
      'DEFECTS, OBSERVATIONS & PHOTOGRAPHS',
      `${defects.length} defect${defects.length === 1 ? '' : 's'}, ${photos.length} photo${
        photos.length === 1 ? '' : 's'
      }`
    );

    const readingById = new Map(readings.map((r) => [r.id, r]));
    const photosByDefectId = new Map<string, typeof photos>();
    for (const photo of photos) {
      const list = photosByDefectId.get(photo.defectId) ?? [];
      list.push(photo);
      photosByDefectId.set(photo.defectId, list);
    }

    if (defects.length === 0) {
      layout.drawCalloutBox({
        title: 'Defect Register',
        lines: ['No defects or structural distress observations recorded.'],
        tone: 'neutral',
      });
    } else {
      for (const defect of defects) {
        const zone = zoneById.get(defect.zoneId);
        const linkedReadingLabels = defect.linkedReadingIds
          .map((rid) => readingById.get(rid))
          .filter((r): r is NonNullable<typeof r> => Boolean(r))
          .map((r) => `${r.readingRef} (${r.primaryCoverMm} mm)`);

        const defectPhotos = photosByDefectId.get(defect.id) ?? [];

        layout.ensureSpace(70);
        const bannerH = 18;
        const bannerBottom = layout.y - bannerH;
        layout.page.drawRectangle({
          x: MARGIN_X,
          y: bannerBottom,
          width: CONTENT_WIDTH,
          height: bannerH,
          color: COLORS.greyLabelBg,
          borderColor: COLORS.borderGrey,
          borderWidth: 0.7,
        });

        const headerTitle = sanitisePdfText(
          `${defect.defectRef}  |  ${formatDefectTypeLabel(defect.defectType)}  |  Zone ${
            zone ? `${zone.code} (${zone.name})` : '-'
          }`
        );
        layout.page.drawText(headerTitle, {
          x: MARGIN_X + 6,
          y: bannerBottom + 5.5,
          size: 8.5,
          font: fontBold,
          color: COLORS.darkText,
        });

        const statusLabel = sanitisePdfText(
          `Status: ${formatDefectFollowUpStatusLabel(defect.followUpStatus)}`
        );
        const statusColor =
          defect.followUpStatus === 'further_investigation'
            ? COLORS.redReview
            : defect.followUpStatus === 'closed'
            ? COLORS.murphyGreen
            : COLORS.amberCaution;
        const statusW = fontBold.widthOfTextAtSize(statusLabel, 8);
        layout.page.drawText(statusLabel, {
          x: MARGIN_X + CONTENT_WIDTH - statusW - 6,
          y: bannerBottom + 5.5,
          size: 8,
          font: fontBold,
          color: statusColor,
        });

        layout.y = bannerBottom;

        const detailRows: Array<{ label: string; value: string }> = [
          {
            label: 'Coordinates (mm)',
            value:
              defect.xCoordMm !== null || defect.yCoordMm !== null
                ? `X: ${defect.xCoordMm ?? '-'} mm, Y: ${defect.yCoordMm ?? '-'} mm`
                : 'Not set',
          },
          {
            label: 'Over Reinforcement',
            value: formatOverReinforcementLabel(defect.overReinforcement),
          },
        ];

        if (defect.defectType === 'crack') {
          detailRows.push({
            label: 'Crack Dimensions',
            value: `Width: ${defect.crackWidthMm ?? '-'} mm, Length: ${
              defect.crackLengthMm ?? '-'
            } mm${defect.crackOrientation ? ` (${defect.crackOrientation})` : ''}`,
          });
        }
        if (
          defect.defectType === 'settlement' ||
          defect.settlementObservations.trim()
        ) {
          detailRows.push({
            label: 'Settlement / Profile',
            value: defect.settlementObservations || '-',
          });
        }
        detailRows.push({
          label: 'Linked Readings',
          value:
            linkedReadingLabels.length > 0 ? linkedReadingLabels.join(', ') : 'None',
        });

        layout.drawKeyValueGrid(detailRows, 2);

        // Re-tighten spacing slightly for full-width description/follow-up
        layout.y += 10;
        layout.drawKeyValueGrid(
          [
            { label: 'Observations', value: defect.description || '-' },
            {
              label: 'Recommended Follow-up',
              value: defect.recommendedFollowUp || 'None specified',
            },
          ],
          1
        );

        // Photographs for this defect (2 per row)
        if (defectPhotos.length > 0) {
          const photoSlotWidth = (CONTENT_WIDTH - 12) / 2;
          const imageFrameHeight = 118;
          const captionAreaHeight = 26;
          const slotTotalHeight = imageFrameHeight + captionAreaHeight;

          for (let i = 0; i < defectPhotos.length; i += 2) {
            const rowPhotos = defectPhotos.slice(i, i + 2);
            layout.ensureSpace(slotTotalHeight + 8);
            const slotTop = layout.y;
            const slotBottom = slotTop - slotTotalHeight;

            for (let j = 0; j < rowPhotos.length; j += 1) {
              const photo = rowPhotos[j];
              const slotX = MARGIN_X + j * (photoSlotWidth + 12);

              layout.page.drawRectangle({
                x: slotX,
                y: slotBottom,
                width: photoSlotWidth,
                height: slotTotalHeight,
                color: COLORS.white,
                borderColor: COLORS.borderGrey,
                borderWidth: 0.7,
              });

              const embedded = await embedPhotoSafely(
                doc,
                photo.blob,
                photo.mimeType
              );
              const imgBoxX = slotX + 4;
              const imgBoxY = slotBottom + captionAreaHeight + 4;
              const imgBoxW = photoSlotWidth - 8;
              const imgBoxH = imageFrameHeight - 8;

              if (embedded) {
                const scaled = embedded.scaleToFit(imgBoxW, imgBoxH);
                layout.page.drawImage(embedded, {
                  x: imgBoxX + (imgBoxW - scaled.width) / 2,
                  y: imgBoxY + (imgBoxH - scaled.height) / 2,
                  width: scaled.width,
                  height: scaled.height,
                });
              } else {
                layout.page.drawRectangle({
                  x: imgBoxX,
                  y: imgBoxY,
                  width: imgBoxW,
                  height: imgBoxH,
                  color: COLORS.lightSurface,
                  borderColor: COLORS.borderGrey,
                  borderWidth: 0.5,
                });
                layout.page.drawText('Photograph unavailable', {
                  x: imgBoxX + 12,
                  y: imgBoxY + imgBoxH / 2 - 4,
                  size: 8,
                  font: fontRegular,
                  color: COLORS.mutedText,
                });
              }

              const captionText = sanitisePdfText(
                `${photo.photoRef}${photo.caption ? `: ${photo.caption}` : ''}`
              );
              const capLines = wrapTextLines(
                captionText,
                fontBold,
                7.2,
                photoSlotWidth - 10
              ).slice(0, 2);

              capLines.forEach((line, cIdx) => {
                layout.page.drawText(line, {
                  x: slotX + 5,
                  y: slotBottom + captionAreaHeight - 9 - cIdx * 9,
                  size: 7.2,
                  font: cIdx === 0 ? fontBold : fontRegular,
                  color: COLORS.darkText,
                });
              });
            }

            layout.y = slotBottom - 8;
          }
        }

        layout.y -= 4;
      }
    }

    // 6. ENGINEERING REVIEW HISTORY & OUTSTANDING ACTIONS (Detailed Investigation only)
    layout.drawSectionBand(
      'ENGINEERING REVIEW HISTORY & OUTSTANDING ACTIONS',
      `${reviews.length} review entr${reviews.length === 1 ? 'y' : 'ies'}`
    );

    const openFindings = reviewSummary.findings.filter(
      (f) => f.severity === 'high' || f.severity === 'medium'
    );
    if (openFindings.length > 0) {
      layout.drawCalloutBox({
        title: `Outstanding Review & Completeness Actions (${openFindings.length})`,
        lines: openFindings.map(
          (f) => `[${f.severity.toUpperCase()}] ${f.title}: ${f.detail}`
        ),
        tone: openFindings.some((f) => f.severity === 'high') ? 'red' : 'amber',
      });
    }

    layout.drawTable({
      columns: [
        { header: 'Ref', width: 48 },
        { header: 'Date (UK)', width: 58 },
        { header: 'Reviewer', width: 82 },
        { header: 'Outcome', width: 88 },
        { header: 'Data Currency', width: 72 },
        { header: 'Comments & Follow-up Actions', width: 175.28 },
      ],
      rows: reviews.map((rev) => {
        const isStale = rev.dataFingerprint !== reviewSummary.currentFingerprint;
        const combinedNotes = [
          rev.comments.trim() ? `Comments: ${rev.comments.trim()}` : '',
          rev.followUpActions.trim()
            ? `Actions: ${rev.followUpActions.trim()}`
            : '',
        ]
          .filter(Boolean)
          .join('\n');

        return {
          cells: [
            { text: rev.reviewRef, bold: true },
            { text: formatUkDate(rev.reviewDate) },
            { text: rev.reviewerName || '-' },
            {
              text: formatEngineeringReviewOutcomeLabel(rev.outcome),
              bold: true,
              color:
                rev.outcome === 'further_investigation_required'
                  ? COLORS.redReview
                  : rev.outcome === 'reviewed'
                  ? COLORS.murphyGreen
                  : COLORS.amberCaution,
            },
            {
              text: isStale ? 'Outdated (data changed)' : 'Current',
              bold: isStale,
              color: isStale ? COLORS.amberCaution : COLORS.murphyGreen,
            },
            { text: combinedNotes || '-' },
          ],
        };
      }),
      emptyMessage: 'No engineering review entries recorded yet.',
    });
  }

  layout.stampAllPageFooters();

  const pdfBytes = await doc.save();
  const slug = sanitiseFileSlug(
    survey.testReference || survey.assetId || 'cover-survey'
  );
  const dateStamp = bundle.generatedAtIso.slice(0, 10);

  return {
    pdfBytes,
    filename: `${slug}-cover-survey-report-${dateStamp}.pdf`,
    pageCount: doc.getPageCount(),
  };
}
