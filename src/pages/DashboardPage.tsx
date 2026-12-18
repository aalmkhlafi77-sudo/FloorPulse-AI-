import { ArrowLeft, FolderKanban, Layers, Ruler, Sparkles, CalendarCheck } from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { calculateProjectCutting } from '../engines/cutting/cuttingEngine';
import { calculatePricing } from '../engines/pricing/pricingEngine';
import { formatArea, formatCurrency, formatDateEn } from '../utils/format';

interface DashboardPageProps {
  store: FloorPulseStore;
}

export function DashboardPage({ store }: DashboardPageProps) {
  const { projects, catalog, schedules, setActivePage, setActiveProjectId, allScenes } = store;

  const totalRooms = projects.reduce((sum, p) => sum + p.rooms.length, 0);
  const projectSummaries = projects.map((p) => {
    const cut = calculateProjectCutting(p.id, p.rooms, p.config, p.pieceStatuses);
    const price = calculatePricing({
      orderedAreaM2: cut.totalOrderedAreaM2,
      netAreaM2: cut.totalNetAreaM2,
      materialPricePerM2: p.config.materialPricePerM2,
      underlayPricePerM2: p.config.underlayPricePerM2,
      installPricePerM2: p.config.installPricePerM2,
      transportCost: p.config.transportCost,
      discountAmount: p.config.discountAmount,
      vatRatePct: p.config.vatRatePct,
      hasRooms: p.rooms.length > 0,
    });
    return { project: p, cut, price };
  });

  const totalPortfolioArea = projectSummaries.reduce((sum, x) => sum + x.cut.totalNetAreaM2, 0);
  const totalPortfolioValue = projectSummaries.reduce((sum, x) => sum + x.price.grandTotal, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Focused Hero Action Bar */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-2xl font-extrabold tracking-tight text-balance">
              FloorPulse AI — مساحة العمل الهندسية للأرضيات
            </h2>
            <p className="text-sm leading-relaxed text-[var(--fp-muted)]">
              معاينة مكانية بالمنظور الهندسي، حساب وقص الرولات الدقيقة بما في ذلك غرف حرف L، كتالوج خامات محلي، وتتبع القطع برموز QR حقيقية دون الحاجة لخادم خارجي.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActivePage('studio')}
              className="flex items-center gap-2 rounded-xl bg-[#F5C451] px-5 py-2.5 text-sm font-extrabold text-[#080F1D] hover:brightness-105 whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" />
              <span>افتح الاستوديو</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePage('calculator')}
              className="flex items-center gap-2 rounded-xl border border-[var(--fp-border)] px-4 py-2.5 text-sm font-semibold hover:bg-slate-500/10 whitespace-nowrap"
            >
              <Ruler className="h-4 w-4 text-[var(--fp-cyan)]" />
              <span>حاسبة القص</span>
            </button>
          </div>
        </div>
      </section>

      {/* Quiet Key Metrics Row (real local data) */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'المشاريع المحفوظة', value: String(projects.length), meta: `${totalRooms} غرفة`, icon: FolderKanban },
          { label: 'إجمالي المساحة الصافية', value: formatArea(totalPortfolioArea), meta: 'من المشاريع المحلية', icon: Ruler },
          { label: 'إجمالي عروض الأسعار', value: formatCurrency(totalPortfolioValue), meta: 'شامل الضريبة', icon: Layers },
          { label: 'مواعيد التركيب', value: String(schedules.length), meta: `${catalog.length} خامة · ${allScenes.length} مشهد`, icon: CalendarCheck },
        ].map(({ label, value, meta, icon: Icon }) => (
          <div key={label} className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--fp-muted)] mb-2">
              <span>{label}</span>
              <Icon className="h-4 w-4 text-[var(--fp-cyan)]" />
            </div>
            <div className="font-num text-lg font-bold text-[var(--fp-text)]">{value}</div>
            <div className="mt-1 text-[11px] text-[var(--fp-muted)]">{meta}</div>
          </div>
        ))}
      </section>

      {/* Recent Projects Table */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--fp-border)] px-5 py-3.5">
          <h3 className="text-sm font-bold text-[var(--fp-gold)]">المشاريع الحديثة</h3>
          <button
            type="button"
            onClick={() => setActivePage('projects')}
            className="flex items-center gap-1 text-xs font-semibold text-[var(--fp-cyan)] hover:underline"
          >
            إدارة المشاريع <ArrowLeft className="h-3.5 w-3.5" />
          </button>
        </div>

        {projectSummaries.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--fp-muted)]">
            لا توجد مشاريع محفوظة بعد. ابدأ بإنشاء مشروع أو نقل غرفة من الاستوديو.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="border-b border-[var(--fp-border)] bg-[var(--fp-surface-alt)] text-xs text-[var(--fp-muted)]">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">المشروع</th>
                  <th className="px-4 py-2.5 font-semibold">العميل</th>
                  <th className="px-4 py-2.5 font-semibold">الحالة</th>
                  <th className="px-4 py-2.5 font-semibold">المساحة</th>
                  <th className="px-4 py-2.5 font-semibold">الإجمالي</th>
                  <th className="px-4 py-2.5 font-semibold">التحديث</th>
                  <th className="px-4 py-2.5 font-semibold">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--fp-border)]">
                {projectSummaries.map(({ project, cut, price }) => (
                  <tr key={project.id} className="hover:bg-slate-500/5">
                    <td className="px-5 py-3 font-bold">{project.name}</td>
                    <td className="px-4 py-3 text-[var(--fp-muted)]">{project.clientName || '-'}</td>
                    <td className="px-4 py-3 text-xs font-semibold">{project.status}</td>
                    <td className="px-4 py-3 font-num text-xs">{formatArea(cut.totalNetAreaM2)}</td>
                    <td className="px-4 py-3 font-num text-xs font-bold text-[var(--fp-gold)]">
                      {formatCurrency(price.grandTotal)}
                    </td>
                    <td className="px-4 py-3 font-num text-xs text-[var(--fp-muted)]">
                      {formatDateEn(project.updatedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveProjectId(project.id);
                          setActivePage('calculator');
                        }}
                        className="text-xs font-semibold text-[var(--fp-cyan)] hover:underline whitespace-nowrap"
                      >
                        فتح في الحاسبة
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
