import { FormEvent, useState } from 'react';
import { Plus, Copy, Trash2, Ruler, Pencil, X } from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { FlooringSystem, ProjectRecord, ProjectStatus } from '../types';
import { calculateProjectCutting, parseStrictNumber } from '../engines/cutting/cuttingEngine';
import { calculatePricing } from '../engines/pricing/pricingEngine';
import { FLOORING_SYSTEM_LABELS } from '../engines/flooring/flooringSystemsEngine';
import { formatArea, formatCurrency, formatDateEn, generateQuoteNumber, uid } from '../utils/format';
import { EnglishNumberInput } from '../components/common/EnglishInputs';

interface ProjectsPageProps {
  store: FloorPulseStore;
}

const STATUSES: ProjectStatus[] = ['مسودة', 'مُرسل للعميل', 'معتمد', 'قيد التنفيذ', 'مكتمل'];

export function ProjectsPage({ store }: ProjectsPageProps) {
  const { projects, activeProjectId, setActiveProjectId, persistProjects, setActivePage, pushToast } = store;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('مسودة');
  const [flooringSystem, setFlooringSystem] = useState<FlooringSystem>('roll');
  const [validityDays, setValidityDays] = useState('14');
  const [paymentTerms, setPaymentTerms] = useState('50% عند التعميد و 50% عند التسليم');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setClientName('');
    setClientPhone('');
    setStatus('مسودة');
    setFlooringSystem('roll');
    setValidityDays('14');
    setPaymentTerms('50% عند التعميد و 50% عند التسليم');
    setNotes('');
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('اسم المشروع مطلوب.');
      return;
    }
    setError(null);
    const now = new Date().toISOString();
    const vDays = Math.max(1, Math.min(365, Math.round(parseStrictNumber(validityDays) ?? 14)));

    if (editingId) {
      const next = projects.map((p) =>
        p.id === editingId
          ? {
              ...p,
              name: name.trim(),
              clientName: clientName.trim(),
              clientPhone: clientPhone.trim(),
              status,
              validityDays: vDays,
              paymentTerms: paymentTerms.trim(),
              notes: notes.trim(),
              config: { ...p.config, flooringSystem },
              updatedAt: now,
            }
          : p,
      );
      const ok = await persistProjects(next);
      if (ok) {
        pushToast('success', 'تم تحديث بيانات المشروع.');
        resetForm();
      }
      return;
    }

    const created: ProjectRecord = {
      id: uid('proj'),
      name: name.trim(),
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      status,
      quoteNumber: generateQuoteNumber(projects.length + 1),
      validityDays: vDays,
      paymentTerms: paymentTerms.trim(),
      notes: notes.trim(),
      config: {
        flooringSystem,
        rollWidthM: 4,
        rollLengthM: 25,
        allowAutoRotate: flooringSystem !== 'mosque',
        allowSeams: true,
        patternRepeatM: 0,
        cuttingAllowanceM: 0,
        materialPricePerM2: 85,
        underlayPricePerM2: flooringSystem === 'area_rug' || flooringSystem === 'tiles' ? 0 : 15,
        installPricePerM2: flooringSystem === 'area_rug' ? 0 : 12,
        transportCost: 250,
        discountAmount: 0,
        vatRatePct: 15,
      },
      rooms: [],
      pieceStatuses: {},
      createdAt: now,
      updatedAt: now,
    };
    const ok = await persistProjects([created, ...projects], created.id);
    if (ok) {
      pushToast('success', `تم إنشاء مشروع "${created.name}" (${created.quoteNumber}).`);
      resetForm();
    }
  };

  const duplicateProject = async (p: ProjectRecord) => {
    const now = new Date().toISOString();
    const copy: ProjectRecord = {
      ...p,
      id: uid('proj'),
      name: `${p.name} (نسخة)`,
      quoteNumber: generateQuoteNumber(projects.length + 1),
      rooms: p.rooms.map((r) => ({ ...r, id: uid('room') })),
      pieceStatuses: {},
      createdAt: now,
      updatedAt: now,
    };
    const ok = await persistProjects([copy, ...projects], copy.id);
    if (ok) pushToast('success', `تم نسخ المشروع إلى "${copy.name}".`);
  };

  const deleteProject = async (id: string) => {
    const next = projects.filter((p) => p.id !== id);
    const nextActive = activeProjectId === id ? (next[0]?.id ?? null) : activeProjectId;
    const ok = await persistProjects(next, nextActive);
    if (ok) pushToast('info', 'تم حذف المشروع.');
  };

  const startEdit = (p: ProjectRecord) => {
    setEditingId(p.id);
    setName(p.name);
    setClientName(p.clientName);
    setClientPhone(p.clientPhone);
    setStatus(p.status);
    setFlooringSystem(p.config.flooringSystem ?? 'roll');
    setValidityDays(String(p.validityDays ?? 14));
    setPaymentTerms(p.paymentTerms ?? '50% عند التعميد و 50% عند التسليم');
    setNotes(p.notes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--fp-gold)]">
            {editingId ? 'تعديل مشروع' : 'إنشاء مشروع جديد'}
          </h2>
          {editingId && (
            <button type="button" onClick={resetForm} className="flex items-center gap-1 text-xs text-[var(--fp-muted)]">
              <X className="h-3.5 w-3.5" /> إلغاء
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">اسم المشروع *</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="فيلا النرجس" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">اسم العميل</span>
              <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="الاسم الكامل" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">رقم الجوال</span>
              <input lang="en-US" dir="ltr" inputMode="tel" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} placeholder="9665XXXXXXXX" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">نظام الأرضية</span>
              <select value={flooringSystem} onChange={(e) => setFlooringSystem(e.target.value as FlooringSystem)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs">
                {(Object.keys(FLOORING_SYSTEM_LABELS) as FlooringSystem[]).map((sys) => (
                  <option key={sys} value={sys}>{FLOORING_SYSTEM_LABELS[sys]}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الحالة</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs">
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">صلاحية العرض (يوم)</span>
              <EnglishNumberInput integer value={validityDays} onValueChange={setValidityDays} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
            </label>
            <label className="space-y-1 lg:col-span-2">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">شروط الدفع</span>
              <input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs" />
            </label>
          </div>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات المشروع..." className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-3 py-2 text-xs" />
          {error && <p role="alert" className="text-xs font-semibold text-red-400">{error}</p>}
          <button type="submit" className="flex items-center gap-2 rounded-lg bg-[#0E7490] px-4 py-2 text-xs font-bold text-white hover:brightness-110">
            <Plus className="h-4 w-4" />
            <span>{editingId ? 'حفظ التعديلات' : 'إنشاء المشروع'}</span>
          </button>
        </form>
      </section>

      <section className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {projects.map((p) => {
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
          const isCurrent = p.id === activeProjectId;
          const sys = p.config.flooringSystem ?? 'roll';

          return (
            <article
              key={p.id}
              className={`flex flex-col rounded-2xl border bg-[var(--fp-surface)] p-4 space-y-3 ${
                isCurrent ? 'border-[var(--fp-gold)]' : 'border-[var(--fp-border)]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-[var(--fp-muted)]">
                    <span className="font-num font-bold text-[var(--fp-cyan)]">{p.quoteNumber || generateQuoteNumber(1)}</span>
                    <span>· {FLOORING_SYSTEM_LABELS[sys]}</span>
                  </div>
                  <h3 className="truncate text-base font-bold">{p.name}</h3>
                  <p className="text-xs text-[var(--fp-muted)]">
                    {p.clientName || 'بدون عميل'} · {p.status} · <span className="font-num">{formatDateEn(p.updatedAt)}</span>
                  </p>
                </div>
                {p.previewImageUrl && (
                  <img src={p.previewImageUrl} alt="معاينة" className="h-12 w-20 shrink-0 rounded-lg object-cover border border-[var(--fp-border)]" referrerPolicy="no-referrer" />
                )}
              </div>

              {p.notes && <p className="text-xs text-[var(--fp-muted)]">{p.notes}</p>}

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--fp-surface-alt)] p-2.5 text-center">
                <div>
                  <div className="text-[10px] text-[var(--fp-muted)]">الغرف</div>
                  <div className="font-num text-sm font-bold">{p.rooms.length}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--fp-muted)]">الصافي</div>
                  <div className="font-num text-sm font-bold text-[var(--fp-cyan)]">{formatArea(cut.totalNetAreaM2)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--fp-muted)]">الإجمالي</div>
                  <div className="font-num text-sm font-bold text-[var(--fp-gold)]">{formatCurrency(price.grandTotal)}</div>
                </div>
              </div>

              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveProjectId(p.id);
                    setActivePage('calculator');
                  }}
                  className="flex items-center gap-1.5 rounded-lg bg-[#F5C451] px-3 py-1.5 text-xs font-bold text-[#080F1D]"
                >
                  <Ruler className="h-3.5 w-3.5" /> فتح في الحاسبة
                </button>
                <div className="flex items-center gap-2 text-xs">
                  <button type="button" onClick={() => startEdit(p)} className="flex items-center gap-1 text-[var(--fp-muted)] hover:text-[var(--fp-text)]">
                    <Pencil className="h-3.5 w-3.5" /> تعديل
                  </button>
                  <button type="button" onClick={() => duplicateProject(p)} className="flex items-center gap-1 text-[var(--fp-muted)] hover:text-[var(--fp-text)]">
                    <Copy className="h-3.5 w-3.5" /> نسخ
                  </button>
                  <button type="button" onClick={() => deleteProject(p.id)} className="flex items-center gap-1 text-red-400 hover:underline">
                    <Trash2 className="h-3.5 w-3.5" /> حذف
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
