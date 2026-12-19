import { ReactNode, useState } from 'react';
import {
  LayoutDashboard,
  Sparkles,
  Ruler,
  Layers,
  FolderKanban,
  QrCode,
  CalendarCheck,
  Settings,
  Sun,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Menu,
  X,
  AlertTriangle,
  PlusCircle,
  Columns3,
} from 'lucide-react';
import { AppPage, StorageStatus, UiPreferences } from '../../types';

interface NavItem {
  id: AppPage;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard },
  { id: 'studio', label: 'استوديو المعاينة', icon: Sparkles },
  { id: 'gallery', label: 'معرض الرولات', icon: Columns3 },
  { id: 'calculator', label: 'حاسبة القص', icon: Ruler },
  { id: 'catalog', label: 'الكتالوج والخامات', icon: Layers },
  { id: 'projects', label: 'المشاريع والعروض', icon: FolderKanban },
  { id: 'tracking', label: 'تتبع القطع QR', icon: QrCode },
  { id: 'schedule', label: 'التركيب والضمان', icon: CalendarCheck },
  { id: 'settings', label: 'الإعدادات والنسخ', icon: Settings },
];

interface AppShellProps {
  activePage: AppPage;
  onSelectPage: (page: AppPage) => void;
  prefs: UiPreferences;
  onToggleTheme: () => void;
  onToggleSidebar: () => void;
  storageStatus: StorageStatus;
  activeProjectName?: string;
  onOpenNewProject?: () => void;
  children: ReactNode;
}

export function AppShell({
  activePage,
  onSelectPage,
  prefs,
  onToggleTheme,
  onToggleSidebar,
  storageStatus,
  activeProjectName,
  onOpenNewProject,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeTitle = NAV_ITEMS.find((n) => n.id === activePage)?.label ?? 'FloorPulse AI';

  const handleNav = (id: AppPage) => {
    onSelectPage(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="flex min-h-screen w-full bg-[var(--fp-bg)] text-[var(--fp-text)]">
      {/* Desktop collapsible sidebar (RTL start = right side) */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-l border-[var(--fp-border)] bg-[var(--fp-surface-alt)] transition-[width] duration-200 sticky top-0 h-screen no-print ${
          prefs.sidebarCollapsed ? 'w-[72px]' : 'w-[236px]'
        }`}
        aria-label="التنقل الرئيسي"
      >
        <div className="flex h-14 items-center justify-between border-b border-[var(--fp-border)] px-3">
          {!prefs.sidebarCollapsed && (
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="flex items-center gap-2.5 text-right whitespace-nowrap shrink-0"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#0E7490] text-xs font-extrabold text-white font-num">
                FP
              </span>
              <span className="text-[15px] font-extrabold tracking-tight text-[var(--fp-gold)]">
                FloorPulse AI
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleSidebar}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--fp-muted)] hover:bg-slate-500/10 hover:text-[var(--fp-text)] mx-auto"
            aria-label={prefs.sidebarCollapsed ? 'توسيع القائمة الجانبية' : 'طي القائمة الجانبية'}
            title={prefs.sidebarCollapsed ? 'توسيع القائمة' : 'طي القائمة'}
          >
            {prefs.sidebarCollapsed ? (
              <PanelRightOpen className="h-4 w-4" />
            ) : (
              <PanelRightClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto fp-scroll px-2.5 py-3 space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activePage === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNav(id)}
                title={label}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0E7490] text-white'
                    : 'text-[var(--fp-muted)] hover:bg-slate-500/10 hover:text-[var(--fp-text)]'
                } ${prefs.sidebarCollapsed ? 'justify-center px-0' : ''}`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!prefs.sidebarCollapsed && <span className="truncate">{label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[var(--fp-border)] p-3">
          {!prefs.sidebarCollapsed ? (
            <div className="space-y-1 text-[11px] text-[var(--fp-muted)]">
              <p className="font-semibold text-[var(--fp-text)] truncate">
                عبدالله المخلافي
              </p>
              <p>تطبيق محلي مستقل</p>
            </div>
          ) : (
            <div className="text-center text-[10px] text-[var(--fp-muted)] font-num">AM</div>
          )}
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[120] lg:hidden no-print">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="absolute top-0 right-0 flex h-full w-64 flex-col bg-[var(--fp-panel)] border-l border-[var(--fp-border)] shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-[var(--fp-border)] px-4">
              <span className="text-[15px] font-extrabold text-[var(--fp-gold)]">
                FloorPulse AI
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-lg text-[var(--fp-muted)] hover:bg-slate-500/10"
                aria-label="إغلاق القائمة"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = activePage === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNav(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-semibold ${
                      active
                        ? 'bg-[#0E7490] text-white'
                        : 'text-[var(--fp-muted)] hover:bg-slate-500/10 hover:text-[var(--fp-text)]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-[var(--fp-border)] p-4 text-xs text-[var(--fp-muted)]">
              تصميم وتطوير عبدالله المخلافي
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area — intentionally NO overflow-hidden so sticky elements inside Studio work reliably */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-12 lg:h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--fp-border)] bg-[var(--fp-surface)] px-3 lg:px-5 backdrop-blur-md no-print">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--fp-border)] text-[var(--fp-text)] lg:hidden"
              aria-label="فتح قائمة الأقسام"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="truncate text-[14px] lg:text-[16px] font-bold whitespace-nowrap">
              {activeTitle}
            </h1>
            {activeProjectName && activePage !== 'dashboard' && (
              <span className="hidden md:inline text-xs text-[var(--fp-muted)] truncate max-w-[220px]">
                · {activeProjectName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {storageStatus.state === 'error' && (
              <span
                className="flex items-center gap-1.5 text-xs font-semibold text-red-500 whitespace-nowrap"
                title={storageStatus.message ?? 'خطأ تخزين'}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">تعذر الحفظ المحلي</span>
              </span>
            )}
            {onOpenNewProject && (
              <button
                type="button"
                onClick={onOpenNewProject}
                data-testid="global-new-project-btn"
                className="flex h-9 items-center gap-1.5 rounded-lg bg-[#F5C451] px-3 text-xs font-extrabold text-[#080F1D] hover:brightness-105 whitespace-nowrap shrink-0"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                <span>بدء جديد</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--fp-border)] px-3 text-xs font-semibold text-[var(--fp-text)] hover:bg-slate-500/10 whitespace-nowrap shrink-0"
              aria-label={prefs.theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الداكن'}
            >
              {prefs.theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[var(--fp-gold)]" />
                  <span className="hidden sm:inline">نهاري</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-sky-600" />
                  <span className="hidden sm:inline">داكن</span>
                </>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0 p-3 lg:p-5">
          {children}
        </main>

        <footer className="border-t border-[var(--fp-border)] px-4 py-3 text-center text-xs text-[var(--fp-muted)] no-print">
          FloorPulse AI — تصميم وتطوير عبدالله المخلافي · يعمل محلياً داخل المتصفح عبر IndexedDB
        </footer>
      </div>
    </div>
  );
}
