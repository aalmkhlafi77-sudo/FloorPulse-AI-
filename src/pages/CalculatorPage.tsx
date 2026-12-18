import { FormEvent, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Printer,
  Share2,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import {
  calculateProjectCutting,
  parseStrictNumber,
  roomNetArea,
  validateRollConfig,
  validateRoomInput,
} from '../engines/cutting/cuttingEngine';
import { calculatePricing, validatePricingInput } from '../engines/pricing/pricingEngine';
import { CuttingDiagram } from '../components/calculator/CuttingDiagram';
import { RoomInput, RoomShape } from '../types';
import { buildWhatsAppHref, formatArea, formatCurrency, formatNum, uid } from '../utils/format';

interface CalculatorPageProps {
  store: FloorPulseStore;
}

export function CalculatorPage({ store }: CalculatorPageProps) {
  const { projects, activeProject, setActiveProjectId, updateActiveProject, pushToast } = store;

  const [roomName, setRoomName] = useState('');
  const [roomShape, setRoomShape] = useState<RoomShape>('rect');
  const [roomLen, setRoomLen] = useState('6');
  const [roomWid, setRoomWid] = useState('4');
  const [cutLen, setCutLen] = useState('0');
  const [cutWid, setCutWid] = useState('0');
  const [formError, setFormError] = useState<string | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  const cuttingSummary = useMemo(() => {
    if (!activeProject) return null;
    return calculateProjectCutting(
      activeProject.id,
      activeProject.rooms,
      activeProject.config,
      activeProject.pieceStatuses,
    );
  }, [activeProject]);

  const pricingSummary = useMemo(() => {
    if (!activeProject || !cuttingSummary) return null;
    return calculatePricing({
      orderedAreaM2: cuttingSummary.totalOrderedAreaM2,
      netAreaM2: cuttingSummary.totalNetAreaM2,
      materialPricePerM2: activeProject.config.materialPricePerM2,
      underlayPricePerM2: activeProject.config.underlayPricePerM2,
      installPricePerM2: activeProject.config.installPricePerM2,
      transportCost: activeProject.config.transportCost,
      discountAmount: activeProject.config.discountAmount,
      vatRatePct: activeProject.config.vatRatePct,
      hasRooms: activeProject.rooms.length > 0,
    });
  }, [activeProject, cuttingSummary]);

  if (!activeProject || !cuttingSummary || !pricingSummary) {
    return (
      <div className="mx-auto max-w-4xl rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-10 text-center space-y-3">
        <p className="text-sm text-[var(--fp-muted)]">لا يوجد مشروع نشط حالياً.</p>
        <button
          type="button"
          onClick={() => store.setActivePage('projects')}
          className="rounded-lg bg-[#F5C451] px-4 py-2 text-xs font-bold text-[#080F1D]"
        >
          إنشاء مشروع جديد
        </button>
      </div>
    );
  }

  const updateNumericConfig = (key: keyof typeof activeProject.config, raw: string) => {
    const num = parseStrictNumber(raw);
    if (num === null) {
      setConfigError('قيمة غير رقمية أو فارغة؛ لم يتم تعديل الإعدادات.');
      return;
    }

    const candidate = { ...activeProject.config, [key]: num };
    const rollCheck = validateRollConfig(candidate);
    if (!rollCheck.ok) {
      setConfigError(rollCheck.error ?? 'إعدادات الرول غير صالحة.');
      return;
    }
    const priceCheck = validatePricingInput(candidate);
    if (!priceCheck.ok) {
      setConfigError(priceCheck.error ?? 'قيم التسعير غير صالحة.');
      return;
    }

    setConfigError(null);
    void updateActiveProject((p) => ({ ...p, config: candidate }));
  };

  const handleAddRoom = async (e: FormEvent) => {
    e.preventDefault();
    const len = parseStrictNumber(roomLen);
    const wid = parseStrictNumber(roomWid);
    const cLen = roomShape === 'lshape' ? parseStrictNumber(cutLen) : 0;
    const cWid = roomShape === 'lshape' ? parseStrictNumber(cutWid) : 0;

    if (len === null || wid === null || cLen === null || cWid === null) {
      setFormError('رفض الإدخال: يجب إدخال أرقام صالحة ومحدودة في جميع حقول الأبعاد.');
      return;
    }

    const check = validateRoomInput({
      name: roomName,
      shape: roomShape,
      lengthM: len,
      widthM: wid,
      cutLengthM: cLen,
      cutWidthM: cWid,
    });
    if (!check.ok) {
      setFormError(check.error ?? 'أبعاد غير صالحة.');
      return;
    }

    setFormError(null);
    const newRoom: RoomInput = {
      id: uid('room'),
      name: roomName.trim() || `غرفة ${activeProject.rooms.length + 1}`,
      shape: roomShape,
      lengthM: len,
      widthM: wid,
      cutLengthM: roomShape === 'lshape' ? cLen : 0,
      cutWidthM: roomShape === 'lshape' ? cWid : 0,
      status: 'قيد الانتظار',
    };
    const ok = await updateActiveProject((p) => ({ ...p, rooms: [...p.rooms, newRoom] }));
    if (ok) {
      setRoomName('');
      pushToast('success', `تمت إضافة "${newRoom.name}" (${formatArea(roomNetArea(newRoom))}).`);
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    await updateActiveProject((p) => ({
      ...p,
      rooms: p.rooms.filter((r) => r.id !== roomId),
    }));
  };

  const quoteMessage = [
    `عرض سعر FloorPulse AI`,
    `المشروع: ${activeProject.name}`,
    activeProject.clientName ? `العميل: ${activeProject.clientName}` : null,
    `المساحة الصافية: ${formatArea(cuttingSummary.totalNetAreaM2)}`,
    `الكمية المطلوبة (شرائح الرول): ${formatArea(cuttingSummary.totalOrderedAreaM2)}`,
    `الهدر: ${formatArea(cuttingSummary.totalWasteAreaM2)} (${formatNum(cuttingSummary.totalWastePct, 1)}%)`,
    `قيمة الخامة: ${formatCurrency(pricingSummary.materialCost)}`,
    `اللباد (${formatCurrency(pricingSummary.underlayCost)}) + التركيب (${formatCurrency(pricingSummary.installCost)})`,
    `النقل: ${formatCurrency(pricingSummary.transportCost)}`,
    pricingSummary.discountAmount > 0 ? `الخصم: -${formatCurrency(pricingSummary.discountAmount)}` : null,
    `الضريبة (${activeProject.config.vatRatePct}%): ${formatCurrency(pricingSummary.vatAmount)}`,
    `الإجمالي النهائي: ${formatCurrency(pricingSummary.grandTotal)}`,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      {/* Active Project Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--fp-muted)]">
            <span>المشروع النشط:</span>
            <select
              value={activeProject.id}
              onChange={(e) => setActiveProjectId(e.target.value)}
              className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-3 py-1.5 text-xs font-bold text-[var(--fp-text)]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.rooms.length} غرفة)
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-lg border border-[var(--fp-border)] px-3 py-1.5 text-xs font-semibold hover:bg-slate-500/10"
          >
            <Printer className="h-3.5 w-3.5" /> طباعة / PDF
          </button>
          <a
            href={buildWhatsAppHref(quoteMessage, activeProject.clientPhone)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#080F1D] hover:brightness-105"
          >
            <Share2 className="h-3.5 w-3.5" /> إرسال عرض WhatsApp
          </a>
        </div>
      </section>

      {/* Printable Header */}
      <div className="hidden print-only border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-xl font-extrabold text-slate-900">FloorPulse AI — عرض سعر ومخطط قص</h2>
        <p className="text-sm text-slate-600">
          المشروع: {activeProject.name} | العميل: {activeProject.clientName || '-'} | الهاتف: {activeProject.clientPhone || '-'}
        </p>
      </div>

      {/* Roll & Pricing Parameters */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3 print-card">
        <h3 className="text-sm font-bold text-[var(--fp-gold)]">إعدادات الرول والتسعير المالي</h3>

        {configError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-400"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{configError}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
          {[
            { label: 'عرض الرول (m)', key: 'rollWidthM' as const, step: '0.1', val: activeProject.config.rollWidthM },
            { label: 'طول الرول (m)', key: 'rollLengthM' as const, step: '0.5', val: activeProject.config.rollLengthM },
            { label: 'تكرار النقشة (m)', key: 'patternRepeatM' as const, step: '0.05', val: activeProject.config.patternRepeatM },
            { label: 'سماحية القص (m)', key: 'cuttingAllowanceM' as const, step: '0.05', val: activeProject.config.cuttingAllowanceM },
            { label: 'سعر الخامة (SAR/m²)', key: 'materialPricePerM2' as const, step: '0.5', val: activeProject.config.materialPricePerM2 },
            { label: 'اللباد (SAR/m²)', key: 'underlayPricePerM2' as const, step: '0.5', val: activeProject.config.underlayPricePerM2 },
            { label: 'التركيب (SAR/m²)', key: 'installPricePerM2' as const, step: '0.5', val: activeProject.config.installPricePerM2 },
            { label: 'النقل (SAR)', key: 'transportCost' as const, step: '10', val: activeProject.config.transportCost },
            { label: 'الخصم (SAR)', key: 'discountAmount' as const, step: '10', val: activeProject.config.discountAmount },
            { label: 'الضريبة (%)', key: 'vatRatePct' as const, step: '1', val: activeProject.config.vatRatePct },
          ].map(({ label, key, step, val }) => (
            <label key={key} className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">{label}</span>
              <input
                type="number"
                step={step}
                value={val}
                onChange={(e) => updateNumericConfig(key, e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={activeProject.config.allowAutoRotate}
            onChange={(e) =>
              void updateActiveProject((p) => ({
                ...p,
                config: { ...p.config, allowAutoRotate: e.target.checked },
              }))
            }
            className="h-4 w-4 accent-[#F5C451]"
          />
          <span>السماح بالتدوير التلقائي (عند عدم وجود قيد لاتجاه الوبرة) لتقليل الهدر</span>
        </label>
      </section>

      {/* Add Room Form */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3 no-print">
        <h3 className="text-sm font-bold text-[var(--fp-gold)]">إضافة غرفة (مستطيلة أو حرف L بأبعاد فعلية)</h3>
        <form onSubmit={handleAddRoom} className="space-y-3" noValidate>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">اسم الغرفة</span>
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="مثال: صالة L رئيسية"
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الشكل الهندسي</span>
              <select
                value={roomShape}
                onChange={(e) => setRoomShape(e.target.value as RoomShape)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
              >
                <option value="rect">مستطيلة / مربعة</option>
                <option value="lshape">حرف L (اقتطاع دقيق)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الطول الكلي (m)</span>
              <input
                type="number"
                step="0.1"
                value={roomLen}
                onChange={(e) => setRoomLen(e.target.value)}
                aria-label="الطول الكلي"
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">العرض الكلي (m)</span>
              <input
                type="number"
                step="0.1"
                value={roomWid}
                onChange={(e) => setRoomWid(e.target.value)}
                aria-label="العرض الكلي"
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
          </div>

          {roomShape === 'lshape' && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">طول الجزء المقتطع (m)</span>
                <input
                  type="number"
                  step="0.1"
                  value={cutLen}
                  onChange={(e) => setCutLen(e.target.value)}
                  aria-label="طول الجزء المقتطع"
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">عرض الجزء المقتطع (m)</span>
                <input
                  type="number"
                  step="0.1"
                  value={cutWid}
                  onChange={(e) => setCutWid(e.target.value)}
                  aria-label="عرض الجزء المقتطع"
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              data-testid="calculator-form-error"
              className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-400"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <button
            type="submit"
            className="flex items-center gap-2 rounded-lg bg-[#0E7490] px-4 py-2 text-xs font-bold text-white hover:brightness-110"
          >
            <Plus className="h-4 w-4" /> إضافة الغرفة إلى المشروع
          </button>
        </form>
      </section>

      {/* Rooms Table */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] overflow-hidden print-card">
        <div className="flex items-center justify-between border-b border-[var(--fp-border)] px-4 py-3">
          <h3 className="text-sm font-bold text-[var(--fp-gold)]">الغرف المسجلة ({activeProject.rooms.length})</h3>
          {activeProject.previewImageUrl && (
            <img
              src={activeProject.previewImageUrl}
              alt="معاينة الغرفة المربوطة من الاستوديو"
              className="h-10 w-16 rounded border border-[var(--fp-border)] object-cover"
              referrerPolicy="no-referrer"
            />
          )}
        </div>
        {cuttingSummary.rooms.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--fp-muted)]">
            لم تتم إضافة غرف بعد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[var(--fp-border)] bg-[var(--fp-surface-alt)] text-[var(--fp-muted)]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">الغرفة</th>
                  <th className="px-3 py-2.5 font-semibold">الشكل</th>
                  <th className="px-3 py-2.5 font-semibold">الأبعاد</th>
                  <th className="px-3 py-2.5 font-semibold">الصافي</th>
                  <th className="px-3 py-2.5 font-semibold">كمية الرول</th>
                  <th className="px-3 py-2.5 font-semibold">الهدر</th>
                  <th className="px-3 py-2.5 font-semibold">الاتجاه</th>
                  <th className="px-3 py-2.5 font-semibold no-print">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--fp-border)]">
                {cuttingSummary.rooms.map((rp) => {
                  const r = activeProject.rooms.find((x) => x.id === rp.roomId)!;
                  return (
                    <tr key={rp.roomId} className="hover:bg-slate-500/5">
                      <td className="px-4 py-2.5 font-bold">
                        {rp.roomName}
                        {r.materialName && (
                          <div className="text-[10px] font-normal text-[var(--fp-muted)]">{r.materialName}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">{rp.shape === 'lshape' ? 'حرف L' : 'مستطيلة'}</td>
                      <td className="px-3 py-2.5 font-num">
                        {r.lengthM}×{r.widthM}m
                        {rp.shape === 'lshape' && (
                          <span className="text-red-400"> (-{r.cutLengthM}×{r.cutWidthM}m)</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-num font-bold text-[var(--fp-cyan)]">{formatArea(rp.netAreaM2)}</td>
                      <td className="px-3 py-2.5 font-num font-semibold">{formatArea(rp.orderedAreaM2)}</td>
                      <td className="px-3 py-2.5 font-num text-amber-500">
                        {formatArea(rp.wasteAreaM2)} ({formatNum(rp.wastePct, 1)}%)
                      </td>
                      <td className="px-3 py-2.5">{rp.orientation === 'rotated' ? 'مُدوّر' : 'افتراضي'}</td>
                      <td className="px-3 py-2.5 no-print">
                        <button
                          type="button"
                          onClick={() => handleDeleteRoom(rp.roomId)}
                          aria-label={`حذف غرفة ${rp.roomName}`}
                          className="rounded p-1.5 text-red-400 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Summary KPIs & Pricing Breakdown */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3 print-card">
        <h3 className="text-sm font-bold text-[var(--fp-gold)]">ملخص الكميات والتكلفة التفصيلي</h3>

        {(cuttingSummary.warnings.length > 0 || pricingSummary.warnings.length > 0) && (
          <div className="space-y-1.5">
            {[...cuttingSummary.warnings, ...pricingSummary.warnings].map((w, i) => (
              <div
                key={i}
                className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          {[
            { label: 'المساحة الصافية', value: formatArea(cuttingSummary.totalNetAreaM2), sub: 'أساس اللباد والتركيب', accent: false },
            { label: 'الكمية المشتراة (رول)', value: formatArea(cuttingSummary.totalOrderedAreaM2), sub: 'أساس تكلفة الخامة', accent: false },
            { label: 'إجمالي الهدر', value: `${formatArea(cuttingSummary.totalWasteAreaM2)}`, sub: `${formatNum(cuttingSummary.totalWastePct, 1)}%`, accent: false },
            { label: 'الخامة (الرولات)', value: formatCurrency(pricingSummary.materialCost), sub: `${activeProject.config.materialPricePerM2} SAR/m²`, accent: false },
            { label: 'اللباد العازل', value: formatCurrency(pricingSummary.underlayCost), sub: `${activeProject.config.underlayPricePerM2} SAR/m² صافي`, accent: false },
            { label: 'التركيب', value: formatCurrency(pricingSummary.installCost), sub: `${activeProject.config.installPricePerM2} SAR/m² صافي`, accent: false },
            { label: `الضريبة (${activeProject.config.vatRatePct}%)`, value: formatCurrency(pricingSummary.vatAmount), sub: `نقل ${formatCurrency(pricingSummary.transportCost)}`, accent: false },
            { label: 'الإجمالي النهائي', value: formatCurrency(pricingSummary.grandTotal), sub: `قبل الضريبة ${formatCurrency(pricingSummary.subtotalBeforeTax)}`, accent: true },
          ].map(({ label, value, sub, accent }) => (
            <div
              key={label}
              className={`rounded-xl border p-3 ${
                accent
                  ? 'border-[var(--fp-gold)]/50 bg-amber-500/10'
                  : 'border-[var(--fp-border)] bg-[var(--fp-surface-alt)]'
              }`}
            >
              <div className="text-[11px] text-[var(--fp-muted)]">{label}</div>
              <div className={`mt-1 font-num text-base font-bold ${accent ? 'text-[var(--fp-gold)]' : 'text-[var(--fp-text)]'}`}>
                {value}
              </div>
              <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">{sub}</div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>يتم تقريب كل بند مالي إلى منزلتين عشريتين مع فصل صافي التركيب عن كمية الرول المشتراة.</span>
        </div>
      </section>

      {/* Scrollable/Zoomable Cutting Diagram */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3 print-card">
        <h3 className="text-sm font-bold text-[var(--fp-gold)]">مخطط قص الرولات والشرائح والبواقي</h3>
        <CuttingDiagram summary={cuttingSummary} />
      </section>
    </div>
  );
}
