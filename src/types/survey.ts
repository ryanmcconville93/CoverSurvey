export type EngineeringReviewOutcome =
  | 'draft'
  | 'ready_for_review'
  | 'further_investigation_required'
  | 'reviewed';

export type SurveyMode = 'quick' | 'detailed';

export type SurveyStatus = 'draft' | 'review_pending' | EngineeringReviewOutcome;

export type WorkspaceTab = 'setup' | 'readings' | 'defects' | 'review' | 'export';

export type SaveIndicatorState = 'idle' | 'saving' | 'saved' | 'error';

export type ReadingReliability = 'reliable' | 'questionable' | 'unreliable';

export type ScreeningAssessmentStatus =
  | 'below_threshold'
  | 'at_or_above_threshold'
  | 'not_assessed';

export type DefectType =
  | 'crack'
  | 'settlement'
  | 'spalling'
  | 'surface_defect'
  | 'other';

export type OverReinforcementStatus = 'yes' | 'no' | 'unknown';

export type DefectFollowUpStatus =
  | 'open'
  | 'monitoring'
  | 'further_investigation'
  | 'closed';

export type VerificationCheckStatus =
  | 'not_completed'
  | 'satisfactory'
  | 'unsatisfactory';

export interface Survey {
  id: string;
  schemaVersion: number;
  surveyMode: SurveyMode;
  status: SurveyStatus;

  // Project Information
  projectName: string;
  testReference: string;
  assetId: string;
  locationSection: string;
  pourReference: string;
  drawingReference: string;

  // Survey Information
  surveyDate: string; // ISO YYYY-MM-DD
  testedBy: string;
  checkedBy: string;
  surveyedFace: string;
  surfaceCondition: string;
  barArrangement: string;

  // Cover Parameters (raw inputs only)
  nominalCoverMm: number | null;
  permittedNegativeDeviationMm: number | null;
  notes: string;

  // Timestamps (ISO 8601)
  createdAt: string;
  updatedAt: string;
}

export type SurveyDraftInput = Omit<
  Survey,
  'id' | 'schemaVersion' | 'createdAt' | 'updatedAt'
>;

export interface SurveyZone {
  id: string;
  surveyId: string;
  code: string;
  name: string;
  description: string;
  surveyedFace: string;
  coordinateOrigin: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type SurveyZoneInput = Omit<
  SurveyZone,
  'id' | 'surveyId' | 'sortOrder' | 'createdAt' | 'updatedAt'
>;

export interface CoverReading {
  id: string;
  surveyId: string;
  zoneId: string | null;
  locationRef: string;
  readingRef: string;
  barId: string;
  barDirection: string;
  xCoordMm: number | null;
  yCoordMm: number | null;
  assumedBarDiameterMm: number | null;
  primaryCoverMm: number;
  repeatCoverMm: number | null;
  reliability: ReadingReliability;
  interferenceNotes: string;
  createdAt: string;
  updatedAt: string;
}

export type CoverReadingInput = Omit<
  CoverReading,
  'id' | 'surveyId' | 'readingRef' | 'locationRef' | 'createdAt' | 'updatedAt'
> & {
  locationRef?: string;
};

export interface Defect {
  id: string;
  surveyId: string;
  defectRef: string;
  defectType: DefectType;
  zoneId: string;
  xCoordMm: number | null;
  yCoordMm: number | null;
  description: string;
  crackWidthMm: number | null;
  crackLengthMm: number | null;
  crackOrientation: string;
  overReinforcement: OverReinforcementStatus;
  settlementObservations: string;
  recommendedFollowUp: string;
  followUpStatus: DefectFollowUpStatus;
  linkedReadingIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type DefectInput = Omit<
  Defect,
  'id' | 'surveyId' | 'defectRef' | 'createdAt' | 'updatedAt'
>;

export interface DefectPhoto {
  id: string;
  surveyId: string;
  defectId: string;
  photoRef: string;
  caption: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  blob: Blob;
  createdAt: string;
  updatedAt: string;
}

export interface DefectPhotoBackupItem {
  id: string;
  surveyId: string;
  defectId: string;
  photoRef: string;
  caption: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  dataBase64: string;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationCheckRecord {
  status: VerificationCheckStatus;
  date: string; // ISO YYYY-MM-DD or ''
  time: string; // HH:mm or ''
  result: string;
  observations: string;
}

export interface InstrumentVerification {
  surveyId: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  calibrationReference: string;
  calibrationExpiryDate: string; // ISO YYYY-MM-DD or ''
  calibrationNotes: string;
  verificationBlockRef: string;
  preSurveyCheck: VerificationCheckRecord;
  postSurveyCheck: VerificationCheckRecord;
  updatedAt: string;
}

export type InstrumentVerificationInput = Omit<
  InstrumentVerification,
  'surveyId' | 'updatedAt'
>;

export interface EngineeringReviewEntry {
  id: string;
  surveyId: string;
  reviewRef: string;
  reviewerName: string;
  reviewDate: string; // ISO YYYY-MM-DD
  outcome: EngineeringReviewOutcome;
  comments: string;
  followUpActions: string;
  dataFingerprint: string;
  createdAt: string;
  updatedAt: string;
}

export type EngineeringReviewInput = Omit<
  EngineeringReviewEntry,
  'id' | 'surveyId' | 'reviewRef' | 'dataFingerprint' | 'createdAt' | 'updatedAt'
>;

export type ReviewNavigationTarget =
  | { tab: 'setup'; section?: 'instrument' }
  | { tab: 'review'; section: 'engineering-review' }
  | {
      tab: 'readings';
      statusFilter?: ScreeningAssessmentStatus;
      reliabilityFilter?: ReadingReliability;
      editingReadingId?: string;
    }
  | {
      tab: 'defects';
      statusFilter?: DefectFollowUpStatus;
      editingDefectId?: string;
    };

export interface SurveyBackupPayload {
  backupFormat: 'murphy-cover-survey-backup';
  schemaVersion: number;
  exportedAt: string;
  surveys: Survey[];
  zones?: SurveyZone[];
  readings?: CoverReading[];
  defects?: Defect[];
  photos?: DefectPhotoBackupItem[];
  verifications?: InstrumentVerification[];
  engineeringReviews?: EngineeringReviewEntry[];
}
