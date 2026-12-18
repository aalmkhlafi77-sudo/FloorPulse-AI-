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

export default function App() {
  const store = useFloorPulseStore();

  if (!store.hydrated) {
    return (
      <div className="grid min-h-screen place-items-center bg-[var(--fp-bg)] text-[var(--fp-text)]">
        <div className="space-y-2 text-center">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-[#0E7490] text-sm font-extrabold text-white font-num">
            FP
          </div>
          <p className="text-sm font-semibold text-[var(--fp-muted)]">
            جاري تحميل FloorPulse AI...
          </p>
        </div>
      </div>
    );
  }

  const renderPage = () => {
    switch (store.activePage) {
      case 'dashboard':
        return <DashboardPage store={store} />;
      case 'studio':
        return <StudioPage store={store} />;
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
    <>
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
        storageStatus={store.storageStatus}
        activeProjectName={store.activeProject?.name}
      >
        {renderPage()}
      </AppShell>
      <ToastBar toasts={store.toasts} onDismiss={store.dismissToast} />
    </>
  );
}
