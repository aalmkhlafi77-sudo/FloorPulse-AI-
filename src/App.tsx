import { FormEvent, useState } from 'react';
import { FolderPlus, RotateCcw, FolderKanban, X } from 'lucide-react';
import { AppShell } from './components/layout/AppShell';
import { ToastBar } from './components/common/ToastBar';
import { useFloorPulseStore } from './hooks/useFloorPulseStore';
import { DashboardPage } from './pages/DashboardPage';
import { StudioPage } from './pages/StudioPage';
import { CalculatorPage } from './pages/CalculatorPage';
import { CatalogPage } from './pages/CatalogPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { TrackingPage } from './pages/TrackingPage';
import { SchedulePage } from './pages/SchedulePage';
import { SettingsPage } from './pages/SettingsPage';
import { RollGalleryPage } from './pages/RollGalleryPage';
import { FlooringSystem, ProjectRecord } from './types';
import { FLOORING_SYSTEM_LABELS } from './engines/flooring/flooringSystemsEngine';
import { createInitialStudioState, SEED_SCENES } from './data/seed';
import { generateQuoteNumber, uid } from './utils/format';
import { I18nProvider } from './i18n/I18nContext';
import { normalizeLocale, trText } from './i18n/translations';

export default function App() {
  const store = useFloorPulseStore();
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjSystem, setNewProjSystem] = useState<FlooringSystem>('roll');
  const [newProjClient, setNewProjClient] = useState('');

  const locale = normalizeLocale(store.prefs.locale);
  const tr = (text: string) => trText(locale, text);

  if (!store.hydrated) {
    return (
      <div className="grid min-h-screen place-items-center bg-[var(--fp-bg)] text-[var(--fp-text)]">
        <div className="space-y-2 text-center">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-[#0E7490] text-sm font-extrabold text-white font-num">
            FP
          </div>
          <p className="text-sm font-semibold text-[var(--fp-muted)]">
            {tr('جاري تحميل FloorPulse AI...')}
          </p>
        </div>
      </div>
    );
  }

  const handleCreateQuickProject = async (e: FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const title = newProjName.trim() || `مشروع جديد ${store.projects.length + 1}`;
    const created: ProjectRecord = {
      id: uid('proj'),
      name: title,
      clientName: newProjClient.trim(),
      clientPhone: '',
      status: 'مسودة',
      notes: '',
      quoteNumber: generateQuoteNumber(store.projects.length + 1),
      validityDays: 14,
      paymentTerms: '50% عند التعميد و 50% عند التسليم',
      config: {
        flooringSystem: newProjSystem,
        rollWidthM: 4,
        rollLengthM: 25,
        allowAutoRotate: newProjSystem !== 'mosque',
        allowSeams: true,
        patternRepeatM: 0,
        cuttingAllowanceM: 0,
        materialPricePerM2: newProjSystem === 'tiles' ? 75 : newProjSystem === 'mosque' ? 110 : 85,
        underlayPricePerM2: newProjSystem === 'area_rug' || newProjSystem === 'tiles' ? 0 : 15,
        installPricePerM2: newProjSystem === 'area_rug' ? 0 : 12,
        transportCost: 250,
        discountAmount: 0,
        vatRatePct: 15,
        tileWidthCm: 50,
        tileLengthCm: 50,
        piecesPerBox: 20,
        boxCoverageM2: 5,
        tilePattern: 'quarter_turn',
        mosqueRowWidthM: 1.25,
        qiblaAngleDeg: 0,
        rugFinishingType: 'overlock',
        rugFinishingRatePerM: 18,
      },
      rooms: [],
      pieceStatuses: {},
      createdAt: now,
      updatedAt: now,
    };
    const ok = await store.persistProjects([created, ...store.projects], created.id);
    if (ok) {
      store.pushToast('success', `تم إنشاء المشروع "${created.name}" (${created.quoteNumber}).`);
      setNewProjName('');
      setNewProjClient('');
      setNewModalOpen(false);
      store.setActivePage('calculator');
    }
  };

  const handleResetStudioCanvas = () => {
    const fresh = createInitialStudioState();
    const curScene = store.allScenes.find((s) => s.id === store.studio.sceneId) ?? SEED_SCENES[0];
    store.updateStudio(
      () => ({
        ...fresh,
        sceneId: curScene.id,
        roomLengthM: curScene.defaultLengthM,
        roomWidthM: curScene.defaultWidthM,
        floorPoly: curScene.floorPoly.map((p) => ({ ...p })),
        perspectiveQuad: [
          { ...curScene.perspectiveQuad[0] },
          { ...curScene.perspectiveQuad[1] },
          { ...curScene.perspectiveQuad[2] },
          { ...curScene.perspectiveQuad[3] },
        ],
      }),
      true,
    );
    setNewModalOpen(false);
    store.setActivePage('studio');
    store.pushToast('info', 'تمت إعادة ضبط لوحة الاستوديو للبدء من جديد.');
  };

  const renderPage = () => {
    switch (store.activePage) {
      case 'dashboard':
        return <DashboardPage store={store} />;
      case 'studio':
        return <StudioPage store={store} />;
      case 'gallery':
        return <RollGalleryPage store={store} />;
      case 'calculator':
        return <CalculatorPage store={store} />;
      case 'catalog':
        return <CatalogPage store={store} />;
      case 'projects':
        return <ProjectsPage store={store} />;
      case 'tracking':
        return <TrackingPage store={store} />;
      case 'schedule':
        return <SchedulePage store={store} />;
      case 'settings':
        return <SettingsPage store={store} />;
      default:
        return <StudioPage store={store} />;
    }
  };

  return (
    <I18nProvider
      locale={locale}
      setLocale={(nextLocale) => store.setPrefs((p) => ({ ...p, locale: nextLocale }))}
    >
      <AppShell
        activePage={store.activePage}
        onSelectPage={store.setActivePage}
        prefs={store.prefs}
        onToggleTheme={() =>
          store.setPrefs((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))
        }
        onToggleSidebar={() =>
          store.setPrefs((p) => ({ ...p, sidebarCollapsed: !p.sidebarCollapsed }))
        }
        onSelectLocale={(nextLocale) =>
          store.setPrefs((p) => ({ ...p, locale: nextLocale }))
        }
        lockViewport={store.activePage === 'studio' || store.activePage === 'gallery'}
        storageStatus={store.storageStatus}
        activeProjectName={store.activeProject?.name}
        onOpenNewProject={() => setNewModalOpen(true)}
      >
        {renderPage()}
      </AppShell>

      {newModalOpen && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-project-modal-title"
          data-testid="global-new-project-modal"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--fp-border)] pb-3">
              <h2 id="new-project-modal-title" className="text-base font-extrabold text-[var(--fp-gold)]">
                {tr('بدء جديد / مشروع جديد')}
              </h2>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-lg text-[var(--fp-muted)] hover:bg-slate-500/10"
                aria-label={tr('إغلاق النافذة')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateQuickProject} className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--fp-muted)]">{tr('اسم المشروع الجديد')}</span>
                <input
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder={tr('مثال: جامع حي الياسمين / فيلا الشاطئ')}
                  autoFocus
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-3 py-2 text-xs"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--fp-muted)]">{tr('اسم العميل (اختياري)')}</span>
                <input
                  value={newProjClient}
                  onChange={(e) => setNewProjClient(e.target.value)}
                  placeholder={tr('الاسم الكامل')}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-3 py-2 text-xs"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--fp-muted)]">{tr('نظام الأرضية')}</span>
                <select
                  value={newProjSystem}
                  onChange={(e) => setNewProjSystem(e.target.value as FlooringSystem)}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-3 py-2 text-xs font-semibold"
                >
                  {(Object.keys(FLOORING_SYSTEM_LABELS) as FlooringSystem[]).map((sys) => (
                    <option key={sys} value={sys}>
                      {tr(FLOORING_SYSTEM_LABELS[sys])}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="submit"
                data-testid="modal-create-project-submit"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5C451] py-2.5 text-xs font-extrabold text-[#080F1D] hover:brightness-105"
              >
                <FolderPlus className="h-4 w-4" /> {tr('إنشاء المشروع وفتح الحاسبة')}
              </button>
            </form>

            <div className="grid grid-cols-2 gap-2 border-t border-[var(--fp-border)] pt-3">
              <button
                type="button"
                onClick={handleResetStudioCanvas}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-border)] px-3 py-2 text-xs font-semibold hover:bg-slate-500/10"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[var(--fp-cyan)]" /> {tr('تصفير الاستوديو')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewModalOpen(false);
                  store.setActivePage('projects');
                }}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-border)] px-3 py-2 text-xs font-semibold hover:bg-slate-500/10"
              >
                <FolderKanban className="h-3.5 w-3.5 text-[var(--fp-gold)]" /> {tr('كل المشاريع')}
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastBar toasts={store.toasts} onDismiss={store.dismissToast} />
    </I18nProvider>
  );
}
