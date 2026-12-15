import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Eye,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CoverReading,
  Defect,
  DefectFollowUpStatus,
  DefectInput,
  DefectPhoto,
  DefectType,
  OverReinforcementStatus,
  SurveyZone,
} from '../types/survey';
import {
  formatDefectFollowUpStatusLabel,
  formatDefectTypeLabel,
  generateUuid,
} from '../utils/formatting';
import {
  CompressedPhotoResult,
  compressImageFile,
  formatBytes,
  getStorageQuotaStatus,
  StorageQuotaStatus,
} from '../utils/imageCompression';
import {
  DefectFieldErrors,
  parseNonNegativeMm,
  parseSignedFiniteMm,
  validateDefectRaw,
} from '../utils/validation';
import { ConfirmDialog } from './ConfirmDialog';
import { WorksheetField, WorksheetSection } from './WorksheetPrimitives';

export interface StagedPhotoDraft {
  tempId: string;
  compressed: CompressedPhotoResult;
  caption: string;
  previewUrl: string;
}

interface DefectFormPanelProps {
  zones: SurveyZone[];
  readings: CoverReading[];
  nextDefectRef: string;
  editingDefect: Defect | null;
  existingPhotos: DefectPhoto[];
  defaultZoneId: string;
  onSaveDefect: (
    input: DefectInput,
    stagedPhotos: StagedPhotoDraft[],
    editingId: string | null
  ) => Promise<void>;
  onAddPhotoToExistingDefect: (
    defectId: string,
    compressed: CompressedPhotoResult,
    caption: string
  ) => Promise<void>;
  onUpdatePhotoCaption: (photoId: string, caption: string) => Promise<void>;
  onDeleteSavedPhoto: (photoId: string) => Promise<void>;
  onViewPhoto: (photo: DefectPhoto) => void;
  onCancel: () => void;
}

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none';

const DEFECT_TYPES: DefectType[] = [
  'crack',
  'settlement',
  'spalling',
  'surface_defect',
  'other',
];

const OVER_REINFORCEMENT_OPTIONS: ReadonlyArray<{
  value: OverReinforcementStatus;
  label: string;
}> = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: 'unknown', label: 'Unknown' },
];

const FOLLOW_UP_STATUS_OPTIONS: DefectFollowUpStatus[] = [
  'open',
  'monitoring',
  'further_investigation',
  'closed',
];

