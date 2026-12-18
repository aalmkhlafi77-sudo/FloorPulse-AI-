import { FormEvent, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Printer,
  Share2,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Pencil,
  X,
  RotateCcw,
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
import {
  calculateAreaRugSystem,
  calculateMosqueSystem,
  calculateProjectExtras,
  calculateTileSystem,
  FLOORING_SYSTEM_LABELS,
  MOSQUE_ROW_WIDTHS,
  RUG_FINISHING_LABELS,
  RUG_SHAPE_LABELS,
  TILE_PATTERN_LABELS,
  TILE_PATTERN_WASTE_PCT,
} from '../engines/flooring/flooringSystemsEngine';
import { CuttingDiagram } from '../components/calculator/CuttingDiagram';
import {
  AreaRugShape,
  FlooringSystem,
  PileDirection,
  ProjectConfig,
  RoomInput,
  RoomShape,
  RugFinishingType,
  TilePattern,
} from '../types';
import {
  buildWhatsAppHref,
  formatArea,
  formatCurrency,
  formatIntEn,
  formatNum,
  generateQuoteNumber,
  uid,
} from '../utils/format';

interface CalculatorPageProps {
  store: FloorPulseStore;
}

const SYSTEM_ORDER: FlooringSystem[] = ['roll', 'mosque', 'tiles', 'area_rug'];

export function CalculatorPage({ store }: CalculatorPageProps) {
  const { projects, activeProject, setActiveProjectId, updateActiveProject, pushToast } = store;

  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [roomName, setRoomName] = useState('');
  const [roomShape, setRoomShape] = useState<RoomShape>('rect');
  const [roomLen, setRoomLen] = useState('6');
  const [roomWid, setRoomWid] = useState('4');
  const [cutLen, setCutLen] = useState('0');
  const [cutWid, setCutWid] = useState('0');
  const [pileOverride, setPileOverride] = useState<'inherit' | PileDirection>('inherit');
  const [colCount, setColCount] = useState('0');
  const [colArea, setColArea] = useState('0.36');
  const [rugShape, setRugShape] = useState<AreaRugShape>('rect');
  const [rugQty, setRugQty] = useState('1');
  const [formError, setFormError] = useState<string | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  const system: FlooringSystem = activeProject?.config.flooringSystem ?? 'roll';

  const cuttingSummary = useMemo(() => {
    if (!activeProject) return null;
    return calculateProjectCutting(
      activeProject.id,
      activeProject.rooms,
      activeProject.config,
      activeProject.pieceStatuses,
    );
  }, [activeProject]);

  const tileSummary = useMemo(() => {
    if (!activeProject || system !== 'tiles') return null;
    return calculateTileSystem(activeProject.rooms, activeProject.config);
  }, [activeProject, system]);

  const mosqueSummary = useMemo(() => {
    if (!activeProject || system !== 'mosque') return null;
    return calculateMosqueSystem(activeProject.rooms, activeProject.config);
  }, [activeProject, system]);

  const rugSummary = useMemo(() => {
    if (!activeProject || system !== 'area_rug') return null;
    return calculateAreaRugSystem(activeProject.rooms, activeProject.config);
  }, [activeProject, system]);

  const effectiveAreas = useMemo(() => {
    if (!cuttingSummary) return { ordered: 0, net: 0, waste: 0, wastePct: 0 };
    if (system === 'tiles' && tileSummary) {
      const waste = Math.max(0, tileSummary.totalOrderedAreaM2 - tileSummary.totalNetAreaM2);
      const wastePct = tileSummary.totalOrderedAreaM2 > 0 ? (waste / tileSummary.totalOrderedAreaM2) * 100 : 0;
      return {
        ordered: tileSummary.totalOrderedAreaM2,
        net: tileSummary.totalNetAreaM2,
        waste,
        wastePct,
      };
    }
    if (system === 'area_rug' && rugSummary) {
      return {
        ordered: rugSummary.totalNetAreaM2,
        net: rugSummary.totalNetAreaM2,
        waste: 0,
        wastePct: 0,
      };
    }
    if (system === 'mosque' && mosqueSummary) {
      const net = mosqueSummary.totalNetAreaM2;
      const ordered = Math.max(cuttingSummary.totalOrderedAreaM2, net);
      const waste = Math.max(0, ordered - net);
      return {
        ordered,
        net,
        waste,
        wastePct: ordered > 0 ? (waste / ordered) * 100 : 0,
      };
    }
    return {
      ordered: cuttingSummary.totalOrderedAreaM2,
      net: cuttingSummary.totalNetAreaM2,
      waste: cuttingSummary.totalWasteAreaM2,
      wastePct: cuttingSummary.totalWastePct,
    };
  }, [system, cuttingSummary, tileSummary, mosqueSummary, rugSummary]);

  const extrasSummary = useMemo(() => {
    if (!activeProject) return { skirtingCost: 0, rugFinishingCost: 0, removalCost: 0, adhesiveCost: 0, totalExtrasCost: 0 };
    return calculateProjectExtras(
      effectiveAreas.net,
      system === 'area_rug' && rugSummary ? rugSummary.finishingCost : 0,
      activeProject.config,
      activeProject.rooms.length > 0,
    );
  }, [activeProject, effectiveAreas.net, system, rugSummary]);

  const pricingSummary = useMemo(() => {
    if (!activeProject) return null;
    return calculatePricing({
      orderedAreaM2: effectiveAreas.ordered,
      netAreaM2: effectiveAreas.net,
      materialPricePerM2: activeProject.config.materialPricePerM2,
      underlayPricePerM2: activeProject.config.underlayPricePerM2,
      installPricePerM2: activeProject.config.installPricePerM2,
      transportCost: activeProject.config.transportCost,
      discountAmount: activeProject.config.discountAmount,
      vatRatePct: activeProject.config.vatRatePct,
      hasRooms: activeProject.rooms.length > 0,
      extraFixedCost: extrasSummary.totalExtrasCost,
    });
  }, [activeProject, effectiveAreas, extrasSummary.totalExtrasCost]);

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

  const updateNumericConfig = (key: keyof ProjectConfig, raw: string) => {
    const num = parseStrictNumber(raw);
    if (num === null) {
      setConfigError('قيمة غير رقمية أو فارغة؛ لم يتم تعديل الإعدادات.');
      return;
    }

    const candidate: ProjectConfig = { ...activeProject.config, [key]: num };
    if (key === 'rollWidthM' || key === 'rollLengthM' || key === 'patternRepeatM' || key === 'cuttingAllowanceM') {
      const rollCheck = validateRollConfig(candidate);
      if (!rollCheck.ok) {
        setConfigError(rollCheck.error ?? 'إعدادات الرول غير صالحة.');
        return;
      }
    }
    if (
      key === 'materialPricePerM2' ||
      key === 'underlayPricePerM2' ||
      key === 'installPricePerM2' ||
      key === 'transportCost' ||
      key === 'discountAmount' ||
      key === 'vatRatePct'
    ) {
      const priceCheck = validatePricingInput(candidate);
      if (!priceCheck.ok) {
        setConfigError(priceCheck.error ?? 'قيم التسعير غير صالحة.');
        return;
      }
    }
    if (num < 0 && key !== 'qiblaAngleDeg') {
      setConfigError('القيمة لا يمكن أن تكون سالبة.');
      return;
    }

    setConfigError(null);
    void updateActiveProject((p) => ({ ...p, config: candidate }));
  };

  const resetRoomForm = () => {
    setEditingRoomId(null);
    setRoomName('');
    setRoomShape('rect');
    setRoomLen('6');
    setRoomWid('4');
    setCutLen('0');
    setCutWid('0');
    setPileOverride('inherit');
    setColCount('0');
    setColArea('0.36');
    setRugShape('rect');
    setRugQty('1');
    setFormError(null);
  };

  const startEditRoom = (r: RoomInput) => {
    setEditingRoomId(r.id);
    setRoomName(r.name);
    setRoomShape(r.shape);
    setRoomLen(String(r.lengthM));
    setRoomWid(String(r.widthM));
    setCutLen(String(r.cutLengthM));
    setCutWid(String(r.cutWidthM));
    setPileOverride(r.pileDirectionOverride ?? 'inherit');
    setColCount(String(r.columnCount ?? 0));
    setColArea(String(r.columnAreaM2 ?? 0.36));
    setRugShape(r.rugShape ?? 'rect');
    setRugQty(String(r.quantity ?? 1));
    setFormError(null);
  };

  const handleSaveRoom = async (e: FormEvent) => {
    e.preventDefault();
    const len = parseStrictNumber(roomLen);
    const wid = parseStrictNumber(roomWid);
    const cLen = roomShape === 'lshape' && system !== 'area_rug' ? parseStrictNumber(cutLen) : 0;
    const cWid = roomShape === 'lshape' && system !== 'area_rug' ? parseStrictNumber(cutWid) : 0;
    const cols = parseStrictNumber(colCount) ?? 0;
    const colA = parseStrictNumber(colArea) ?? 0;
    const qty = Math.max(1, Math.round(parseStrictNumber(rugQty) ?? 1));

    if (len === null || wid === null || cLen === null || cWid === null) {
      setFormError('رفض الإدخال: يجب إدخال أرقام صالحة ومحدودة في جميع حقول الأبعاد.');
      return;
    }

    const effectiveShape: RoomShape = system === 'area_rug' ? 'rect' : roomShape;
    const check = validateRoomInput({
      name: roomName,
      shape: effectiveShape,
      lengthM: len,
      widthM: system === 'area_rug' && rugShape === 'round' ? len : wid,
      cutLengthM: cLen,
      cutWidthM: cWid,
    });
    if (!check.ok) {
      setFormError(check.error ?? 'أبعاد غير صالحة.');
      return;
    }

    setFormError(null);
    const payload: RoomInput = {
      id: editingRoomId ?? uid('room'),
      name: roomName.trim() || `${system === 'area_rug' ? 'قطعة سجاد' : 'غرفة'} ${activeProject.rooms.length + 1}`,
      shape: effectiveShape,
      lengthM: len,
      widthM: system === 'area_rug' && rugShape === 'round' ? len : wid,
      cutLengthM: effectiveShape === 'lshape' ? cLen : 0,
      cutWidthM: effectiveShape === 'lshape' ? cWid : 0,
      flooringSystem: system,
      pileDirectionOverride: pileOverride === 'inherit' ? undefined : pileOverride,
      columnCount: system === 'mosque' ? Math.max(0, Math.round(cols)) : undefined,
      columnAreaM2: system === 'mosque' ? Math.max(0, colA) : undefined,
      rugShape: system === 'area_rug' ? rugShape : undefined,
      quantity: system === 'area_rug' ? qty : undefined,
      status: editingRoomId
        ? (activeProject.rooms.find((x) => x.id === editingRoomId)?.status ?? 'قيد الانتظار')
        : 'قيد الانتظار',
    };

    const ok = await updateActiveProject((p) => ({
      ...p,
      rooms: editingRoomId
        ? p.rooms.map((r) => (r.id === editingRoomId ? { ...r, ...payload } : r))
        : [...p.rooms, payload],
    }));

    if (ok) {
      pushToast(
        'success',
        editingRoomId
          ? `تم تحديث "${payload.name}".`
          : `تمت إضافة "${payload.name}" (${formatArea(roomNetArea(payload))}).`,
      );
      resetRoomForm();
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    if (editingRoomId === roomId) resetRoomForm();
    await updateActiveProject((p) => ({
      ...p,
      rooms: p.rooms.filter((r) => r.id !== roomId),
    }));
  };

  const handleResetRooms = async () => {
    resetRoomForm();
    await updateActiveProject((p) => ({ ...p, rooms: [], pieceStatuses: {} }));
    pushToast('info', 'تم تفريغ غرف المشروع الحالي للبدء من جديد.');
  };

  const quoteNo = activeProject.quoteNumber || generateQuoteNumber(1);
  const allWarnings = [
    ...(system === 'roll' || system === 'mosque' ? cuttingSummary.warnings : []),
    ...(tileSummary?.warnings ?? []),
    ...(mosqueSummary?.warnings ?? []),
    ...(rugSummary?.warnings ?? []),
    ...pricingSummary.warnings,
  ];

  const quoteMessage = [
    `عرض سعر FloorPulse AI (${quoteNo})`,
    `النظام: ${FLOORING_SYSTEM_LABELS[system]}`,
    `المشروع: ${activeProject.name}`,
    activeProject.clientName ? `العميل: ${activeProject.clientName}` : null,
    `المساحة الصافية: ${formatArea(effectiveAreas.net)}`,
    system === 'tiles' && tileSummary
      ? `الكراتين المطلوبة: ${formatIntEn(tileSummary.boxesNeeded)} كرتون (${formatArea(tileSummary.totalOrderedAreaM2)})`
      : system === 'mosque' && mosqueSummary
        ? `عدد الصفوف: ${formatIntEn(mosqueSummary.totalRowCount)} | السعة التقديرية: ${formatIntEn(mosqueSummary.totalEstimatedWorshippers)} مصلي`
        : system === 'area_rug' && rugSummary
          ? `عدد القطع: ${formatIntEn(rugSummary.totalPieces)} | المحيط: ${formatNum(rugSummary.totalPerimeterM)} m`
          : `الكمية المطلوبة (شرائح الرول): ${formatArea(effectiveAreas.ordered)}`,
    `قيمة الخامة: ${formatCurrency(pricingSummary.materialCost)}`,
    pricingSummary.underlayCost > 0 || pricingSummary.installCost > 0
      ? `اللباد (${formatCurrency(pricingSummary.underlayCost)}) + التركيب (${formatCurrency(pricingSummary.installCost)})`
      : null,
    extrasSummary.totalExtrasCost > 0 ? `أعمال إضافية وتشطيب: ${formatCurrency(extrasSummary.totalExtrasCost)}` : null,
    `النقل: ${formatCurrency(pricingSummary.transportCost)}`,
    pricingSummary.discountAmount > 0 ? `الخصم: -${formatCurrency(pricingSummary.discountAmount)}` : null,
    `الضريبة (${activeProject.config.vatRatePct}%): ${formatCurrency(pricingSummary.vatAmount)}`,
    `الإجمالي النهائي: ${formatCurrency(pricingSummary.grandTotal)}`,
    activeProject.validityDays ? `صلاحية العرض: ${activeProject.validityDays} يوماً` : null,
    activeProject.paymentTerms ? `شروط الدفع: ${activeProject.paymentTerms}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      {/* Active Project & System Switcher Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--fp-muted)]">
            <span>المشروع النشط:</span>
            <select
              value={activeProject.id}
              onChange={(e) => {
                resetRoomForm();
                setActiveProjectId(e.target.value);
              }}
              className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-3 py-1.5 text-xs font-bold text-[var(--fp-text)]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.rooms.length})
                </option>
              ))}
            </select>
          </label>
          <span className="font-num text-[11px] text-[var(--fp-muted)]">{quoteNo}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeProject.rooms.length > 0 && (
            <button
              type="button"
              onClick={handleResetRooms}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--fp-border)] px-3 py-1.5 text-xs font-semibold text-[var(--fp-muted)] hover:bg-slate-500/10 hover:text-[var(--fp-text)]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> تفريغ الغرف
            </button>
          )}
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

      {/* Flooring System Selector */}
      <section className="grid grid-cols-2 gap-2 md:grid-cols-4 no-print" role="tablist" aria-label="نظام الأرضية">
        {SYSTEM_ORDER.map((sys) => {
          const active = system === sys;
          return (
            <button
              key={sys}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`system-tab-${sys}`}
              onClick={() => {
                resetRoomForm();
                void updateActiveProject((p) => ({
                  ...p,
                  config: {
                    ...p.config,
                    flooringSystem: sys,
                    allowAutoRotate: sys === 'mosque' ? false : p.config.allowAutoRotate,
                  },
                }));
              }}
              className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                active
                  ? 'border-[#F5C451] bg-[#F5C451] text-[#080F1D]'
                  : 'border-[var(--fp-border)] bg-[var(--fp-surface)] text-[var(--fp-text)] hover:bg-slate-500/10'
              }`}
            >
              {FLOORING_SYSTEM_LABELS[sys]}
            </button>
          );
        })}
      </section>

      {/* Printable Header */}
      <div className="hidden print-only border-b border-slate-300 pb-3 mb-4 space-y-1">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-slate-900">FloorPulse AI — عرض سعر ومخطط {FLOORING_SYSTEM_LABELS[system]}</h2>
          <span className="font-num text-sm font-bold text-slate-700">{quoteNo}</span>
        </div>
        <p className="text-sm text-slate-600">
          المشروع: {activeProject.name} | العميل: {activeProject.clientName || '-'} | الهاتف: {activeProject.clientPhone || '-'}
          {activeProject.validityDays ? ` | الصلاحية: ${activeProject.validityDays} يوماً` : ''}
        </p>
        {activeProject.paymentTerms && (
          <p className="text-xs text-slate-500">شروط الدفع: {activeProject.paymentTerms}</p>
        )}
      </div>

      {/* System & Pricing Parameters */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3 print-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--fp-gold)]">
            إعدادات {FLOORING_SYSTEM_LABELS[system]} والتسعير
          </h3>
        </div>

        {configError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-400"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{configError}</span>
          </div>
        )}

        {/* System-specific parameter block */}
        {(system === 'roll' || system === 'mosque') && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">عرض الرول (m)</span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step="0.1"
                value={activeProject.config.rollWidthM}
                onChange={(e) => updateNumericConfig('rollWidthM', e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">طول الرول (m)</span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step="0.5"
                value={activeProject.config.rollLengthM}
                onChange={(e) => updateNumericConfig('rollLengthM', e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">تكرار النقشة (m)</span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step="0.05"
                value={activeProject.config.patternRepeatM}
                onChange={(e) => updateNumericConfig('patternRepeatM', e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">سماحية القص (m)</span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step="0.05"
                value={activeProject.config.cuttingAllowanceM}
                onChange={(e) => updateNumericConfig('cuttingAllowanceM', e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            {system === 'mosque' && (
              <>
                <label className="space-y-1">
                  <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">عرض صف الصلاة (m)</span>
                  <select
                    value={activeProject.config.mosqueRowWidthM ?? 1.25}
                    onChange={(e) =>
                      void updateActiveProject((p) => ({
                        ...p,
                        config: { ...p.config, mosqueRowWidthM: Number(e.target.value) },
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                  >
                    {MOSQUE_ROW_WIDTHS.map((w) => (
                      <option key={w} value={w}>{w.toFixed(2)} m</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">زاوية القبلة (°)</span>
                  <input
                    type="number"
                    lang="en-US"
                    dir="ltr"
                    inputMode="decimal"
                    step="0.5"
                    value={activeProject.config.qiblaAngleDeg ?? 0}
                    onChange={(e) => updateNumericConfig('qiblaAngleDeg', e.target.value)}
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                  />
                </label>
              </>
            )}
          </div>
        )}

        {system === 'tiles' && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">عرض البلاطة (cm)</span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step="5"
                value={activeProject.config.tileWidthCm ?? 50}
                onChange={(e) => updateNumericConfig('tileWidthCm', e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">طول البلاطة (cm)</span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step="5"
                value={activeProject.config.tileLengthCm ?? 50}
                onChange={(e) => updateNumericConfig('tileLengthCm', e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">قطع بالصندوق</span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="numeric"
                step="1"
                value={activeProject.config.piecesPerBox ?? 20}
                onChange={(e) => updateNumericConfig('piecesPerBox', e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">تغطية الكرتون (m²)</span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step="0.1"
                value={activeProject.config.boxCoverageM2 ?? 5}
                onChange={(e) => updateNumericConfig('boxCoverageM2', e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">نمط التركيب</span>
              <select
                value={activeProject.config.tilePattern ?? 'quarter_turn'}
                onChange={(e) =>
                  void updateActiveProject((p) => ({
                    ...p,
                    config: { ...p.config, tilePattern: e.target.value as TilePattern },
                  }))
                }
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
              >
                {(Object.keys(TILE_PATTERN_LABELS) as TilePattern[]).map((pat) => (
                  <option key={pat} value={pat}>
                    {TILE_PATTERN_LABELS[pat]} ({TILE_PATTERN_WASTE_PCT[pat]}%)
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">هدر مخصص (%)</span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step="1"
                placeholder={String(TILE_PATTERN_WASTE_PCT[activeProject.config.tilePattern ?? 'quarter_turn'])}
                value={activeProject.config.tileWasteOverridePct ?? ''}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  if (!val) {
                    void updateActiveProject((p) => ({
                      ...p,
                      config: { ...p.config, tileWasteOverridePct: undefined },
                    }));
                  } else {
                    updateNumericConfig('tileWasteOverridePct', val);
                  }
                }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
          </div>
        )}

        {system === 'area_rug' && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">نوع تشطيب الحواف</span>
              <select
                value={activeProject.config.rugFinishingType ?? 'overlock'}
                onChange={(e) =>
                  void updateActiveProject((p) => ({
                    ...p,
                    config: { ...p.config, rugFinishingType: e.target.value as RugFinishingType },
                  }))
                }
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
              >
                {(Object.keys(RUG_FINISHING_LABELS) as RugFinishingType[]).map((f) => (
                  <option key={f} value={f}>{RUG_FINISHING_LABELS[f]}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">سعر التشطيب (SAR/m طولي)</span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step="1"
                value={activeProject.config.rugFinishingRatePerM ?? 18}
                onChange={(e) => updateNumericConfig('rugFinishingRatePerM', e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
          </div>
        )}

        {/* Pricing Inputs */}
        <div className="grid grid-cols-2 gap-3 border-t border-[var(--fp-border)] pt-3 md:grid-cols-3 lg:grid-cols-6">
          {[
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
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step={step}
                value={val}
                onChange={(e) => updateNumericConfig(key, e.target.value)}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
          ))}
        </div>

        {/* Extras & Accessories */}
        <div className="grid grid-cols-2 gap-3 border-t border-[var(--fp-border)] pt-3 md:grid-cols-4">
          <label className="space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">نعلات / إطارات (m طولي)</span>
            <input
              type="number"
              lang="en-US"
              dir="ltr"
              inputMode="decimal"
              step="1"
              value={activeProject.config.skirtingLinearM ?? 0}
              onChange={(e) => updateNumericConfig('skirtingLinearM', e.target.value)}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">سعر النعلات (SAR/m)</span>
            <input
              type="number"
              lang="en-US"
              dir="ltr"
              inputMode="decimal"
              step="1"
              value={activeProject.config.skirtingRatePerM ?? 0}
              onChange={(e) => updateNumericConfig('skirtingRatePerM', e.target.value)}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">فك وإزالة القديم (SAR/m²)</span>
            <input
              type="number"
              lang="en-US"
              dir="ltr"
              inputMode="decimal"
              step="1"
              value={activeProject.config.removalRatePerM2 ?? 0}
              onChange={(e) => updateNumericConfig('removalRatePerM2', e.target.value)}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">غراء / لاصق (SAR/m²)</span>
            <input
              type="number"
              lang="en-US"
              dir="ltr"
              inputMode="decimal"
              step="1"
              value={activeProject.config.adhesiveRatePerM2 ?? 0}
              onChange={(e) => updateNumericConfig('adhesiveRatePerM2', e.target.value)}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
            />
          </label>
        </div>

        {(system === 'roll' || system === 'mosque') && (
          <div className="flex flex-wrap items-center gap-5 pt-1 text-xs font-semibold">
            <label className="inline-flex items-center gap-2 cursor-pointer">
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
              <span>السماح بالتدوير التلقائي (عند عدم وجود قيد لاتجاه الوبرة)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                data-testid="allow-seams-checkbox"
                checked={activeProject.config.allowSeams !== false}
                onChange={(e) =>
                  void updateActiveProject((p) => ({
                    ...p,
                    config: { ...p.config, allowSeams: e.target.checked },
                  }))
                }
                className="h-4 w-4 accent-[#0E7490]"
              />
              <span>السماح بالوصلات (Seaming) عند تجاوز طول الرول</span>
            </label>
          </div>
        )}
      </section>

      {/* Add / Inline Edit Room Form */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3 no-print">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--fp-gold)]">
            {editingRoomId
              ? 'تعديل بيانات الغرفة / القطعة'
              : system === 'area_rug'
                ? 'إضافة قطعة سجاد (Area Rug)'
                : system === 'mosque'
                  ? 'إضافة مصلى / جناح مسجد'
                  : 'إضافة غرفة (مستطيلة أو حرف L)'}
          </h3>
          {editingRoomId && (
            <button
              type="button"
              onClick={resetRoomForm}
              className="flex items-center gap-1 text-xs text-[var(--fp-muted)] hover:text-[var(--fp-text)]"
            >
              <X className="h-3.5 w-3.5" /> إلغاء التعديل
            </button>
          )}
        </div>

        <form onSubmit={handleSaveRoom} className="space-y-3" noValidate>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الاسم</span>
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder={system === 'area_rug' ? 'سجادة الصالة' : system === 'mosque' ? 'المصلى الرئيسي' : 'صالة رئيسية'}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
              />
            </label>

            {system === 'area_rug' ? (
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">شكل القطعة</span>
                <select
                  value={rugShape}
                  onChange={(e) => setRugShape(e.target.value as AreaRugShape)}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
                >
                  {(Object.keys(RUG_SHAPE_LABELS) as AreaRugShape[]).map((sh) => (
                    <option key={sh} value={sh}>{RUG_SHAPE_LABELS[sh]}</option>
                  ))}
                </select>
              </label>
            ) : (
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
            )}

            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">
                {system === 'area_rug' && rugShape === 'round' ? 'القطر (m)' : 'الطول الكلي (m)'}
              </span>
              <input
                type="number"
                lang="en-US"
                dir="ltr"
                inputMode="decimal"
                step="0.1"
                value={roomLen}
                onChange={(e) => setRoomLen(e.target.value)}
                aria-label="الطول الكلي"
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>

            {!(system === 'area_rug' && rugShape === 'round') && (
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">العرض الكلي (m)</span>
                <input
                  type="number"
                  lang="en-US"
                  dir="ltr"
                  inputMode="decimal"
                  step="0.1"
                  value={roomWid}
                  onChange={(e) => setRoomWid(e.target.value)}
                  aria-label="العرض الكلي"
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
            )}

            {system === 'area_rug' ? (
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الكمية (قطع)</span>
                <input
                  type="number"
                  lang="en-US"
                  dir="ltr"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  value={rugQty}
                  onChange={(e) => setRugQty(e.target.value)}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
            ) : (
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">قيد اتجاه الوبرة</span>
                <select
                  value={pileOverride}
                  onChange={(e) => setPileOverride(e.target.value as 'inherit' | PileDirection)}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
                >
                  <option value="inherit">تبع إعداد المشروع</option>
                  <option value="directional">مقيد الاتجاه (بدون تدوير)</option>
                  <option value="bidirectional">ثنائي الاتجاه</option>
                  <option value="free">حر (يسمح بالتدوير)</option>
                </select>
              </label>
            )}
          </div>

          {roomShape === 'lshape' && system !== 'area_rug' && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">طول الجزء المقتطع (m)</span>
                <input
                  type="number"
                  lang="en-US"
                  dir="ltr"
                  inputMode="decimal"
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
                  lang="en-US"
                  dir="ltr"
                  inputMode="decimal"
                  step="0.1"
                  value={cutWid}
                  onChange={(e) => setCutWid(e.target.value)}
                  aria-label="عرض الجزء المقتطع"
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
            </div>
          )}

          {system === 'mosque' && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">عدد الأعمدة الداخلية</span>
                <input
                  type="number"
                  lang="en-US"
                  dir="ltr"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={colCount}
                  onChange={(e) => setColCount(e.target.value)}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">مساحة كل عمود (m²)</span>
                <input
                  type="number"
                  lang="en-US"
                  dir="ltr"
                  inputMode="decimal"
                  min="0"
                  step="0.05"
                  value={colArea}
                  onChange={(e) => setColArea(e.target.value)}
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
            <Plus className="h-4 w-4" />
            <span>{editingRoomId ? 'حفظ تعديلات الغرفة' : 'إضافة إلى المشروع'}</span>
          </button>
        </form>
      </section>

      {/* Rooms Table */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] overflow-hidden print-card">
        <div className="flex items-center justify-between border-b border-[var(--fp-border)] px-4 py-3">
          <h3 className="text-sm font-bold text-[var(--fp-gold)]">
            {system === 'area_rug' ? 'القطع المسجلة' : 'الغرف المسجلة'} ({activeProject.rooms.length})
          </h3>
          {activeProject.previewImageUrl && (
            <img
              src={activeProject.previewImageUrl}
              alt="معاينة الغرفة المربوطة من الاستوديو"
              className="h-10 w-16 rounded border border-[var(--fp-border)] object-cover"
              referrerPolicy="no-referrer"
            />
          )}
        </div>
        {activeProject.rooms.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--fp-muted)]">
            لم تتم إضافة غرف بعد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[var(--fp-border)] bg-[var(--fp-surface-alt)] text-[var(--fp-muted)]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">الاسم</th>
                  <th className="px-3 py-2.5 font-semibold">الشكل</th>
                  <th className="px-3 py-2.5 font-semibold">الأبعاد</th>
                  <th className="px-3 py-2.5 font-semibold">الصافي</th>
                  <th className="px-3 py-2.5 font-semibold">
                    {system === 'mosque' ? 'الصفوف / المصلين' : system === 'area_rug' ? 'الكمية / المحيط' : 'كمية الرول'}
                  </th>
                  <th className="px-3 py-2.5 font-semibold no-print">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--fp-border)]">
                {activeProject.rooms.map((r) => {
                  const rp = cuttingSummary.rooms.find((x) => x.roomId === r.id);
                  const mp = mosqueSummary?.rooms.find((x) => x.roomId === r.id);
                  const rugp = rugSummary?.pieces.find((x) => x.roomId === r.id);
                  return (
                    <tr key={r.id} className={`hover:bg-slate-500/5 ${editingRoomId === r.id ? 'bg-amber-500/10' : ''}`}>
                      <td className="px-4 py-2.5 font-bold">
                        {r.name}
                        {r.materialName && (
                          <div className="text-[10px] font-normal text-[var(--fp-muted)]">{r.materialName}</div>
                        )}
                        {r.pileDirectionOverride && (
                          <div className="text-[10px] font-normal text-[var(--fp-cyan)]">
                            قيد وبرة: {r.pileDirectionOverride === 'directional' ? 'مقيد' : r.pileDirectionOverride === 'free' ? 'حر' : 'ثنائي'}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {system === 'area_rug'
                          ? RUG_SHAPE_LABELS[r.rugShape ?? 'rect']
                          : r.shape === 'lshape'
                            ? 'حرف L'
                            : 'مستطيلة'}
                      </td>
                      <td className="px-3 py-2.5 font-num">
                        {r.lengthM}×{r.widthM}m
                        {r.shape === 'lshape' && (
                          <span className="text-red-400"> (-{r.cutLengthM}×{r.cutWidthM}m)</span>
                        )}
                        {system === 'mosque' && (r.columnCount ?? 0) > 0 && (
                          <div className="text-[10px] text-amber-400">{r.columnCount} أعمدة</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-num font-bold text-[var(--fp-cyan)]">
                        {formatArea(
                          system === 'mosque' && mp
                            ? mp.netPrayerAreaM2
                            : system === 'area_rug' && rugp
                              ? rugp.totalAreaM2
                              : (rp?.netAreaM2 ?? roomNetArea(r)),
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-num">
                        {system === 'mosque' && mp ? (
                          <span>{formatIntEn(mp.rowCount)} صف · {formatIntEn(mp.estimatedWorshippers)} مصلي</span>
                        ) : system === 'area_rug' && rugp ? (
                          <span>×{formatIntEn(rugp.quantity)} · {formatNum(rugp.totalPerimeterM)}m</span>
                        ) : (
                          <span>{formatArea(rp?.orderedAreaM2 ?? 0)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 no-print">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditRoom(r)}
                            aria-label={`تعديل غرفة ${r.name}`}
                            className="rounded p-1.5 text-[var(--fp-muted)] hover:bg-slate-500/10 hover:text-[var(--fp-text)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRoom(r.id)}
                            aria-label={`حذف غرفة ${r.name}`}
                            className="rounded p-1.5 text-red-400 hover:bg-red-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Quote Metadata (Print/WhatsApp) */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 no-print">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--fp-muted)]">رقم عرض السعر</span>
            <input
              value={activeProject.quoteNumber ?? quoteNo}
              onChange={(e) => void updateActiveProject((p) => ({ ...p, quoteNumber: e.target.value }))}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--fp-muted)]">صلاحية العرض (أيام)</span>
            <input
              type="number"
              lang="en-US"
              dir="ltr"
              inputMode="numeric"
              min="1"
              max="365"
              value={activeProject.validityDays ?? 14}
              onChange={(e) =>
                void updateActiveProject((p) => ({
                  ...p,
                  validityDays: Math.max(1, Math.min(365, Math.round(parseStrictNumber(e.target.value) ?? 14))),
                }))
              }
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold text-[var(--fp-muted)]">شروط الدفع</span>
            <input
              value={activeProject.paymentTerms ?? '50% عند التعميد و 50% عند التسليم'}
              onChange={(e) => void updateActiveProject((p) => ({ ...p, paymentTerms: e.target.value }))}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs"
            />
          </label>
        </div>
      </section>

      {/* Summary KPIs & Pricing Breakdown */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3 print-card">
        <h3 className="text-sm font-bold text-[var(--fp-gold)]">ملخص الكميات والتكلفة التفصيلي</h3>

        {allWarnings.length > 0 && (
          <div className="space-y-1.5">
            {allWarnings.map((w, i) => (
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
          <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">المساحة الصافية</div>
            <div className="mt-1 font-num text-base font-bold">{formatArea(effectiveAreas.net)}</div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">
              {system === 'mosque' ? 'بعد خصم الأعمدة' : 'أساس التركيب واللباد'}
            </div>
          </div>

          {system === 'tiles' && tileSummary && (
            <>
              <div className="rounded-xl border border-[var(--fp-cyan)]/40 bg-sky-500/10 p-3">
                <div className="text-[11px] text-[var(--fp-muted)]">الكراتين المطلوبة</div>
                <div className="mt-1 font-num text-base font-bold text-[var(--fp-cyan)]" data-testid="tile-boxes-kpi">
                  {formatIntEn(tileSummary.boxesNeeded)} كرتون
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">
                  {formatArea(tileSummary.totalOrderedAreaM2)} · هدر {formatNum(tileSummary.wastePct, 0)}%
                </div>
              </div>
              <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
                <div className="text-[11px] text-[var(--fp-muted)]">بلاطات احتياطية</div>
                <div className="mt-1 font-num text-base font-bold">{formatIntEn(tileSummary.spareTiles)} بلاطة</div>
                <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">تغطية الكرتون {formatArea(tileSummary.boxCoverageM2)}</div>
              </div>
            </>
          )}

          {system === 'mosque' && mosqueSummary && (
            <>
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
                <div className="text-[11px] text-[var(--fp-muted)]">السعة التقديرية</div>
                <div className="mt-1 font-num text-base font-bold text-emerald-400" data-testid="mosque-worshippers-kpi">
                  {formatIntEn(mosqueSummary.totalEstimatedWorshippers)} مصلي
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">بعرض كتف 0.60m</div>
              </div>
              <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
                <div className="text-[11px] text-[var(--fp-muted)]">إجمالي الصفوف</div>
                <div className="mt-1 font-num text-base font-bold">{formatIntEn(mosqueSummary.totalRowCount)} صف</div>
                <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">{formatNum(mosqueSummary.totalRowLinearM)} m طولي</div>
              </div>
            </>
          )}

          {system === 'area_rug' && rugSummary && (
            <>
              <div className="rounded-xl border border-[var(--fp-cyan)]/40 bg-sky-500/10 p-3">
                <div className="text-[11px] text-[var(--fp-muted)]">القطع / المحيط</div>
                <div className="mt-1 font-num text-base font-bold text-[var(--fp-cyan)]" data-testid="rug-pieces-kpi">
                  {formatIntEn(rugSummary.totalPieces)} قطع
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">المحيط {formatNum(rugSummary.totalPerimeterM)} m</div>
              </div>
              <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
                <div className="text-[11px] text-[var(--fp-muted)]">تشطيب الحواف</div>
                <div className="mt-1 font-num text-base font-bold">{formatCurrency(rugSummary.finishingCost)}</div>
                <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">{RUG_FINISHING_LABELS[rugSummary.finishingType]}</div>
              </div>
            </>
          )}

          {system === 'roll' && (
            <>
              <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
                <div className="text-[11px] text-[var(--fp-muted)]">الكمية المشتراة (رول)</div>
                <div className="mt-1 font-num text-base font-bold">{formatArea(effectiveAreas.ordered)}</div>
                <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">أساس تكلفة الخامة</div>
              </div>
              <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
                <div className="text-[11px] text-[var(--fp-muted)]">إجمالي الهدر</div>
                <div className="mt-1 font-num text-base font-bold">{formatArea(effectiveAreas.waste)}</div>
                <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">{formatNum(effectiveAreas.wastePct, 1)}%</div>
              </div>
            </>
          )}

          <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">قيمة الخامة</div>
            <div className="mt-1 font-num text-base font-bold">{formatCurrency(pricingSummary.materialCost)}</div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">{activeProject.config.materialPricePerM2} SAR/m²</div>
          </div>
          <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">اللباد + التركيب</div>
            <div className="mt-1 font-num text-base font-bold">{formatCurrency(pricingSummary.underlayCost + pricingSummary.installCost)}</div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">
              لباد {formatCurrency(pricingSummary.underlayCost)} · تركيب {formatCurrency(pricingSummary.installCost)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">الإضافات والنقل</div>
            <div className="mt-1 font-num text-base font-bold">{formatCurrency(extrasSummary.totalExtrasCost + pricingSummary.transportCost)}</div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">
              إضافات {formatCurrency(extrasSummary.totalExtrasCost)} · نقل {formatCurrency(pricingSummary.transportCost)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">الضريبة ({activeProject.config.vatRatePct}%)</div>
            <div className="mt-1 font-num text-base font-bold">{formatCurrency(pricingSummary.vatAmount)}</div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">قبل الضريبة {formatCurrency(pricingSummary.subtotalBeforeTax)}</div>
          </div>
          <div className="rounded-xl border border-[var(--fp-gold)]/50 bg-amber-500/10 p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">الإجمالي النهائي</div>
            <div className="mt-1 font-num text-base font-bold text-[var(--fp-gold)]" data-testid="grand-total-kpi">
              {formatCurrency(pricingSummary.grandTotal)}
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">شامل الضريبة</div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>يتم تقريب كل بند مالي إلى منزلتين عشريتين (Half-Up) بالأرقام الإنجليزية مع فصل صافي التركيب عن الكمية المشتراة.</span>
        </div>
      </section>

      {/* Cutting Diagram (Roll & Mosque) */}
      {(system === 'roll' || system === 'mosque') && (
        <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3 print-card">
          <h3 className="text-sm font-bold text-[var(--fp-gold)]">مخطط قص الرولات والشرائح والبواقي</h3>
          <CuttingDiagram summary={cuttingSummary} rollLengthM={activeProject.config.rollLengthM} />
        </section>
      )}
    </div>
  );
}
