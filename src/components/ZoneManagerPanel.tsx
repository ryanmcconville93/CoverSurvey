import React, { useState } from 'react';
import { Pencil, Plus, Trash2, X, Check } from 'lucide-react';
import { SurveyZone, SurveyZoneInput } from '../types/survey';
import { validateZoneInput, ZoneFieldErrors } from '../utils/validation';
import { ConfirmDialog } from './ConfirmDialog';
import { WorksheetField, WorksheetSection } from './WorksheetPrimitives';

interface ZoneManagerPanelProps {
  zones: SurveyZone[];
  defaultFace: string;
  readingCountByZone: Record<string, number>;
  onCreateZone: (input: SurveyZoneInput) => Promise<void>;
  onUpdateZone: (zoneId: string, patch: SurveyZoneInput) => Promise<void>;
  onDeleteZone: (zoneId: string) => Promise<void>;
  onClose: () => void;
}

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-base text-[#222222] placeholder:text-[#6B726E] focus:border-[#225A40] focus:outline-none';

function getNextSuggestedZoneCode(zones: readonly SurveyZone[]): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const used = new Set(zones.map((z) => z.code.trim().toUpperCase()));
  for (const ch of letters) {
    if (!used.has(ch)) return ch;
  }
  return `Z${zones.length + 1}`;
}