const SavedPhotoThumb: React.FC<{
  photo: DefectPhoto;
  onView: () => void;
  onCaptionCommit: (caption: string) => Promise<void>;
  onRequestDelete: () => void;
}> = ({ photo, onView, onCaptionCommit, onRequestDelete }) => {
  const [url, setUrl] = useState<string>('');
  const [caption, setCaption] = useState(photo.caption);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(photo.blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [photo.blob]);

  useEffect(() => {
    setCaption(photo.caption);
  }, [photo.caption]);

  return (
    <div className="flex flex-col gap-2 rounded-[4px] border border-[#D5D9D5] bg-white p-2.5 sm:flex-row sm:items-center">
      <button
        type="button"
        onClick={onView}
        className="relative h-24 w-full shrink-0 overflow-hidden rounded-[3px] border border-[#D5D9D5] bg-[#1B1E1C] sm:h-20 sm:w-28"
        aria-label={`View photograph ${photo.photoRef}`}
      >
        {url ? (
          <img
            src={url}
            alt={photo.caption || photo.photoRef}
            className="h-full w-full object-cover"
          />
        ) : null}
      </button>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[#222222] tabular-nums">
            {photo.photoRef}
          </span>
          <span className="text-[#4A544F] tabular-nums">
            {formatBytes(photo.sizeBytes)}
          </span>
        </div>
        <input
          type="text"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          onBlur={() => {
            if (caption.trim() !== photo.caption) {
              void onCaptionCommit(caption);
            }
          }}
          placeholder="Add photo caption…"
          aria-label={`Caption for ${photo.photoRef}`}
          className="min-h-[40px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-2.5 py-1 text-sm text-[#222222] placeholder:text-[#6B726E]"
        />
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onView}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#BFBFBF] bg-white px-2.5 text-xs font-semibold text-[#222222] hover:bg-[#E9ECE9]"
          aria-label={`View ${photo.photoRef}`}
        >
          <Eye className="h-4 w-4 text-[#225A40]" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onRequestDelete}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#D5D9D5] bg-white px-2.5 text-[#B42318] hover:bg-[#FEF2F2]"
          aria-label={`Delete ${photo.photoRef}`}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export const DefectFormPanel: React.FC<DefectFormPanelProps> = ({
  zones,
  readings,
  nextDefectRef,
  editingDefect,
  existingPhotos,
  defaultZoneId,
  onSaveDefect,
  onAddPhotoToExistingDefect,
  onUpdatePhotoCaption,
  onDeleteSavedPhoto,
  onViewPhoto,
  onCancel,
}) => {
  const [defectType, setDefectType] = useState<DefectType>(
    editingDefect?.defectType ?? 'crack'
  );
  const [zoneId, setZoneId] = useState<string>(
    editingDefect?.zoneId ?? defaultZoneId
  );
  const [xCoordRaw, setXCoordRaw] = useState<string>(
    editingDefect?.xCoordMm !== null && editingDefect?.xCoordMm !== undefined
      ? String(editingDefect.xCoordMm)
      : ''
  );
  const [yCoordRaw, setYCoordRaw] = useState<string>(
    editingDefect?.yCoordMm !== null && editingDefect?.yCoordMm !== undefined
      ? String(editingDefect.yCoordMm)
      : ''
  );
  const [description, setDescription] = useState<string>(
    editingDefect?.description ?? ''
  );
  const [crackWidthRaw, setCrackWidthRaw] = useState<string>(
    editingDefect?.crackWidthMm !== null && editingDefect?.crackWidthMm !== undefined
      ? String(editingDefect.crackWidthMm)
      : ''
  );
  const [crackLengthRaw, setCrackLengthRaw] = useState<string>(
    editingDefect?.crackLengthMm !== null && editingDefect?.crackLengthMm !== undefined
      ? String(editingDefect.crackLengthMm)
      : ''
  );
  const [crackOrientation, setCrackOrientation] = useState<string>(
    editingDefect?.crackOrientation ?? ''
  );
  const [overReinforcement, setOverReinforcement] = useState<OverReinforcementStatus>(
    editingDefect?.overReinforcement ?? 'unknown'
  );
  const [settlementObservations, setSettlementObservations] = useState<string>(
    editingDefect?.settlementObservations ?? ''
  );
  const [recommendedFollowUp, setRecommendedFollowUp] = useState<string>(
    editingDefect?.recommendedFollowUp ?? ''
  );
  const [followUpStatus, setFollowUpStatus] = useState<DefectFollowUpStatus>(
    editingDefect?.followUpStatus ?? 'open'
  );
  const [linkedReadingIds, setLinkedReadingIds] = useState<string[]>(
    editingDefect?.linkedReadingIds ?? []
  );

  const [stagedPhotos, setStagedPhotos] = useState<StagedPhotoDraft[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [quotaStatus, setQuotaStatus] = useState<StorageQuotaStatus | null>(null);
  const [pendingDeletePhoto, setPendingDeletePhoto] = useState<DefectPhoto | null>(null);

  const [errors, setErrors] = useState<DefectFieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const stagedRef = useRef<StagedPhotoDraft[]>([]);
  stagedRef.current = stagedPhotos;

  useEffect(() => {
    void getStorageQuotaStatus().then(setQuotaStatus);
    return () => {
      for (const item of stagedRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (!zones.some((z) => z.id === zoneId) && zones.length > 0) {
      setZoneId(zones[0].id);
    }
  }, [zones, zoneId]);

  const zoneMap = React.useMemo(() => {
    const map: Record<string, SurveyZone> = {};
    for (const z of zones) map[z.id] = z;
    return map;
  }, [zones]);

  const toggleLinkedReading = (readingId: string) => {
    setLinkedReadingIds((prev) =>
      prev.includes(readingId)
        ? prev.filter((id) => id !== readingId)
        : [...prev, readingId]
    );
  };

  const handleFilesSelected = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    setPhotoError(null);
    setIsProcessingPhoto(true);
    try {
      for (const file of files) {
        const compressed = await compressImageFile(file);
        if (editingDefect) {
          await onAddPhotoToExistingDefect(editingDefect.id, compressed, '');
        } else {
          const previewUrl = URL.createObjectURL(compressed.blob);
          setStagedPhotos((prev) => [
            ...prev,
            {
              tempId: generateUuid(),
              compressed,
              caption: '',
              previewUrl,
            },
          ]);
        }
      }
      const nextQuota = await getStorageQuotaStatus();
      setQuotaStatus(nextQuota);
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'Unable to process and save the selected photograph.'
      );
    } finally {
      setIsProcessingPhoto(false);
    }
  };

  const removeStagedPhoto = (tempId: string) => {
    setStagedPhotos((prev) => {
      const target = prev.find((p) => p.tempId === tempId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.tempId !== tempId);
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError(null);

    const validationErrors = validateDefectRaw({
      zoneId,
      defectType,
      xCoordRaw,
      yCoordRaw,
      description,
      crackWidthRaw,
      crackLengthRaw,
      overReinforcement,
      followUpStatus,
    });
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    const xVal = parseSignedFiniteMm(xCoordRaw, 'X coordinate').value;
    const yVal = parseSignedFiniteMm(yCoordRaw, 'Y coordinate').value;
    const widthVal =
      defectType === 'crack'
        ? parseNonNegativeMm(crackWidthRaw, 'Crack width').value
        : null;
    const lengthVal =
      defectType === 'crack'
        ? parseNonNegativeMm(crackLengthRaw, 'Crack length').value
        : null;

    const payload: DefectInput = {
      defectType,
      zoneId,
      xCoordMm: xVal,
      yCoordMm: yVal,
      description,
      crackWidthMm: widthVal,
      crackLengthMm: lengthVal,
      crackOrientation: defectType === 'crack' ? crackOrientation : '',
      overReinforcement,
      settlementObservations:
        defectType === 'settlement' ? settlementObservations : '',
      recommendedFollowUp,
      followUpStatus,
      linkedReadingIds,
    };

    setIsSaving(true);
    try {
      await onSaveDefect(
        payload,
        stagedPhotos,
        editingDefect ? editingDefect.id : null
      );
      for (const item of stagedPhotos) {
        URL.revokeObjectURL(item.previewUrl);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to save defect record.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const selectedZone = zoneMap[zoneId];
  const displayRef = editingDefect ? editingDefect.defectRef : nextDefectRef;

  return (
    <WorksheetSection
      title={
        editingDefect
          ? `EDIT DEFECT · ${editingDefect.defectRef}`
          : `LOG DEFECT · ${nextDefectRef}`
      }
      subtitle="Factual field observations and measurement links"
    >
      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        noValidate
        className="space-y-4"
      >
        {submitError ? (
          <div
            role="alert"
            className="rounded-[4px] border border-[#B42318] bg-white p-3 text-sm font-semibold text-[#B42318]"
          >
            {submitError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <WorksheetField id="defect-ref" label="Defect Reference">
            <input
              id="defect-ref"
              type="text"
              readOnly
              value={displayRef}
              className="min-h-[44px] w-full rounded-[4px] border border-[#D5D9D5] bg-[#F2F2F2] px-3 py-2 text-base font-bold text-[#222222] tabular-nums"
            />
          </WorksheetField>

          <WorksheetField
            id="defect-zone"
            label="Survey Zone"
            required={true}
            hint={
              selectedZone?.coordinateOrigin
                ? `Origin: ${selectedZone.coordinateOrigin}`
                : undefined
            }
            error={errors.zoneId}
          >
            <select
              id="defect-zone"
              value={zoneId}
              onChange={(e) => {
                setZoneId(e.target.value);
                setErrors((prev) => ({ ...prev, zoneId: undefined }));
              }}
              className={INPUT_CLASS}
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.code} — {z.name}
                </option>
              ))}
            </select>
          </WorksheetField>
        </div>

        {/* Defect Type selector */}
        <div>
          <span className="mb-1.5 block rounded-[3px] border border-[#D5D9D5] bg-[#E9ECE9] px-2.5 py-1.5 text-sm font-bold text-[#222222]">
            Defect Type <span className="text-[#B42318]">*</span>
          </span>
          <div
            role="radiogroup"
            aria-label="Defect type"
            className="grid grid-cols-2 gap-2 sm:grid-cols-5"
          >
            {DEFECT_TYPES.map((typeOption) => {
              const selected = defectType === typeOption;
              return (
                <button
                  key={typeOption}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setDefectType(typeOption)}
                  className={`min-h-[44px] rounded-[4px] border px-2.5 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                    selected
                      ? 'border-[#225A40] bg-[#225A40] text-white'
                      : 'border-[#BFBFBF] bg-white text-[#222222] hover:bg-[#F2F2F2]'
                  }`}
                >
                  {formatDefectTypeLabel(typeOption)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Coordinates */}
        <div className="grid grid-cols-2 gap-3">
          <WorksheetField
            id="defect-x"
            label="X Coord"
            unit="mm"
            error={errors.xCoordMm}
          >
            <div className="flex items-stretch">
              <input
                id="defect-x"
                type="text"
                inputMode="decimal"
                value={xCoordRaw}
                onChange={(e) => {
                  setXCoordRaw(e.target.value);
                  setErrors((prev) => ({ ...prev, xCoordMm: undefined }));
                }}
                placeholder="0"
                className={`${INPUT_CLASS} rounded-r-none border-r-0 tabular-nums`}
              />
              <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-2.5 text-xs font-bold text-[#222222]">
                mm
              </span>
            </div>
          </WorksheetField>

          <WorksheetField
            id="defect-y"
            label="Y Coord"
            unit="mm"
            error={errors.yCoordMm}
          >
            <div className="flex items-stretch">
              <input
                id="defect-y"
                type="text"
                inputMode="decimal"
                value={yCoordRaw}
                onChange={(e) => {
                  setYCoordRaw(e.target.value);
                  setErrors((prev) => ({ ...prev, yCoordMm: undefined }));
                }}
                placeholder="0"
                className={`${INPUT_CLASS} rounded-r-none border-r-0 tabular-nums`}
              />
              <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-2.5 text-xs font-bold text-[#222222]">
                mm
              </span>
            </div>
          </WorksheetField>
        </div>

        {/* Conditional Fields: Crack */}
        {defectType === 'crack' ? (
          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3.5">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-[#225A40]">
              Crack Measurements
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <WorksheetField
                id="crack-width"
                label="Crack Width"
                unit="mm"
                error={errors.crackWidthMm}
              >
                <div className="flex items-stretch">
                  <input
                    id="crack-width"
                    type="text"
                    inputMode="decimal"
                    value={crackWidthRaw}
                    onChange={(e) => {
                      setCrackWidthRaw(e.target.value);
                      setErrors((prev) => ({ ...prev, crackWidthMm: undefined }));
                    }}
                    placeholder="e.g. 0.4"
                    className={`${INPUT_CLASS} rounded-r-none border-r-0 tabular-nums`}
                  />
                  <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-2.5 text-xs font-bold text-[#222222]">
                    mm
                  </span>
                </div>
              </WorksheetField>

              <WorksheetField
                id="crack-length"
                label="Crack Length"
                unit="mm"
                error={errors.crackLengthMm}
              >
                <div className="flex items-stretch">
                  <input
                    id="crack-length"
                    type="text"
                    inputMode="decimal"
                    value={crackLengthRaw}
                    onChange={(e) => {
                      setCrackLengthRaw(e.target.value);
                      setErrors((prev) => ({ ...prev, crackLengthMm: undefined }));
                    }}
                    placeholder="e.g. 650"
                    className={`${INPUT_CLASS} rounded-r-none border-r-0 tabular-nums`}
                  />
                  <span className="inline-flex min-h-[44px] items-center rounded-r-[4px] border border-[#BFBFBF] bg-[#E9ECE9] px-2.5 text-xs font-bold text-[#222222]">
                    mm
                  </span>
                </div>
              </WorksheetField>

              <WorksheetField id="crack-orientation" label="Orientation">
                <input
                  id="crack-orientation"
                  type="text"
                  list="crack-orientation-options"
                  value={crackOrientation}
                  onChange={(e) => setCrackOrientation(e.target.value)}
                  placeholder="e.g. Diagonal, Longitudinal"
                  className={INPUT_CLASS}
                />
                <datalist id="crack-orientation-options">
                  <option value="Longitudinal" />
                  <option value="Transverse" />
                  <option value="Diagonal" />
                  <option value="Horizontal" />
                  <option value="Vertical" />
                  <option value="Map / Pattern" />
                </datalist>
              </WorksheetField>
            </div>
          </div>
        ) : null}

        {/* Conditional Fields: Settlement */}
        {defectType === 'settlement' ? (
          <WorksheetField
            id="settlement-observations"
            label="Settlement / Profile Observations"
            hint="Record differential step/drop in mm, hogging/sagging profile, or joint opening."
          >
            <textarea
              id="settlement-observations"
              rows={2}
              value={settlementObservations}
              onChange={(e) => setSettlementObservations(e.target.value)}
              placeholder="e.g. 12 mm vertical step across west plinth edge over 1.8 m length…"
              className="w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none"
            />
          </WorksheetField>
        ) : null}

        {/* Over Reinforcement */}
        <div>
          <span className="mb-1.5 block rounded-[3px] border border-[#D5D9D5] bg-[#E9ECE9] px-2.5 py-1.5 text-sm font-bold text-[#222222]">
            Over Reinforcement
          </span>
          <div
            role="radiogroup"
            aria-label="Over reinforcement"
            className="grid grid-cols-3 gap-2"
          >
            {OVER_REINFORCEMENT_OPTIONS.map((opt) => {
              const selected = overReinforcement === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setOverReinforcement(opt.value)}
                  className={`min-h-[44px] rounded-[4px] border px-2 py-2 text-sm font-semibold transition-colors ${
                    selected
                      ? 'border-[#225A40] bg-[#225A40] text-white'
                      : 'border-[#BFBFBF] bg-white text-[#222222] hover:bg-[#F2F2F2]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Description & Observations */}
        <WorksheetField
          id="defect-description"
          label="Description & Observations"
          required={true}
          error={errors.description}
        >
          <textarea
            id="defect-description"
            rows={3}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setErrors((prev) => ({ ...prev, description: undefined }));
            }}
            placeholder="Describe location, condition, staining, moisture, or spalled concrete…"
            aria-invalid={Boolean(errors.description)}
            className="w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none"
          />
        </WorksheetField>

        {/* Follow-up & Status */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <WorksheetField id="defect-followup" label="Recommended Follow-up">
            <input
              id="defect-followup"
              type="text"
              value={recommendedFollowUp}
              onChange={(e) => setRecommendedFollowUp(e.target.value)}
              placeholder="e.g. Structural engineer inspection / monitor crack gauge"
              className={INPUT_CLASS}
            />
          </WorksheetField>

          <WorksheetField id="defect-status" label="Follow-up Status">
            <select
              id="defect-status"
              value={followUpStatus}
              onChange={(e) =>
                setFollowUpStatus(e.target.value as DefectFollowUpStatus)
              }
              className={INPUT_CLASS}
            >
              {FOLLOW_UP_STATUS_OPTIONS.map((statusOption) => (
                <option key={statusOption} value={statusOption}>
                  {formatDefectFollowUpStatusLabel(statusOption)}
                </option>
              ))}
            </select>
          </WorksheetField>
        </div>

        {/* Link Cover Readings */}
        <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-bold text-[#222222]">
              Linked Cover Readings ({linkedReadingIds.length} selected)
            </h3>
            <span className="text-xs text-[#4A544F]">
              Link adjacent or over-defect measurements from this survey
            </span>
          </div>

          {readings.length === 0 ? (
            <p className="mt-2 text-xs text-[#4A544F]">
              No cover readings recorded in this survey yet. You can link readings
              after recording them in the Readings tab.
            </p>
          ) : (
            <div className="mt-2.5 grid max-h-56 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
              {readings.map((r) => {
                const checked = linkedReadingIds.includes(r.id);
                const rZone = r.zoneId ? zoneMap[r.zoneId] : undefined;
                return (
                  <label
                    key={r.id}
                    className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[4px] border px-3 py-2 text-xs transition-colors ${
                      checked
                        ? 'border-[#225A40] bg-[#F2F6F3] text-[#222222]'
                        : 'border-[#D5D9D5] bg-white text-[#222222] hover:bg-[#F2F2F2]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLinkedReading(r.id)}
                      className="h-5 w-5 accent-[#225A40]"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      <strong className="tabular-nums">{r.readingRef}</strong>
                      {rZone ? ` · Zone ${rZone.code}` : ''}
                      {` · ${r.primaryCoverMm} mm`}
                      {r.barId ? ` · ${r.barId}` : ''}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Site Photographs */}
        <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#222222]">
                Site Photographs (
                {editingDefect ? existingPhotos.length : stagedPhotos.length})
              </h3>
              <p className="text-xs text-[#4A544F]">
                Automatically compressed and stored locally in IndexedDB.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isProcessingPhoto}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] bg-[#225A40] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#194430] disabled:opacity-60"
              >
                <Camera className="h-4 w-4 text-[#8EC63F]" aria-hidden="true" />
                <span>Take photo</span>
              </button>
              <button
                type="button"
                disabled={isProcessingPhoto}
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-white px-3.5 py-2 text-xs font-semibold text-[#222222] hover:bg-[#E9ECE9] disabled:opacity-60"
              >
                <Upload className="h-4 w-4 text-[#225A40]" aria-hidden="true" />
                <span>Upload image</span>
              </button>

              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  void handleFilesSelected(e);
                }}
                className="hidden"
                aria-label="Capture site photograph with camera"
              />
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  void handleFilesSelected(e);
                }}
                className="hidden"
                aria-label="Upload site photographs"
              />
            </div>
          </div>

          {quotaStatus?.isNearLimit ? (
            <div className="mt-2.5 flex items-start gap-2 rounded-[4px] border border-[#9A5B00] bg-white p-2.5 text-xs text-[#9A5B00]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Browser local storage is {quotaStatus.percentUsed}% full (
                {formatBytes(quotaStatus.usageBytes)} of{' '}
                {formatBytes(quotaStatus.quotaBytes)}). Export a JSON backup regularly.
              </span>
            </div>
          ) : null}

          {isProcessingPhoto ? (
            <p className="mt-2.5 text-xs font-semibold text-[#225A40]">
              Compressing and saving photograph…
            </p>
          ) : null}

          {photoError ? (
            <div
              role="alert"
              className="mt-2.5 rounded-[4px] border border-[#B42318] bg-white px-3 py-2 text-xs font-semibold text-[#B42318]"
            >
              {photoError}
            </div>
          ) : null}

          {/* Staged photos (new defect) */}
          {!editingDefect && stagedPhotos.length > 0 ? (
            <div className="mt-3 space-y-2">
              {stagedPhotos.map((item, idx) => (
                <div
                  key={item.tempId}
                  className="flex flex-col gap-2 rounded-[4px] border border-[#D5D9D5] bg-white p-2.5 sm:flex-row sm:items-center"
                >
                  <img
                    src={item.previewUrl}
                    alt={`Staged site photograph ${idx + 1}`}
                    className="h-24 w-full shrink-0 rounded-[3px] border border-[#D5D9D5] object-cover sm:h-20 sm:w-28"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between text-xs text-[#4A544F] tabular-nums">
                      <span className="font-bold text-[#222222]">
                        Photo #{idx + 1} (pending save)
                      </span>
                      <span>
                        {item.compressed.width}×{item.compressed.height} ·{' '}
                        {formatBytes(item.compressed.sizeBytes)}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={item.caption}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStagedPhotos((prev) =>
                          prev.map((p) =>
                            p.tempId === item.tempId ? { ...p, caption: val } : p
                          )
                        );
                      }}
                      placeholder="Add photo caption…"
                      className="min-h-[40px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-2.5 py-1 text-sm text-[#222222]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeStagedPhoto(item.tempId)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#D5D9D5] bg-white px-2.5 text-[#B42318] hover:bg-[#FEF2F2]"
                    aria-label={`Remove staged photo ${idx + 1}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {/* Existing saved photos (editing defect) */}
          {editingDefect && existingPhotos.length > 0 ? (
            <div className="mt-3 space-y-2">
              {existingPhotos.map((photo) => (
                <SavedPhotoThumb
                  key={photo.id}
                  photo={photo}
                  onView={() => onViewPhoto(photo)}
                  onCaptionCommit={(newCaption) =>
                    onUpdatePhotoCaption(photo.id, newCaption)
                  }
                  onRequestDelete={() => setPendingDeletePhoto(photo)}
                />
              ))}
            </div>
          ) : null}
        </div>

        {/* Form Actions */}
        <div className="flex flex-col gap-2.5 border-t border-[#D5D9D5] pt-3 sm:flex-row sm:items-center">
          <button
            type="submit"
            disabled={isSaving || isProcessingPhoto}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430] disabled:opacity-60"
          >
            <Save className="h-4 w-4 text-[#8EC63F]" aria-hidden="true" />
            <span>{editingDefect ? 'Save changes' : 'Save defect'}</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-white px-4 py-2 text-sm font-semibold text-[#222222] transition-colors hover:bg-[#E9ECE9]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={Boolean(pendingDeletePhoto)}
        title="Delete photograph?"
        message={
          pendingDeletePhoto
            ? `Permanently delete ${pendingDeletePhoto.photoRef} from this defect?`
            : ''
        }
        confirmLabel="Delete photo"
        cancelLabel="Keep photo"
        destructive={true}
        onConfirm={() => {
          const target = pendingDeletePhoto;
          setPendingDeletePhoto(null);
          if (target) {
            void onDeleteSavedPhoto(target.id);
          }
        }}
        onCancel={() => setPendingDeletePhoto(null)}
      />
    </WorksheetSection>
  );
};
