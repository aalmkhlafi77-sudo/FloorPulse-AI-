import { ChangeEvent, useMemo, useState } from 'react';
import { Download, Upload, RotateCcw, Sun, Moon, AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { MAX_BACKUP_BYTES } from '../services/images/imagePolicy';
import { detectLegacyV1LocalStorage } from '../services/storage/indexedDb';
import { formatDateEn, triggerDownload } from '../utils/format';

interface SettingsPageProps {
  store: FloorPulseStore;
}

export function SettingsPage({ store }: SettingsPageProps) {
  const {
    prefs,
    setPrefs,
    storageStatus,
    exportBackupValidated,
    restoreBackupJson,
    resetDemoData,
    pushToast,
    projects,
    catalog,
    customScenes,
    schedules,
  } = store;

  const [restoreFeedback, setRestoreFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const legacyInfo = useMemo(() => detectLegacyV1LocalStorage(), []);
  const maxBackupMb = Math.round(MAX_BACKUP_BYTES / 1024 / 1024);

  const handleExport = () => {
    const res = exportBackupValidated();
    if (!res.ok || !res.json) {
      const msg = res.error ?? 'تعذر تصدير النسخة الاحتياطية لأنها غير صالحة للاستعادة أو تتجاوز الحد المسموح.';
      setRestoreFeedback({ kind: 'error', text: msg });
      pushToast('error', msg);
      return;
    }
    const blob = new Blob([res.json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `FloorPulse-AI-Backup-v2-${Date.now()}.json`);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setRestoreFeedback(null);
    pushToast('success', 'تم تصدير نسخة احتياطية كاملة بصيغة JSON (schemaVersion: 2).');
  };

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      setRestoreFeedback({
        kind: 'error',
        text: `حجم الملف يتجاوز الحد الآمن (${maxBackupMb} MB). لم تُمس بياناتك الحالية.`,
      });
      return;
    }
    const text = await file.text();
    const res = await restoreBackupJson(text);
    if (!res.ok) {
      setRestoreFeedback({
        kind: 'error',
        text: res.error ?? 'فشل التحقق من ملف النسخة الاحتياطية. بقيت بياناتك السابقة سليمة تماماً.',
      });
      pushToast('error', 'تم رفض ملف النسخة الاحتياطية التالف.');
      return;
    }
    const msg = res.migrated
      ? 'تم ترحيل بيانات الإصدار السابق واستيرادها ذرياً إلى IndexedDB بنجاح.'
      : 'تمت استعادة النسخة الاحتياطية الكاملة بنجاح عبر معاملة ذرية آمنة.';
    setRestoreFeedback({ kind: 'success', text: msg });
    pushToast('success', msg);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Theme & Storage Status */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-5 space-y-4">
        <h2 className="text-sm font-bold text-[var(--fp-gold)]">المظهر والتخزين المحلي</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">وضع الواجهة</div>
            <p className="text-xs text-[var(--fp-muted)]">تبديل فوري بين الوضع الكحلي الداكن والوضع النهاري.</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPrefs((p) => ({ ...p, theme: 'dark' }))}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                prefs.theme === 'dark' ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]' : 'border-[var(--fp-border)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" /> داكن
            </button>
            <button
              type="button"
              onClick={() => setPrefs((p) => ({ ...p, theme: 'light' }))}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                prefs.theme === 'light' ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]' : 'border-[var(--fp-border)]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" /> نهاري
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--fp-border)] pt-4 md:grid-cols-4 text-center">
          <div className="rounded-xl bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">المشاريع</div>
            <div className="font-num text-base font-bold">{projects.length}</div>
          </div>
          <div className="rounded-xl bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">الخامات</div>
            <div className="font-num text-base font-bold">{catalog.length}</div>
          </div>
          <div className="rounded-xl bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">المشاهد المخصصة</div>
            <div className="font-num text-base font-bold">{customScenes.length}</div>
          </div>
          <div className="rounded-xl bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">المواعيد</div>
            <div className="font-num text-base font-bold">{schedules.length}</div>
          </div>
        </div>

        <div className="text-xs text-[var(--fp-muted)]">
          حالة IndexedDB:{' '}
          <strong className={storageStatus.state === 'error' ? 'text-red-400' : 'text-emerald-400'}>
            {storageStatus.state === 'error'
              ? `خطأ: ${storageStatus.message}`
              : storageStatus.lastSavedAt
                ? `تم الحفظ محلياً (${formatDateEn(storageStatus.lastSavedAt)})`
                : 'جاهز'}
          </strong>
        </div>
      </section>

      {/* Atomic Versioned Backup & Restore */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[var(--fp-gold)]">النسخ الاحتياطي والاستعادة الذرية (schemaVersion: 2)</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--fp-muted)]">
            يتحقق النظام من سلامة كل حقل ونوع بيانات وحدود الأبعاد والأسعار قبل أي كتابة. عند فشل التحقق من ملف تالف أو ناقص، تبقى بياناتك الحالية سليمة دون أي استبدال جزئي. كما يدعم استيراد نسخ FloorPulse AI V2 المصدرة.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="flex items-center gap-2 rounded-xl bg-[#F5C451] px-4 py-2.5 text-xs font-extrabold text-[#080F1D]"
          >
            <Download className="h-4 w-4" /> تصدير نسخة احتياطية كاملة (JSON)
          </button>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--fp-border)] px-4 py-2.5 text-xs font-bold hover:bg-slate-500/10">
            <Upload className="h-4 w-4 text-[var(--fp-cyan)]" />
            <span>استيراد / استعادة نسخة (v2 أو V2 HTML)</span>
            <input type="file" accept=".json,application/json" className="hidden" onChange={handleImport} />
          </label>
        </div>

        {restoreFeedback && (
          <div
            role="alert"
            data-testid="backup-restore-feedback"
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              restoreFeedback.kind === 'error'
                ? 'border-red-500/40 bg-red-500/10 text-red-400'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
            }`}
          >
            {restoreFeedback.kind === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{restoreFeedback.text}</span>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3 text-xs text-[var(--fp-muted)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--fp-cyan)]" />
          <div>
            <strong className="text-[var(--fp-text)]">فحص ترحيل الإصدار V1:</strong> {legacyInfo.summary}{' '}
            يمكنك استيراد ملف JSON المصدّر من V2 مباشرة من زر الاستيراد أعلاه؛ تبقى الأصول والأسعار محفوظة بعد التحقق.
          </div>
        </div>
      </section>

      {/* Safe Reset Demo Data */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-5 space-y-3">
        <h2 className="text-sm font-bold text-[var(--fp-text)]">إعادة ضبط البيانات التجريبية</h2>
        <p className="text-xs text-[var(--fp-muted)]">
          يستعيد المشاريع والخامات الأولية المحلية في IndexedDB ويمسح التعديلات غير المصدّرة. يُنصح بتصدير نسخة احتياطية أولاً.
        </p>
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="flex items-center gap-2 rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/10"
          >
            <RotateCcw className="h-3.5 w-3.5" /> إعادة ضبط البيانات
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-red-400">هل أنت متأكد من مسح البيانات الحالية؟</span>
            <button
              type="button"
              onClick={async () => {
                await resetDemoData();
                setConfirmReset(false);
              }}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
            >
              نعم، إعادة الضبط
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="rounded-lg border border-[var(--fp-border)] px-3 py-1.5 text-xs"
            >
              إلغاء
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
