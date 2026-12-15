import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  defectRepository,
  formatDefectRef,
  photoRepository,
  readingRepository,
  zoneRepository,
} from '../services/surveyRepository';
import {
  CoverReading,
  Defect,
  DefectFollowUpStatus,
  DefectInput,
  DefectPhoto,
  DefectType,
  ReviewNavigationTarget,
  Survey,
  SurveyDraftInput,
  SurveyZone,
} from '../types/survey';
import {
  formatDefectFollowUpStatusLabel,
  formatDefectTypeLabel,
  formatOverReinforcementLabel,
} from '../utils/formatting';
import { CompressedPhotoResult, formatBytes } from '../utils/imageCompression';
import { ConfirmDialog } from './ConfirmDialog';
import { DefectFormPanel, StagedPhotoDraft } from './DefectFormPanel';
import { PhotoViewerModal } from './PhotoViewerModal';
import { WorksheetSection } from './WorksheetPrimitives';

type DefectsNavTarget = Extract<ReviewNavigationTarget, { tab: 'defects' }>;

interface DefectsWorkspaceProps {
  survey: Survey | null;
  draft: SurveyDraftInput;
  ensureSurveyPersisted: () => Promise<string>;
  onSurveyMutated: () => Promise<void>;
  initialTarget?: DefectsNavTarget | null;
  onConsumeTarget?: () => void;
}

const DefectCardPhotoStrip: React.FC<{
  photos: DefectPhoto[];
  onSelectPhoto: (photo: DefectPhoto) => void;
}> = ({ photos, onSelectPhoto }) => {
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const created: Record<string, string> = {};
    for (const p of photos) {
      created[p.id] = URL.createObjectURL(p.blob);
    }
    setUrls(created);
    return () => {
      for (const u of Object.values(created)) {
        URL.revokeObjectURL(u);
      }
    };
  }, [photos]);

  if (photos.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 pt-1">
      {photos.map((photo) => (
        <button
          key={photo.id}
          type="button"
          onClick={() => onSelectPhoto(photo)}
          className="group relative h-14 w-16 overflow-hidden rounded-[3px] border border-[#BFBFBF] bg-[#1B1E1C] focus-visible:outline-[#225A40]"
          aria-label={`View photograph ${photo.photoRef}${
            photo.caption ? `: ${photo.caption}` : ''
          }`}
          title={photo.caption || photo.photoRef}
        >
          {urls[photo.id] ? (
            <img
              src={urls[photo.id]}
              alt={photo.caption || photo.photoRef}
              className="h-full w-full object-cover"
            />
          ) : null}
          <span className="absolute bottom-0 left-0 right-0 bg-black/65 px-1 py-0.5 text-[10px] font-bold text-white tabular-nums">
            {photo.photoRef}
          </span>
        </button>
      ))}
    </div>
  );
};

