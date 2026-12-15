import {
  DefectFollowUpStatus,
  DefectType,
  EngineeringReviewOutcome,
  OverReinforcementStatus,
  SurveyMode,
  VerificationCheckStatus,
} from '../types/survey';

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = (Math.random() * 16) | 0;
    const val = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatUkDate(isoDateOrTimestamp: string | null | undefined): string {
  if (!isoDateOrTimestamp) return '—';
  const datePart = isoDateOrTimestamp.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = new Date(isoDateOrTimestamp);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatUkDateTime(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return '—';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return '—';
  const dateStr = parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeStr = parsed.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${dateStr} ${timeStr}`;
}

export function normaliseSurveyMode(mode: unknown): SurveyMode {
  return mode === 'quick' ? 'quick' : 'detailed';
}

export function formatSurveyModeLabel(mode?: SurveyMode | null): string {
  return mode === 'quick' ? 'Quick Cover Survey' : 'Detailed Investigation';
}

export function formatSurveyStatusLabel(status: string): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'review_pending':
      return 'Pending review';
    case 'ready_for_review':
      return 'Ready for Review';
    case 'further_investigation_required':
      return 'Further Investigation Required';
    case 'reviewed':
      return 'Reviewed';
    default:
      return 'Draft';
  }
}

export function formatDefectTypeLabel(type: DefectType): string {
  switch (type) {
    case 'crack':
      return 'Crack';
    case 'settlement':
      return 'Settlement';
    case 'spalling':
      return 'Spalling';
    case 'surface_defect':
      return 'Surface Defect';
    case 'other':
      return 'Other';
  }
}

export function formatOverReinforcementLabel(status: OverReinforcementStatus): string {
  switch (status) {
    case 'yes':
      return 'Yes';
    case 'no':
      return 'No';
    case 'unknown':
      return 'Unknown';
  }
}

export function formatDefectFollowUpStatusLabel(status: DefectFollowUpStatus): string {
  switch (status) {
    case 'open':
      return 'Open';
    case 'monitoring':
      return 'Monitoring';
    case 'further_investigation':
      return 'Further investigation';
    case 'closed':
      return 'Closed';
  }
}

export function formatVerificationCheckStatusLabel(
  status: VerificationCheckStatus
): string {
  switch (status) {
    case 'satisfactory':
      return 'Satisfactory';
    case 'unsatisfactory':
      return 'Unsatisfactory';
    case 'not_completed':
      return 'Not Completed';
  }
}

export function formatEngineeringReviewOutcomeLabel(
  outcome: EngineeringReviewOutcome
): string {
  switch (outcome) {
    case 'draft':
      return 'Draft';
    case 'ready_for_review':
      return 'Ready for Review';
    case 'further_investigation_required':
      return 'Further Investigation Required';
    case 'reviewed':
      return 'Reviewed';
  }
}
