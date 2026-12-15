import {
  CoverReading,
  Defect,
  DefectPhoto,
  EngineeringReviewEntry,
  InstrumentVerification,
  Survey,
  SurveyZone,
} from '../types/survey';
import {
  evaluateSurveyReview,
  SurveyReviewSummary,
} from './reviewAssessment';
import {
  defectRepository,
  engineeringReviewRepository,
  photoRepository,
  readingRepository,
  surveyRepository,
  verificationRepository,
  zoneRepository,
} from './surveyRepository';

export interface SurveyExportBundle {
  survey: Survey;
  zones: SurveyZone[];
  readings: CoverReading[];
  defects: Defect[];
  photos: DefectPhoto[];
  verification: InstrumentVerification;
  reviews: EngineeringReviewEntry[];
  reviewSummary: SurveyReviewSummary;
  generatedAtIso: string;
  reportReference: string;
}

export function sanitiseFileSlug(raw: string, fallback = 'survey'): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function buildReportReference(
  survey: Pick<Survey, 'id' | 'testReference' | 'assetId'>,
  generatedAtIso: string
): string {
  const base =
    survey.testReference.trim() ||
    survey.assetId.trim() ||
    survey.id.slice(0, 8).toUpperCase();
  const compactBase = base
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const dateStamp = generatedAtIso.slice(0, 10).replace(/-/g, '');
  return `CMS-RPT-${compactBase || 'SURVEY'}-${dateStamp}`;
}

export function buildExportBundle(params: {
  survey: Survey;
  zones: SurveyZone[];
  readings: CoverReading[];
  defects: Defect[];
  photos: DefectPhoto[];
  verification: InstrumentVerification;
  reviews: EngineeringReviewEntry[];
  generatedAtIso?: string;
  referenceDateIso?: string;
}): SurveyExportBundle {
  const generatedAtIso = params.generatedAtIso ?? new Date().toISOString();
  const reviewSummary = evaluateSurveyReview({
    survey: params.survey,
    verification: params.verification,
    zones: params.zones,
    readings: params.readings,
    defects: params.defects,
    photos: params.photos,
    reviews: params.reviews,
    referenceDateIso: params.referenceDateIso ?? generatedAtIso.slice(0, 10),
  });

  return {
    survey: params.survey,
    zones: params.zones,
    readings: params.readings,
    defects: params.defects,
    photos: params.photos,
    verification: params.verification,
    reviews: params.reviews,
    reviewSummary,
    generatedAtIso,
    reportReference: buildReportReference(params.survey, generatedAtIso),
  };
}

/**
 * Loads all persisted survey records from IndexedDB without modifying survey or review status.
 */
export async function loadSurveyExportBundle(
  surveyId: string,
  generatedAtIso?: string
): Promise<SurveyExportBundle> {
  const [survey, zones, readings, defects, photos, verification, reviews] =
    await Promise.all([
      surveyRepository.getById(surveyId),
      zoneRepository.listBySurvey(surveyId),
      readingRepository.listBySurvey(surveyId),
      defectRepository.listBySurvey(surveyId),
      photoRepository.listBySurvey(surveyId),
      verificationRepository.getOrDefault(surveyId),
      engineeringReviewRepository.listBySurvey(surveyId),
    ]);

  if (!survey) {
    throw new Error('Survey record could not be found in local storage.');
  }

  return buildExportBundle({
    survey,
    zones,
    readings,
    defects,
    photos,
    verification,
    reviews,
    generatedAtIso,
  });
}