export const ZoneManagerPanel: React.FC<ZoneManagerPanelProps> = ({
  zones,
  defaultFace,
  readingCountByZone,
  onCreateZone,
  onUpdateZone,
  onDeleteZone,
  onClose,
}) => {
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [form, setForm] = useState<SurveyZoneInput>({
    code: '',
    name: '',
    description: '',
    surveyedFace: defaultFace,
    coordinateOrigin: '',
  });
  const [errors, setErrors] = useState<ZoneFieldErrors>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDeleteZone, setPendingDeleteZone] = useState<SurveyZone | null>(null);

  const startAdding = () => {
    setEditingZoneId(null);
    setIsAdding(true);
    setErrors({});
    setActionError(null);
    setForm({
      code: getNextSuggestedZoneCode(zones),
      name: '',
      description: '',
      surveyedFace: defaultFace,
      coordinateOrigin: '',
    });
  };

  const startEditing = (zone: SurveyZone) => {
    setIsAdding(false);
    setEditingZoneId(zone.id);
    setErrors({});
    setActionError(null);
    setForm({
      code: zone.code,
      name: zone.name,
      description: zone.description,
      surveyedFace: zone.surveyedFace,
      coordinateOrigin: zone.coordinateOrigin,
    });
  };

  const cancelEditor = () => {
    setIsAdding(false);
    setEditingZoneId(null);
    setErrors({});
    setActionError(null);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setActionError(null);
    const validationErrors = validateZoneInput(
      form,
      zones,
      editingZoneId ?? undefined
    );
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    try {
      if (editingZoneId) {
        await onUpdateZone(editingZoneId, form);
      } else {
        await onCreateZone(form);
      }
      cancelEditor();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to save survey zone.'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteZone) return;
    const zoneId = pendingDeleteZone.id;
    setPendingDeleteZone(null);
    setActionError(null);
    try {
      await onDeleteZone(zoneId);
      if (editingZoneId === zoneId) {
        cancelEditor();
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to delete survey zone.'
      );
    }
  };

  return (
    <WorksheetSection
      title="SURVEY ZONES & COORDINATE ORIGINS"
      subtitle="Default A–D zones can be renamed, or add additional zones"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#4A544F]">
            Define each zone&apos;s surveyed face and X/Y datum origin (measurements in mm).
          </p>
          <div className="flex items-center gap-2">
            {!isAdding && !editingZoneId ? (
              <button
                type="button"
                onClick={startAdding}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] bg-[#225A40] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#194430]"
              >
                <Plus className="h-4 w-4 text-[#8EC63F]" aria-hidden="true" />
                <span>Add zone</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-2 text-xs font-semibold text-[#222222] hover:bg-[#E9ECE9]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {actionError ? (
          <div
            role="alert"
            className="rounded-[4px] border border-[#B42318] bg-white px-3 py-2.5 text-sm font-semibold text-[#B42318]"
          >
            {actionError}
          </div>
        ) : null}

        {(isAdding || editingZoneId) && (
          <form
            onSubmit={(e) => {
              void handleSave(e);
            }}
            noValidate
            className="rounded-[4px] border border-[#225A40] bg-[#FAFAFA] p-4"
          >
            <h3 className="text-sm font-bold text-[#225A40]">
              {editingZoneId ? `Edit Zone ${form.code}` : 'New Survey Zone'}
            </h3>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <WorksheetField
                id="zone-code"
                label="Zone Code"
                required={true}
                error={errors.code}
              >
                <input
                  id="zone-code"
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="e.g. A, B, E"
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <WorksheetField
                id="zone-name"
                label="Zone Name"
                required={true}
                error={errors.name}
              >
                <input
                  id="zone-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Cracking, Reference"
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <WorksheetField id="zone-face" label="Surveyed Face">
                <input
                  id="zone-face"
                  type="text"
                  value={form.surveyedFace}
                  onChange={(e) => setForm({ ...form, surveyedFace: e.target.value })}
                  placeholder="e.g. Top face, North elevation"
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <WorksheetField
                id="zone-origin"
                label="Coordinate Origin (0, 0)"
                hint="Reference corner or datum for X/Y measurements in mm"
              >
                <input
                  id="zone-origin"
                  type="text"
                  value={form.coordinateOrigin}
                  onChange={(e) =>
                    setForm({ ...form, coordinateOrigin: e.target.value })
                  }
                  placeholder="e.g. North-west corner, +X East, +Y South"
                  className={INPUT_CLASS}
                />
              </WorksheetField>

              <div className="sm:col-span-2">
                <WorksheetField id="zone-description" label="Zone Description">
                  <input
                    id="zone-description"
                    type="text"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Scope or reason for investigating this zone"
                    className={INPUT_CLASS}
                  />
                </WorksheetField>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] bg-[#225A40] px-4 py-2 text-sm font-bold text-white hover:bg-[#194430]"
              >
                <Check className="h-4 w-4 text-[#8EC63F]" aria-hidden="true" />
                <span>{editingZoneId ? 'Update zone' : 'Save zone'}</span>
              </button>
              <button
                type="button"
                onClick={cancelEditor}
                className="min-h-[44px] rounded-[4px] border border-[#BFBFBF] bg-white px-4 py-2 text-sm font-semibold text-[#222222] hover:bg-[#E9ECE9]"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {zones.map((zone) => {
            const count = readingCountByZone[zone.id] ?? 0;
            return (
              <div
                key={zone.id}
                className="flex flex-col justify-between rounded-[4px] border border-[#D5D9D5] bg-white p-3.5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#222222]">
                        Zone {zone.code} — {zone.name}
                      </h4>
                      <p className="mt-0.5 text-xs text-[#4A544F]">
                        {zone.description.trim() || 'No description recorded'}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[#4A544F] tabular-nums whitespace-nowrap">
                      {count} reading{count === 1 ? '' : 's'}
                    </span>
                  </div>

                  <dl className="mt-2.5 space-y-1 border-t border-[#E9ECE9] pt-2 text-xs text-[#444444]">
                    <div className="flex justify-between gap-2">
                      <dt className="font-semibold text-[#555555]">Face</dt>
                      <dd className="truncate text-[#222222]">
                        {zone.surveyedFace.trim() || '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="font-semibold text-[#555555]">Origin</dt>
                      <dd className="truncate text-[#222222]">
                        {zone.coordinateOrigin.trim() || '—'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-3 flex items-center gap-2 border-t border-[#E9ECE9] pt-2.5">
                  <button
                    type="button"
                    onClick={() => startEditing(zone)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[4px] border border-[#BFBFBF] bg-white px-3 py-1.5 text-xs font-semibold text-[#222222] hover:bg-[#E9ECE9]"
                  >
                    <Pencil className="h-3.5 w-3.5 text-[#225A40]" aria-hidden="true" />
                    <span>Edit zone</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteZone(zone)}
                    disabled={count > 0}
                    title={
                      count > 0
                        ? 'Zones with readings cannot be deleted'
                        : `Delete Zone ${zone.code}`
                    }
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#D5D9D5] bg-white px-3 text-[#B42318] transition-colors hover:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label={`Delete Zone ${zone.code}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteZone)}
        title="Delete survey zone?"
        message={
          pendingDeleteZone
            ? `Remove Zone ${pendingDeleteZone.code} (${pendingDeleteZone.name}) from this survey?`
            : ''
        }
        confirmLabel="Delete zone"
        cancelLabel="Keep zone"
        destructive={true}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        onCancel={() => setPendingDeleteZone(null)}
      />
    </WorksheetSection>
  );
};