export const DefectsWorkspace: React.FC<DefectsWorkspaceProps> = ({
  survey,
  draft,
  ensureSurveyPersisted,
  onSurveyMutated,
  initialTarget,
  onConsumeTarget,
}) => {
  const [zones, setZones] = useState<SurveyZone[]>([]);
  const [readings, setReadings] = useState<CoverReading[]>([]);
  const [defects, setDefects] = useState<Defect[]>([]);
  const [photos, setPhotos] = useState<DefectPhoto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [formMode, setFormMode] = useState<
    { open: false } | { open: true; editingDefect: Defect | null }
  >({ open: false });

  const [pendingDeleteDefect, setPendingDeleteDefect] = useState<Defect | null>(null);
  const [viewingPhoto, setViewingPhoto] = useState<{
    photo: DefectPhoto;
    defectRef?: string;
  } | null>(null);
  const [pendingDeletePhotoFromViewer, setPendingDeletePhotoFromViewer] =
    useState<DefectPhoto | null>(null);

  // Filters
  const [typeFilter, setTypeFilter] = useState<'all' | DefectType>('all');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DefectFollowUpStatus>(
    'all'
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const surveyId = survey ? survey.id : await ensureSurveyPersisted();
      const [ensuredZones, loadedReadings, loadedDefects, loadedPhotos] =
        await Promise.all([
          zoneRepository.ensureDefaultsForSurvey(surveyId, draft.surveyedFace),
          readingRepository.listBySurvey(surveyId),
          defectRepository.listBySurvey(surveyId),
          photoRepository.listBySurvey(surveyId),
        ]);
      setZones(ensuredZones);
      setReadings(loadedReadings);
      setDefects(loadedDefects);
      setPhotos(loadedPhotos);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to load defects and photographs from local storage.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [survey?.id, ensureSurveyPersisted, draft.surveyedFace]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (isLoading || !initialTarget) return;
    setTypeFilter('all');
    setZoneFilter('all');
    setStatusFilter(initialTarget.statusFilter ?? 'all');
    if (initialTarget.editingDefectId) {
      const targetDefect = defects.find(
        (d) => d.id === initialTarget.editingDefectId
      );
      if (targetDefect) {
        setFormMode({ open: true, editingDefect: targetDefect });
      }
    }
    onConsumeTarget?.();
  }, [isLoading, initialTarget, defects, onConsumeTarget]);

  const zoneById = useMemo(() => {
    const map: Record<string, SurveyZone> = {};
    for (const z of zones) map[z.id] = z;
    return map;
  }, [zones]);

  const readingById = useMemo(() => {
    const map: Record<string, CoverReading> = {};
    for (const r of readings) map[r.id] = r;
    return map;
  }, [readings]);

  const defectById = useMemo(() => {
    const map: Record<string, Defect> = {};
    for (const d of defects) map[d.id] = d;
    return map;
  }, [defects]);

  const photosByDefectId = useMemo(() => {
    const map: Record<string, DefectPhoto[]> = {};
    for (const p of photos) {
      if (!map[p.defectId]) map[p.defectId] = [];
      map[p.defectId].push(p);
    }
    return map;
  }, [photos]);

  const nextDefectRef = useMemo(() => {
    const maxNum = defects.reduce((max, item) => {
      const m = /^D(\d+)$/i.exec(item.defectRef);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    return formatDefectRef(maxNum + 1);
  }, [defects]);

  const summary = useMemo(() => {
    const byType: Record<DefectType, number> = {
      crack: 0,
      settlement: 0,
      spalling: 0,
      surface_defect: 0,
      other: 0,
    };
    const byStatus: Record<DefectFollowUpStatus, number> = {
      open: 0,
      monitoring: 0,
      further_investigation: 0,
      closed: 0,
    };
    for (const d of defects) {
      byType[d.defectType] += 1;
      byStatus[d.followUpStatus] += 1;
    }
    const totalPhotoBytes = photos.reduce((sum, p) => sum + p.sizeBytes, 0);
    return {
      totalDefects: defects.length,
      totalPhotos: photos.length,
      totalPhotoBytes,
      byType,
      byStatus,
    };
  }, [defects, photos]);

  const filteredDefects = useMemo(() => {
    return defects.filter((d) => {
      if (typeFilter !== 'all' && d.defectType !== typeFilter) return false;
      if (zoneFilter !== 'all' && d.zoneId !== zoneFilter) return false;
      if (statusFilter !== 'all' && d.followUpStatus !== statusFilter) return false;
      return true;
    });
  }, [defects, typeFilter, zoneFilter, statusFilter]);

  const hasActiveFilters =
    typeFilter !== 'all' || zoneFilter !== 'all' || statusFilter !== 'all';

  const handleSaveDefect = async (
    input: DefectInput,
    stagedPhotos: StagedPhotoDraft[],
    editingId: string | null
  ) => {
    const surveyId = survey ? survey.id : await ensureSurveyPersisted();
    if (editingId) {
      const updated = await defectRepository.update(editingId, input);
      setDefects((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    } else {
      const created = await defectRepository.create(surveyId, input);
      const savedPhotos: DefectPhoto[] = [];
      for (const staged of stagedPhotos) {
        const photo = await photoRepository.addPhoto(surveyId, created.id, {
          blob: staged.compressed.blob,
          mimeType: staged.compressed.mimeType,
          width: staged.compressed.width,
          height: staged.compressed.height,
          sizeBytes: staged.compressed.sizeBytes,
          caption: staged.caption,
        });
        savedPhotos.push(photo);
      }
      setDefects((prev) => [...prev, created]);
      if (savedPhotos.length > 0) {
        setPhotos((prev) => [...prev, ...savedPhotos]);
      }
    }
    setFormMode({ open: false });
    await onSurveyMutated();
  };

  const handleAddPhotoToExistingDefect = async (
    defectId: string,
    compressed: CompressedPhotoResult,
    caption: string
  ) => {
    const surveyId = survey ? survey.id : await ensureSurveyPersisted();
    const added = await photoRepository.addPhoto(surveyId, defectId, {
      blob: compressed.blob,
      mimeType: compressed.mimeType,
      width: compressed.width,
      height: compressed.height,
      sizeBytes: compressed.sizeBytes,
      caption,
    });
    setPhotos((prev) => [...prev, added]);
    await onSurveyMutated();
  };

  const handleUpdatePhotoCaption = async (photoId: string, caption: string) => {
    const updated = await photoRepository.updateCaption(photoId, caption);
    setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    await onSurveyMutated();
  };

  const handleDeleteSavedPhoto = async (photoId: string) => {
    await photoRepository.remove(photoId);
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
    if (viewingPhoto?.photo.id === photoId) {
      setViewingPhoto(null);
    }
    await onSurveyMutated();
  };

  const handleConfirmDeleteDefect = async () => {
    if (!pendingDeleteDefect) return;
    const idToRemove = pendingDeleteDefect.id;
    setPendingDeleteDefect(null);
    await defectRepository.remove(idToRemove);
    setDefects((prev) => prev.filter((d) => d.id !== idToRemove));
    setPhotos((prev) => prev.filter((p) => p.defectId !== idToRemove));
    if (formMode.open && formMode.editingDefect?.id === idToRemove) {
      setFormMode({ open: false });
    }
    await onSurveyMutated();
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-3 py-6 sm:px-6">
        <div className="rounded-[4px] border border-[#D5D9D5] bg-white p-6 text-sm text-[#4A544F]">
          Loading defect register and photographs…
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-3 py-5 pb-24 sm:px-6 md:pb-8">
      {errorMsg ? (
        <div
          role="alert"
          className="rounded-[4px] border border-[#B42318] bg-white p-4 text-sm font-semibold text-[#B42318]"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* Defect Summary */}
      <WorksheetSection
        title="DEFECT SUMMARY"
        subtitle="Factual field observations and local photograph storage"
      >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <p className="text-xs font-bold text-[#4A544F]">Total defects</p>
            <p className="mt-1 text-2xl font-bold text-[#222222] tabular-nums">
              {summary.totalDefects}
            </p>
            <p className="mt-1 text-xs text-[#4A544F] tabular-nums">
              {summary.byType.crack} crack · {summary.byType.settlement} settlement ·{' '}
              {summary.byType.spalling + summary.byType.surface_defect + summary.byType.other}{' '}
              other
            </p>
          </div>

          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <p className="text-xs font-bold text-[#4A544F]">Site photographs</p>
            <p className="mt-1 text-2xl font-bold text-[#222222] tabular-nums">
              {summary.totalPhotos}
            </p>
            <p className="mt-1 text-xs text-[#4A544F] tabular-nums">
              {summary.totalPhotos > 0
                ? `${formatBytes(summary.totalPhotoBytes)} compressed in IndexedDB`
                : 'No photos attached'}
            </p>
          </div>

          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <p className="text-xs font-bold text-[#4A544F]">
              Further investigation
            </p>
            <p
              className={`mt-1 text-2xl font-bold tabular-nums ${
                summary.byStatus.further_investigation > 0
                  ? 'text-[#B42318]'
                  : 'text-[#222222]'
              }`}
            >
              {summary.byStatus.further_investigation}
            </p>
            <p className="mt-1 text-xs text-[#4A544F] tabular-nums">
              {summary.byStatus.open} open · {summary.byStatus.monitoring} monitoring
            </p>
          </div>

          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <p className="text-xs font-bold text-[#4A544F]">Closed defects</p>
            <p className="mt-1 text-2xl font-bold text-[#225A40] tabular-nums">
              {summary.byStatus.closed}
            </p>
            <p className="mt-1 text-xs text-[#4A544F]">
              Review status tracked locally
            </p>
          </div>
        </div>
      </WorksheetSection>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => setFormMode({ open: true, editingDefect: null })}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[4px] bg-[#225A40] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#194430] sm:w-auto whitespace-nowrap"
        >
          <Plus className="h-5 w-5 text-[#8EC63F]" aria-hidden="true" />
          <span>Log defect</span>
        </button>

        <p className="text-xs font-medium text-[#4A544F] tabular-nums">
          Showing {filteredDefects.length} of {defects.length} defect
          {defects.length === 1 ? '' : 's'}
        </p>
      </div>

      {/* Add / Edit Defect Form */}
      {formMode.open ? (
        <DefectFormPanel
          key={formMode.editingDefect?.id ?? 'new-defect'}
          zones={zones}
          readings={readings}
          nextDefectRef={nextDefectRef}
          editingDefect={formMode.editingDefect}
          existingPhotos={
            formMode.editingDefect
              ? photosByDefectId[formMode.editingDefect.id] ?? []
              : []
          }
          defaultZoneId={zones[0]?.id ?? ''}
          onSaveDefect={handleSaveDefect}
          onAddPhotoToExistingDefect={handleAddPhotoToExistingDefect}
          onUpdatePhotoCaption={handleUpdatePhotoCaption}
          onDeleteSavedPhoto={handleDeleteSavedPhoto}
          onViewPhoto={(photo) =>
            setViewingPhoto({
              photo,
              defectRef: formMode.editingDefect?.defectRef,
            })
          }
          onCancel={() => setFormMode({ open: false })}
        />
      ) : null}

      {/* Defect Register */}
      <WorksheetSection
        title="DEFECT LOG"
        subtitle="Cracks, settlement, surface defects, and linked cover measurements"
      >
        <div className="space-y-4">
          {/* Filters */}
          <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#222222]">
                <SlidersHorizontal
                  className="h-3.5 w-3.5 text-[#225A40]"
                  aria-hidden="true"
                />
                <span>Filter defects</span>
              </span>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('all');
                    setZoneFilter('all');
                    setStatusFilter('all');
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-[#225A40] underline"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="defect-filter-type"
                  className="mb-1 block text-xs font-semibold text-[#4A544F]"
                >
                  Defect type
                </label>
                <select
                  id="defect-filter-type"
                  value={typeFilter}
                  onChange={(e) =>
                    setTypeFilter(e.target.value as 'all' | DefectType)
                  }
                  className="min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-2.5 py-1.5 text-sm text-[#222222]"
                >
                  <option value="all">All types</option>
                  <option value="crack">Crack</option>
                  <option value="settlement">Settlement</option>
                  <option value="spalling">Spalling</option>
                  <option value="surface_defect">Surface Defect</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="defect-filter-zone"
                  className="mb-1 block text-xs font-semibold text-[#4A544F]"
                >
                  Zone
                </label>
                <select
                  id="defect-filter-zone"
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                  className="min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-2.5 py-1.5 text-sm text-[#222222]"
                >
                  <option value="all">All zones</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.code} — {z.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="defect-filter-status"
                  className="mb-1 block text-xs font-semibold text-[#4A544F]"
                >
                  Follow-up status
                </label>
                <select
                  id="defect-filter-status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(
                      e.target.value as 'all' | DefectFollowUpStatus
                    )
                  }
                  className="min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-2.5 py-1.5 text-sm text-[#222222]"
                >
                  <option value="all">All statuses</option>
                  <option value="open">Open</option>
                  <option value="monitoring">Monitoring</option>
                  <option value="further_investigation">Further investigation</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            </div>
          </div>

          {/* Defect Cards */}
          {defects.length === 0 ? (
            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-6 text-center">
              <p className="text-sm font-bold text-[#222222]">
                No defects logged yet
              </p>
              <p className="mt-1 text-xs text-[#4A544F]">
                Tap <strong>Log defect</strong> above to record cracks, settlement, or
                surface observations with linked readings and site photographs.
              </p>
            </div>
          ) : filteredDefects.length === 0 ? (
            <div className="rounded-[4px] border border-[#D5D9D5] bg-[#FAFAFA] p-6 text-center">
              <p className="text-sm font-semibold text-[#222222]">
                No defects match the active filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredDefects.map((defect) => {
                const zone = zoneById[defect.zoneId];
                const zoneLabel = zone
                  ? `Zone ${zone.code} (${zone.name})`
                  : 'Unknown zone';
                const coordsText =
                  defect.xCoordMm !== null || defect.yCoordMm !== null
                    ? `X: ${defect.xCoordMm ?? '—'} mm, Y: ${
                        defect.yCoordMm ?? '—'
                      } mm`
                    : 'Coords not set';

                const linkedReadingsList = defect.linkedReadingIds
                  .map((rid) => readingById[rid])
                  .filter((r): r is CoverReading => Boolean(r));

                const defectPhotos = photosByDefectId[defect.id] ?? [];

                const renderStatusIcon = () => {
                  if (defect.followUpStatus === 'further_investigation') {
                    return (
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#B42318]">
                        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Status: {formatDefectFollowUpStatusLabel(defect.followUpStatus)}
                        </span>
                      </span>
                    );
                  }
                  if (defect.followUpStatus === 'closed') {
                    return (
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#225A40]">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Status: {formatDefectFollowUpStatusLabel(defect.followUpStatus)}
                        </span>
                      </span>
                    );
                  }
                  return (
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#9A5B00]">
                      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Status: {formatDefectFollowUpStatusLabel(defect.followUpStatus)}
                      </span>
                    </span>
                  );
                };

                return (
                  <article
                    key={defect.id}
                    className="flex flex-col justify-between overflow-hidden rounded-[4px] border border-[#D5D9D5] bg-white"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5D9D5] bg-[#E9ECE9] px-3.5 py-2 text-xs text-[#222222]">
                        <span className="font-bold tabular-nums">
                          {defect.defectRef} · {formatDefectTypeLabel(defect.defectType)} ·{' '}
                          {zoneLabel}
                        </span>
                        <span className="font-medium text-[#4A544F] tabular-nums">
                          {coordsText}
                        </span>
                      </div>

                      <div className="space-y-2.5 p-3.5 text-xs">
                        {/* Key Type Measurements & Over Reinforcement */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[#222222]">
                          <div className="font-semibold tabular-nums">
                            {defect.defectType === 'crack' ? (
                              <span>
                                Width: {defect.crackWidthMm ?? '—'} mm · Length:{' '}
                                {defect.crackLengthMm ?? '—'} mm
                                {defect.crackOrientation
                                  ? ` · ${defect.crackOrientation}`
                                  : ''}
                              </span>
                            ) : defect.defectType === 'settlement' &&
                              defect.settlementObservations ? (
                              <span>{defect.settlementObservations}</span>
                            ) : (
                              <span>{formatDefectTypeLabel(defect.defectType)}</span>
                            )}
                          </div>
                          <span className="font-semibold text-[#4A544F]">
                            Over bar: {formatOverReinforcementLabel(defect.overReinforcement)}
                          </span>
                        </div>

                        <p className="text-sm leading-relaxed text-[#222222]">
                          {defect.description}
                        </p>

                        {defect.recommendedFollowUp.trim() ? (
                          <p className="text-xs text-[#4A544F]">
                            <strong className="text-[#222222]">Follow-up:</strong>{' '}
                            {defect.recommendedFollowUp}
                          </p>
                        ) : null}

                        {/* Linked Readings */}
                        <div className="flex items-start gap-1.5 border-t border-[#E9ECE9] pt-2 text-xs text-[#222222]">
                          <Link2
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#225A40]"
                            aria-hidden="true"
                          />
                          <span>
                            <strong>Linked readings:</strong>{' '}
                            {linkedReadingsList.length > 0
                              ? linkedReadingsList
                                  .map((r) => `${r.readingRef} (${r.primaryCoverMm} mm)`)
                                  .join(', ')
                              : 'None'}
                          </span>
                        </div>

                        {/* Photos count & thumbnails */}
                        <div className="space-y-1.5 border-t border-[#E9ECE9] pt-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4A544F] tabular-nums">
                            <Camera className="h-3.5 w-3.5 text-[#225A40]" aria-hidden="true" />
                            <span>
                              {defectPhotos.length} photograph
                              {defectPhotos.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          <DefectCardPhotoStrip
                            photos={defectPhotos}
                            onSelectPhoto={(photo) =>
                              setViewingPhoto({
                                photo,
                                defectRef: defect.defectRef,
                              })
                            }
                          />
                        </div>

                        <div className="border-t border-[#E9ECE9] pt-2 text-xs">
                          {renderStatusIcon()}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 border-t border-[#D5D9D5] bg-[#FAFAFA] px-3 py-2">
                      <button
                        type="button"
                        onClick={() =>
                          setFormMode({ open: true, editingDefect: defect })
                        }
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-1.5 text-xs font-semibold text-[#222222] transition-colors hover:bg-[#E9ECE9]"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#225A40]" aria-hidden="true" />
                        <span>Edit defect</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteDefect(defect)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#D5D9D5] bg-white px-3 text-[#B42318] transition-colors hover:bg-[#FEF2F2]"
                        aria-label={`Delete defect ${defect.defectRef}`}
                        title={`Delete ${defect.defectRef}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </WorksheetSection>

      <PhotoViewerModal
        photo={viewingPhoto?.photo ?? null}
        defectRef={
          viewingPhoto?.defectRef ??
          (viewingPhoto ? defectById[viewingPhoto.photo.defectId]?.defectRef : undefined)
        }
        onClose={() => setViewingPhoto(null)}
        onRequestDelete={(photo) => setPendingDeletePhotoFromViewer(photo)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteDefect)}
        title="Delete defect record?"
        message={
          pendingDeleteDefect
            ? `Permanently delete ${pendingDeleteDefect.defectRef} (${formatDefectTypeLabel(
                pendingDeleteDefect.defectType
              )}) and any attached photographs?`
            : ''
        }
        confirmLabel="Delete defect"
        cancelLabel="Keep defect"
        destructive={true}
        onConfirm={() => {
          void handleConfirmDeleteDefect();
        }}
        onCancel={() => setPendingDeleteDefect(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeletePhotoFromViewer)}
        title="Delete photograph?"
        message={
          pendingDeletePhotoFromViewer
            ? `Permanently delete ${pendingDeletePhotoFromViewer.photoRef}?`
            : ''
        }
        confirmLabel="Delete photo"
        cancelLabel="Keep photo"
        destructive={true}
        onConfirm={() => {
          const target = pendingDeletePhotoFromViewer;
          setPendingDeletePhotoFromViewer(null);
          if (target) {
            void handleDeleteSavedPhoto(target.id);
          }
        }}
        onCancel={() => setPendingDeletePhotoFromViewer(null)}
      />
    </div>
  );
};
