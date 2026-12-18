import { FormEvent, useMemo, useState } from 'react';
import { Plus, Trash2, Pencil, Printer, Share2, X, ShieldCheck, AlertTriangle } from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { ScheduleRecord, ScheduleStatus } from '../types';
import { buildWhatsAppHref, toEnDigits, uid } from '../utils/format';

interface SchedulePageProps {
  store: FloorPulseStore;
}

const STATUSES: ScheduleStatus[] = ['مجدول', 'في الموقع', 'مكتمل', 'مؤجل'];

export function SchedulePage({ store }: SchedulePageProps) {
  const { projects, schedules, persistSchedules, pushToast } = store;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string>(projects[0]?.id ?? '');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [address, setAddress] = useState('');
  const [installDate, setInstallDate] = useState('2026-12-25');
  const [installTime, setInstallTime] = useState('10:00');
  const [teamName, setTeamName] = useState('الفريق الأول (A)');
  const [warrantyYears, setWarrantyYears] = useState('5');
  const [warrantyTerms, setWarrantyTerms] = useState(
    'يشمل الضمان عيوب التصنيع وتفكك الحواف وثبات الألوان في ظروف الاستخدام الطبيعي. لا يشمل الحروق أو الرطوبة المفرطة.',
  );
  const [status, setStatus] = useState<ScheduleStatus>('مجدول');
  const [activeCertificate, setActiveCertificate] = useState<ScheduleRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setClientName('');
    setClientPhone('');
    setAddress('');
    setInstallDate('2026-12-25');
    setInstallTime('10:00');
    setTeamName('الفريق الأول (A)');
    setWarrantyYears('5');
    setStatus('مجدول');
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !installDate) {
      setError('اسم العميل وتاريخ التركيب مطلوبان.');
      return;
    }
    const years = Number(toEnDigits(warrantyYears));
    if (!Number.isFinite(years) || years < 0 || years > 50) {
      setError('مدة الضمان يجب أن تكون بين 0 و 50 سنة.');
      return;
    }
    setError(null);
    const linked = projects.find((p) => p.id === projectId);
    const record: ScheduleRecord = {
      id: editingId ?? uid('sch'),
      projectId: linked?.id ?? null,
      projectName: linked?.name ?? 'مشروع غير محدد',
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      address: address.trim(),
      installDate,
      installTime,
      teamName: teamName.trim() || 'الفريق الأول',
      warrantyYears: years,
      warrantyTerms: warrantyTerms.trim(),
      status,
      createdAt: new Date().toISOString(),
    };

    const next = editingId
      ? schedules.map((s) => (s.id === editingId ? record : s))
      : [record, ...schedules];
    const ok = await persistSchedules(next);
    if (ok) {
      pushToast('success', editingId ? 'تم تحديث موعد التركيب.' : 'تم حفظ موعد التركيب وشهادة الضمان.');
      resetForm();
    }
  };

  const startEdit = (s: ScheduleRecord) => {
    setEditingId(s.id);
    setProjectId(s.projectId ?? '');
    setClientName(s.clientName);
    setClientPhone(s.clientPhone);
    setAddress(s.address);
    setInstallDate(s.installDate);
    setInstallTime(s.installTime);
    setTeamName(s.teamName);
    setWarrantyYears(String(s.warrantyYears));
    setWarrantyTerms(s.warrantyTerms);
    setStatus(s.status);
  };

  const buildWarrantyMsg = (s: ScheduleRecord) =>
    [
      `شهادة ضمان FloorPulse AI`,
      `المشروع: ${s.projectName}`,
      `العميل: ${s.clientName}`,
      `تاريخ التركيب: ${s.installDate} (${s.installTime})`,
      `الفريق: ${s.teamName}`,
      `مدة الضمان: ${s.warrantyYears} سنوات`,
      `الشروط: ${s.warrantyTerms}`,
    ].join('\n');

  const scheduleConflict = useMemo(() => {
    const cleanTeam = teamName.trim().toLowerCase();
    if (!installDate || !cleanTeam) return null;
    return schedules.find(
      (s) =>
        s.id !== editingId &&
        s.installDate === installDate &&
        s.teamName.trim().toLowerCase() === cleanTeam &&
        s.status !== 'مؤجل',
    ) ?? null;
  }, [schedules, editingId, installDate, teamName]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3 no-print">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--fp-gold)]">
            {editingId ? 'تعديل موعد تركيب' : 'جدولة موعد تركيب وشهادة ضمان'}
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
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">المشروع المرتبط</span>
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs">
                <option value="">بدون مشروع</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">اسم العميل *</span>
              <input value={clientName} onChange={(e) => setClientName(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">رقم الجوال</span>
              <input lang="en-US" dir="ltr" inputMode="tel" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} placeholder="9665XXXXXXXX" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الفريق الفني</span>
              <input value={teamName} onChange={(e) => setTeamName(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">تاريخ التركيب *</span>
              <input type="date" lang="en-US" dir="ltr" value={installDate} onChange={(e) => setInstallDate(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
              <span className="block text-[10px] font-num text-[var(--fp-muted)]">{installDate || '-'}</span>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الوقت</span>
              <input type="time" lang="en-US" dir="ltr" value={installTime} onChange={(e) => setInstallTime(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
              <span className="block text-[10px] font-num text-[var(--fp-muted)]">{installTime || '-'}</span>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الضمان (سنوات)</span>
              <input type="number" lang="en-US" dir="ltr" inputMode="numeric" min="0" max="50" value={warrantyYears} onChange={(e) => setWarrantyYears(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">حالة الموعد</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as ScheduleStatus)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs">
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>
          {scheduleConflict && (
            <div
              role="status"
              data-testid="schedule-conflict-warning"
              className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                تنبيه تعارض: الفريق «{scheduleConflict.teamName}» محجوز في التاريخ{' '}
                <span className="font-num">{scheduleConflict.installDate}</span> لمشروع «{scheduleConflict.projectName}» ({scheduleConflict.clientName}).
              </span>
            </div>
          )}
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="عنوان الموقع..." className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-3 py-2 text-xs" />
          <textarea rows={2} value={warrantyTerms} onChange={(e) => setWarrantyTerms(e.target.value)} placeholder="شروط الضمان..." className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-3 py-2 text-xs" />
          {error && <p role="alert" className="text-xs font-semibold text-red-400">{error}</p>}
          <button type="submit" className="flex items-center gap-2 rounded-lg bg-[#F5C451] px-4 py-2 text-xs font-extrabold text-[#080F1D]">
            <Plus className="h-4 w-4" />
            <span>{editingId ? 'حفظ التعديلات' : 'حفظ الموعد'}</span>
          </button>
        </form>
      </section>

      {/* Printable Warranty Certificate Preview */}
      {activeCertificate && (
        <section className="rounded-2xl border-2 border-[var(--fp-gold)]/60 bg-[var(--fp-surface)] p-6 space-y-4 print-card">
          <div className="flex items-start justify-between gap-4 border-b border-[var(--fp-border)] pb-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-8 w-8 text-[var(--fp-gold)]" />
              <div>
                <h3 className="text-lg font-extrabold">شهادة ضمان تركيب وتوريد — FloorPulse AI</h3>
                <p className="text-xs text-[var(--fp-muted)]">الرقم المرجعي: <span className="font-num">{activeCertificate.id}</span></p>
              </div>
            </div>
            <div className="flex gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="flex items-center gap-1.5 rounded-lg bg-[#F5C451] px-3 py-1.5 text-xs font-bold text-[#080F1D]">
                <Printer className="h-3.5 w-3.5" /> طباعة
              </button>
              <a
                href={buildWhatsAppHref(buildWarrantyMsg(activeCertificate), activeCertificate.clientPhone)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#080F1D]"
              >
                <Share2 className="h-3.5 w-3.5" /> واتساب
              </a>
              <button type="button" onClick={() => setActiveCertificate(null)} className="rounded-lg border border-[var(--fp-border)] p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
            <div><span className="block text-[11px] text-[var(--fp-muted)]">العميل</span><strong>{activeCertificate.clientName}</strong></div>
            <div><span className="block text-[11px] text-[var(--fp-muted)]">المشروع</span><strong>{activeCertificate.projectName}</strong></div>
            <div><span className="block text-[11px] text-[var(--fp-muted)]">تاريخ التركيب</span><strong className="font-num">{activeCertificate.installDate}</strong></div>
            <div><span className="block text-[11px] text-[var(--fp-muted)]">مدة الضمان</span><strong className="font-num text-[var(--fp-gold)]">{activeCertificate.warrantyYears} سنوات</strong></div>
          </div>
          <p className="text-xs leading-relaxed text-[var(--fp-muted)]">{activeCertificate.warrantyTerms}</p>
        </section>
      )}

      <section className="space-y-2.5 no-print">
        {schedules.map((s) => (
          <article
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4"
          >
            <div className="space-y-0.5">
              <div className="text-sm font-bold">{s.clientName} · <span className="text-[var(--fp-gold)]">{s.projectName}</span></div>
              <div className="text-xs text-[var(--fp-muted)]">
                <span className="font-num">{s.installDate} {s.installTime}</span> · {s.teamName} · ضمان <span className="font-num">{s.warrantyYears}</span> سنوات · {s.status}
              </div>
              {s.address && <div className="text-[11px] text-[var(--fp-muted)]">{s.address}</div>}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button type="button" onClick={() => setActiveCertificate(s)} className="rounded-lg border border-[var(--fp-gold)]/50 bg-amber-500/10 px-3 py-1.5 font-semibold text-[var(--fp-gold)]">
                شهادة الضمان
              </button>
              <a
                href={buildWhatsAppHref(buildWarrantyMsg(s), s.clientPhone)}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 font-semibold text-emerald-400"
              >
                واتساب
              </a>
              <button type="button" onClick={() => startEdit(s)} className="p-1.5 text-[var(--fp-muted)] hover:text-[var(--fp-text)]" aria-label="تعديل">
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await persistSchedules(schedules.filter((x) => x.id !== s.id));
                  pushToast('info', 'تم حذف الموعد.');
                }}
                className="p-1.5 text-red-400 hover:underline"
                aria-label="حذف"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
