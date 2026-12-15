import { useCallback, useEffect, useRef, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { DefectsWorkspace } from './components/DefectsWorkspace';
import { ExportWorkspace } from './components/ExportWorkspace';
import { ReadingsWorkspace } from './components/ReadingsWorkspace';
import { ReviewWorkspace } from './components/ReviewWorkspace';
import { SurveyDashboard } from './components/SurveyDashboard';
import { SurveySetupForm } from './components/SurveySetupForm';
import { WorkspaceNavigation } from './components/WorkspaceNavigation';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  createEmptySurveyDraft,
  surveyRepository,
} from './services/surveyRepository';
import {
  ReviewNavigationTarget,
  SaveIndicatorState,
  Survey,
  SurveyDraftInput,
  SurveyMode,
  WorkspaceTab,
} from './types/survey';

type AppView =
  | { mode: 'dashboard' }
  | {
      mode: 'workspace';
      workspaceKey: number;
      surveyId: string | null;
      draft: SurveyDraftInput;
    };

export default function App() {
  const isOnline = useOnlineStatus();
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<AppView>({ mode: 'dashboard' });
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('setup');
  const [saveState, setSaveState] = useState<SaveIndicatorState>('idle');
  const [pendingNavTarget, setPendingNavTarget] =
    useState<ReviewNavigationTarget | null>(null);

  const workspaceCounterRef = useRef(0);
  const persistedSurveyIdRef = useRef<string | null>(null);
  const persistQueueRef = useRef<Promise<void>>(Promise.resolve());

  const refreshSurveys = useCallback(async () => {
    try {
      setLoadError(null);
      const list = await surveyRepository.listAll();
      setSurveys(list);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not access IndexedDB storage in this browser.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSurveys();
  }, [refreshSurveys]);

  const activeSurvey =
    view.mode === 'workspace' && view.surveyId
      ? surveys.find((s) => s.id === view.surveyId) ?? null
      : null;

  const handleCreateNew = (surveyMode: SurveyMode = 'detailed') => {
    workspaceCounterRef.current += 1;
    persistedSurveyIdRef.current = null;
    setActiveTab('setup');
    setPendingNavTarget(null);
    setSaveState('idle');
    setView({
      mode: 'workspace',
      workspaceKey: workspaceCounterRef.current,
      surveyId: null,
      draft: createEmptySurveyDraft(surveyMode),
    });
  };

  const handleOpenSurvey = async (surveyId: string) => {
    const existing = await surveyRepository.getById(surveyId);
    if (!existing) {
      await refreshSurveys();
      return;
    }
    workspaceCounterRef.current += 1;
    persistedSurveyIdRef.current = existing.id;
    setActiveTab('setup');
    setPendingNavTarget(null);
    setSaveState('saved');
    setView({
      mode: 'workspace',
      workspaceKey: workspaceCounterRef.current,
      surveyId: existing.id,
      draft: {
        surveyMode: existing.surveyMode,
        status: existing.status,
        projectName: existing.projectName,
        testReference: existing.testReference,
        assetId: existing.assetId,
        locationSection: existing.locationSection,
        pourReference: existing.pourReference,
        drawingReference: existing.drawingReference,
        surveyDate: existing.surveyDate,
        testedBy: existing.testedBy,
        checkedBy: existing.checkedBy,
        surveyedFace: existing.surveyedFace,
        surfaceCondition: existing.surfaceCondition,
        barArrangement: existing.barArrangement,
        nominalCoverMm: existing.nominalCoverMm,
        permittedNegativeDeviationMm: existing.permittedNegativeDeviationMm,
        notes: existing.notes,
      },
    });
  };

  const handlePersistDraft = (nextDraft: SurveyDraftInput): Promise<void> => {
    const run = async () => {
      setSaveState('saving');
      try {
        const targetId = persistedSurveyIdRef.current;
        if (targetId === null) {
          const created = await surveyRepository.create(nextDraft);
          persistedSurveyIdRef.current = created.id;
          setSurveys((prev) => [created, ...prev]);
          setView((prev) =>
            prev.mode === 'workspace'
              ? { ...prev, surveyId: created.id, draft: nextDraft }
              : prev
          );
        } else {
          const updated = await surveyRepository.update(targetId, nextDraft);
          setSurveys((prev) => [
            updated,
            ...prev.filter((item) => item.id !== updated.id),
          ]);
          setView((prev) =>
            prev.mode === 'workspace'
              ? { ...prev, surveyId: updated.id, draft: nextDraft }
              : prev
          );
        }
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    };

    persistQueueRef.current = persistQueueRef.current.then(run, run);
    return persistQueueRef.current;
  };

  const ensureSurveyPersisted = useCallback((): Promise<string> => {
    if (persistedSurveyIdRef.current) {
      return Promise.resolve(persistedSurveyIdRef.current);
    }
    const draftToPersist =
      view.mode === 'workspace' ? view.draft : createEmptySurveyDraft();
    const run = async (): Promise<string> => {
      if (persistedSurveyIdRef.current) {
        return persistedSurveyIdRef.current;
      }
      setSaveState('saving');
      try {
        const created = await surveyRepository.create(draftToPersist);
        persistedSurveyIdRef.current = created.id;
        setSurveys((prev) => [created, ...prev]);
        setView((prev) =>
          prev.mode === 'workspace'
            ? { ...prev, surveyId: created.id, draft: draftToPersist }
            : prev
        );
        setSaveState('saved');
        return created.id;
      } catch (err) {
        setSaveState('error');
        throw err;
      }
    };

    const nextPromise = persistQueueRef.current.then(run, run);
    persistQueueRef.current = nextPromise.then(
      () => undefined,
      () => undefined
    );
    return nextPromise;
  }, [view]);

  const handleSurveyMutated = useCallback(async () => {
    setSaveState('saved');
    await refreshSurveys();
  }, [refreshSurveys]);

  const handleDeleteSurvey = async (surveyId: string) => {
    await surveyRepository.remove(surveyId);
    setSurveys((prev) => prev.filter((item) => item.id !== surveyId));
    if (view.mode === 'workspace' && view.surveyId === surveyId) {
      persistedSurveyIdRef.current = null;
      setView({ mode: 'dashboard' });
      setSaveState('idle');
    }
  };

  const handleBackToDashboard = () => {
    persistedSurveyIdRef.current = null;
    setPendingNavTarget(null);
    setView({ mode: 'dashboard' });
    setSaveState('idle');
    void refreshSurveys();
  };

  const handleNavigateTarget = useCallback((target: ReviewNavigationTarget) => {
    setPendingNavTarget(target);
    setActiveTab(target.tab);
  }, []);

  const clearPendingNavTarget = useCallback(() => {
    setPendingNavTarget(null);
  }, []);

  const handleExportBackup = async () => {
    const payload = await surveyRepository.exportBackup();
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `murphy-cover-surveys-backup-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (
    file: File,
    mode: 'merge' | 'replace'
  ) => {
    const text = await file.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Selected file is not valid JSON.');
    }
    const result = await surveyRepository.importBackup(parsed, mode);
    await refreshSurveys();
    return result;
  };

  const headerSurveyPreview: Survey | null =
    view.mode === 'workspace'
      ? activeSurvey ?? {
          ...view.draft,
          id: 'unsaved-draft',
          schemaVersion: 5,
          createdAt: '',
          updatedAt: '',
        }
      : null;

  const activeSurveyMode: SurveyMode =
    activeSurvey?.surveyMode ??
    (view.mode === 'workspace' ? view.draft.surveyMode : 'detailed');

  const resolvedTab: WorkspaceTab =
    activeSurveyMode === 'quick' &&
    (activeTab === 'defects' || activeTab === 'review')
      ? 'setup'
      : activeTab;

  return (
    <div className="min-h-dvh bg-[#F2F2F2] text-[#222222]">
      <AppHeader
        activeSurvey={headerSurveyPreview}
        saveState={saveState}
        isOnline={isOnline}
        onBackToDashboard={
          view.mode === 'workspace' ? handleBackToDashboard : undefined
        }
      />

      {view.mode === 'dashboard' ? (
        <main>
          <SurveyDashboard
            surveys={surveys}
            isLoading={isLoading}
            loadError={loadError}
            onCreateNew={handleCreateNew}
            onOpenSurvey={(id) => {
              void handleOpenSurvey(id);
            }}
            onDeleteSurvey={handleDeleteSurvey}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
        </main>
      ) : (
        <>
          <WorkspaceNavigation
            surveyMode={activeSurveyMode}
            activeTab={resolvedTab}
            onSelectTab={setActiveTab}
          />
          <main>
            {resolvedTab === 'setup' ? (
              <SurveySetupForm
                key={view.workspaceKey}
                survey={activeSurvey}
                draft={view.draft}
                ensureSurveyPersisted={ensureSurveyPersisted}
                onPersistDraft={handlePersistDraft}
                onSurveyMutated={handleSurveyMutated}
                onBackToDashboard={handleBackToDashboard}
                onDeleteSurvey={handleDeleteSurvey}
                focusSection={
                  pendingNavTarget?.tab === 'setup'
                    ? pendingNavTarget.section
                    : null
                }
                onClearFocusSection={clearPendingNavTarget}
              />
            ) : resolvedTab === 'readings' ? (
              <ReadingsWorkspace
                survey={activeSurvey}
                draft={view.draft}
                ensureSurveyPersisted={ensureSurveyPersisted}
                onGoToSetup={() => setActiveTab('setup')}
                onGoToVerification={() =>
                  handleNavigateTarget({ tab: 'setup', section: 'instrument' })
                }
                onSurveyMutated={handleSurveyMutated}
                initialTarget={
                  pendingNavTarget?.tab === 'readings' ? pendingNavTarget : null
                }
                onConsumeTarget={clearPendingNavTarget}
              />
            ) : resolvedTab === 'defects' ? (
              <DefectsWorkspace
                survey={activeSurvey}
                draft={view.draft}
                ensureSurveyPersisted={ensureSurveyPersisted}
                onSurveyMutated={handleSurveyMutated}
                initialTarget={
                  pendingNavTarget?.tab === 'defects' ? pendingNavTarget : null
                }
                onConsumeTarget={clearPendingNavTarget}
              />
            ) : resolvedTab === 'review' ? (
              <ReviewWorkspace
                survey={activeSurvey}
                draft={view.draft}
                ensureSurveyPersisted={ensureSurveyPersisted}
                onSurveyMutated={handleSurveyMutated}
                onNavigateTarget={handleNavigateTarget}
                focusSection={
                  pendingNavTarget?.tab === 'review'
                    ? pendingNavTarget.section
                    : null
                }
                onClearFocusSection={clearPendingNavTarget}
              />
            ) : (
              <ExportWorkspace
                survey={activeSurvey}
                draft={view.draft}
                ensureSurveyPersisted={ensureSurveyPersisted}
                onGoToReview={() => setActiveTab('review')}
                onGoToVerification={() =>
                  handleNavigateTarget({ tab: 'setup', section: 'instrument' })
                }
                onGoToSetup={() => setActiveTab('setup')}
              />
            )}
          </main>
        </>
      )}
    </div>
  );
}
