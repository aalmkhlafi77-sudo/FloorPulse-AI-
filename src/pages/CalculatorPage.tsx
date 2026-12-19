import { FormEvent, useMemo, useState } from 'react';
import {
  Printer,
  Share2,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Pencil,
  X,
  RotateCcw,
  Plus,
  Trash2,
  ShieldAlert,
  Eye,
} from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import {
  CUTTING_LIMITS,
  parseStrictNumber,
  roomNetArea,
  validateRollConfig,
  validateRoomInput,
} from '../engines/cutting/cuttingEngine';
import { validatePricingInput } from '../engines/pricing/pricingEngine';
import {
  buildProjectQuoteMessage,
  calculateProjectUnified,
} from '../engines/project/projectCalculationEngine';
import {
  FLOORING_SYSTEM_LABELS,
  MOSQUE_ROW_WIDTHS,
  RUG_FINISHING_LABELS,
  RUG_SHAPE_LABELS,
  TILE_PATTERN_LABELS,
  TILE_PATTERN_WASTE_PCT,
} from '../engines/flooring/flooringSystemsEngine';
import { CuttingDiagram } from '../components/calculator/CuttingDiagram';
import { EnglishNumberInput } from '../components/common/EnglishInputs';
import {
  AreaRugShape,
  FlooringSystem,
  PileDirection,
  ProjectConfig,
  RoomInput,
  RoomShape,
  RugFinishingType,
  RugPricingMode,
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
  const [roomCustomMatOpen, setRoomCustomMatOpen] = useState(false);
  const [roomCatalogId, setRoomCatalogId] = useState<string>('');
  const [roomMaterialName, setRoomMaterialName] = useState<string>('');
  const [roomPriceM2, setRoomPriceM2] = useState<string>('');
  const [roomRollWid, setRoomRollWid] = useState<string>('');
  const [roomRollLen, setRoomRollLen] = useState<string>('');
  const [roomRepeatM, setRoomRepeatM] = useState<string>('');
  const [roomPatternOffsetM, setRoomPatternOffsetM] = useState<string>('');
  const [roomLotNumber, setRoomLotNumber] = useState<string>('');
  const [roomAllowSeams, setRoomAllowSeams] = useState<'inherit' | 'yes' | 'no'>('inherit');
  const [colCount, setColCount] = useState('0');
  const [colArea, setColArea] = useState('0.36');
  const [rugShape, setRugShape] = useState<AreaRugShape>('rect');
  const [rugQty, setRugQty] = useState('1');
  const [rugPricingMode, setRugPricingMode] = useState<RugPricingMode>('per_m2');
  const [rugPiecePrice, setRugPiecePrice] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [diagnosticPreview, setDiagnosticPreview] = useState(false);

  const system: FlooringSystem = activeProject?.config.flooringSystem ?? 'roll';
  const selectedRoomCatalogItem = roomCatalogId
    ? store.catalog.find((c) => c.id === roomCatalogId) ?? null
    : null;
  const selectedRoomCatalogIsPlain = Boolean(
    selectedRoomCatalogItem &&
      (selectedRoomCatalogItem.category === 'موكيت سادة' || selectedRoomCatalogItem.isPlainCarpet),
  );
  const isPlainCarpetMode =
    system === 'roll' &&
    Boolean(activeProject?.config.isPlainCarpetMode || activeProject?.rooms.some((r) => r.isPlainCarpet));
  const pileRotationConflict =
    (system === 'roll' || system === 'mosque') &&
    Boolean(activeProject?.config.allowAutoRotate) &&
    Boolean(activeProject?.config.unifyPileDirection || isPlainCarpetMode);

  const calc = useMemo(() => {
    if (!activeProject) return null;
    return calculateProjectUnified(activeProject);
  }, [activeProject]);

  const cuttingSummary = calc?.cuttingSummary ?? null;
  const tileSummary = system === 'tiles' ? calc?.tileSummary ?? null : null;
  const mosqueSummary = system === 'mosque' ? calc?.mosqueSummary ?? null : null;
  const rugSummary = system === 'area_rug' ? calc?.areaRugSummary ?? null : null;

  const effectiveAreas = calc
    ? {
        ordered: calc.effectiveAreas.orderedAreaM2,
        net: calc.effectiveAreas.netAreaM2,
        waste: calc.effectiveAreas.wasteAreaM2,
        wastePct: calc.effectiveAreas.wastePct,
      }
    : { ordered: 0, net: 0, waste: 0, wastePct: 0 };

  const extrasSummary = calc?.extrasSummary ?? {
    skirtingCost: 0,
    rugFinishingCost: 0,
    removalCost: 0,
    adhesiveCost: 0,
    totalExtrasCost: 0,
  };
  const pricingSummary = calc?.pricing ?? null;
  const isBlocked = Boolean(calc?.hasBlockingError);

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

    if (num < 0 && key !== 'qiblaAngleDeg') {
      setConfigError('القيمة لا يمكن أن تكون سالبة.');
      return;
    }
    if (key === 'qiblaAngleDeg' && (num < -90 || num > 90)) {
      setConfigError('زاوية انحراف القبلة يجب أن تكون بين -90° و +90°.');
      return;
    }
    if (key === 'piecesPerBox' && (!Number.isInteger(num) || num < 1 || num > 500)) {
      setConfigError('عدد القطع في الكرتون يجب أن يكون عدداً صحيحاً بين 1 و 500.');
      return;
    }
    if ((key === 'tileWidthCm' || key === 'tileLengthCm') && (num < 5 || num > 300)) {
      setConfigError('أبعاد البلاطة يجب أن تكون بين 5 و 300 سم.');
      return;
    }
    if (key === 'boxCoverageM2' && num <= 0) {
      setConfigError('تغطية الكرتون يجب أن تكون رقماً موجباً.');
      return;
    }
    if (key === 'tileWasteOverridePct' && num > 50) {
      setConfigError('نسبة هدر البلاط المخصصة يجب ألا تتجاوز 50%.');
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

    setConfigError(null);
    setDiagnosticPreview(false);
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
    setRoomCustomMatOpen(false);
    setRoomCatalogId('');
    setRoomMaterialName('');
    setRoomPriceM2('');
    setRoomRollWid('');
    setRoomRollLen('');
    setRoomRepeatM('');
    setRoomPatternOffsetM('');
    setRoomLotNumber('');
    setRoomAllowSeams('inherit');
    setColCount('0');
    setColArea('0.36');
    setRugShape('rect');
    setRugQty('1');
    setRugPricingMode('per_m2');
    setRugPiecePrice('');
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
    const hasCustomMat = Boolean(
      r.catalogItemId ||
      r.materialName ||
      r.materialPricePerM2 !== undefined ||
      r.rollWidthM !== undefined ||
      r.rollLengthM !== undefined ||
      r.patternRepeatM !== undefined ||
      r.patternStartOffsetM !== undefined ||
      r.lotNumber ||
      r.allowSeams !== undefined,
    );
    setRoomCustomMatOpen(hasCustomMat);
    setRoomCatalogId(r.catalogItemId ?? '');
    setRoomMaterialName(r.materialName ?? '');
    setRoomPriceM2(r.materialPricePerM2 !== undefined ? String(r.materialPricePerM2) : '');
    setRoomRollWid(r.rollWidthM !== undefined ? String(r.rollWidthM) : '');
    setRoomRollLen(r.rollLengthM !== undefined ? String(r.rollLengthM) : '');
    setRoomRepeatM(r.patternRepeatM !== undefined ? String(r.patternRepeatM) : '');
    setRoomPatternOffsetM(r.patternStartOffsetM !== undefined ? String(r.patternStartOffsetM) : '');
    setRoomLotNumber(r.lotNumber ?? '');
    setRoomAllowSeams(r.allowSeams === undefined ? 'inherit' : r.allowSeams ? 'yes' : 'no');
    setColCount(String(r.columnCount ?? 0));
    setColArea(String(r.columnAreaM2 ?? 0.36));
    setRugShape(r.rugShape ?? 'rect');
    setRugQty(String(r.quantity ?? 1));
    setRugPricingMode(r.pricingMode ?? 'per_m2');
    setRugPiecePrice(r.piecePrice !== undefined ? String(r.piecePrice) : '');
    setFormError(null);
  };

  const handleSaveRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingRoomId && activeProject.rooms.length >= CUTTING_LIMITS.MAX_ROOMS_PER_PROJECT) {
      setFormError(`تم بلوغ الحد الأقصى للغرف في المشروع (${CUTTING_LIMITS.MAX_ROOMS_PER_PROJECT} غرفة).`);
      return;
    }

    const len = parseStrictNumber(roomLen);
    const wid = parseStrictNumber(roomWid);
    const cLen = roomShape === 'lshape' && system !== 'area_rug' ? parseStrictNumber(cutLen) : 0;
    const cWid = roomShape === 'lshape' && system !== 'area_rug' ? parseStrictNumber(cutWid) : 0;

    if (len === null || wid === null || cLen === null || cWid === null) {
      setFormError('رفض الإدخال: يجب إدخال أرقام صالحة ومحدودة في جميع حقول الأبعاد.');
      return;
    }

    const effectiveWidth =
      system === 'area_rug' && (rugShape === 'round' || rugShape === 'square') ? len : wid;
    const effectiveShape: RoomShape = system === 'area_rug' ? 'rect' : roomShape;
    const check = validateRoomInput({
      name: roomName,
      shape: effectiveShape,
      lengthM: len,
      widthM: effectiveWidth,
      cutLengthM: cLen,
      cutWidthM: cWid,
    });
    if (!check.ok) {
      setFormError(check.error ?? 'أبعاد غير صالحة.');
      return;
    }

    let validCols: number | undefined;
    let validColArea: number | undefined;
    if (system === 'mosque') {
      const parsedCols = parseStrictNumber(colCount);
      const parsedColArea = parseStrictNumber(colArea);
      if (parsedCols === null || !Number.isInteger(parsedCols) || parsedCols < 0 || parsedCols > 500) {
        setFormError('رفض الإدخال: عدد الأعمدة يجب أن يكون عدداً صحيحاً غير سالب (0 إلى 500).');
        return;
      }
      if (parsedColArea === null || !Number.isFinite(parsedColArea) || parsedColArea < 0 || parsedColArea > 1000) {
        setFormError('رفض الإدخال: مساحة العمود الواحد يجب أن تكون رقماً غير سالب.');
        return;
      }
      const grossM2 = roomNetArea({
        shape: effectiveShape,
        lengthM: len,
        widthM: effectiveWidth,
        cutLengthM: cLen,
        cutWidthM: cWid,
      });
      if (parsedCols > 0 && parsedCols * parsedColArea >= grossM2 - 1e-9) {
        setFormError(
          `رفض الإدخال: إجمالي مساحة الأعمدة (${(parsedCols * parsedColArea).toFixed(2)} m²) يساوي أو يتجاوز مساحة المصلى (${grossM2.toFixed(2)} m²).`,
        );
        return;
      }
      validCols = parsedCols;
      validColArea = parsedColArea;
    }

    let validQty: number | undefined;
    let validPiecePrice: number | undefined;
    if (system === 'area_rug') {
      const parsedQty = parseStrictNumber(rugQty);
      if (parsedQty === null || !Number.isInteger(parsedQty) || parsedQty < 1 || parsedQty > 10000) {
        setFormError('رفض الإدخال: كمية القطع يجب أن تكون عدداً صحيحاً موجباً بين 1 و 10000.');
        return;
      }
      validQty = parsedQty;
      if (rugPricingMode === 'per_piece') {
        const parsedPiecePrice = parseStrictNumber(rugPiecePrice);
        if (parsedPiecePrice === null || !Number.isFinite(parsedPiecePrice) || parsedPiecePrice < 0) {
          setFormError('رفض الإدخال: سعر القطعة يجب أن يكون رقماً صالحاً غير سالب.');
          return;
        }
        validPiecePrice = parsedPiecePrice;
      }
    }

    const effectiveRoomPlainCarpet =
      system === 'roll' &&
      (isPlainCarpetMode ||
        selectedRoomCatalogIsPlain ||
        Boolean(editingRoomId && activeProject.rooms.find((r) => r.id === editingRoomId)?.isPlainCarpet));

    let customPrice: number | undefined;
    let customRollW: number | undefined;
    let customRollL: number | undefined;
    let customRepeat: number | undefined;
    let customOffset: number | undefined;
    if (system === 'roll' || system === 'mosque') {
      if (roomPriceM2.trim() !== '') {
        const pNum = parseStrictNumber(roomPriceM2);
        if (pNum === null || pNum < 0) {
          setFormError('رفض الإدخال: سعر الخامة للغرفة يجب أن يكون رقماً غير سالب.');
          return;
        }
        customPrice = pNum;
      }
      if (roomRollWid.trim() !== '') {
        const wNum = parseStrictNumber(roomRollWid);
        if (wNum === null) {
          setFormError('رفض الإدخال: عرض الرول المخصص غير صالح.');
          return;
        }
        customRollW = wNum;
      }
      if (roomRollLen.trim() !== '') {
        const lNum = parseStrictNumber(roomRollLen);
        if (lNum === null) {
          setFormError('رفض الإدخال: طول الرول المخصص غير صالح.');
          return;
        }
        customRollL = lNum;
      }
      if (effectiveRoomPlainCarpet) {
        customRepeat = 0;
        customOffset = 0;
      } else {
        if (roomRepeatM.trim() !== '') {
          const repNum = parseStrictNumber(roomRepeatM);
          if (repNum === null) {
            setFormError('رفض الإدخال: تكرار النقشة المخصص غير صالح.');
            return;
          }
          customRepeat = repNum;
        }
        if (roomPatternOffsetM.trim() !== '') {
          const offNum = parseStrictNumber(roomPatternOffsetM);
          if (offNum === null || offNum < 0 || offNum > CUTTING_LIMITS.MAX_PATTERN_REPEAT_M) {
            setFormError('رفض الإدخال: نقطة بدء النقشة يجب أن تكون رقماً غير سالب.');
            return;
          }
          customOffset = offNum;
        }
      }
      if (customRollW !== undefined || customRollL !== undefined || customRepeat !== undefined) {
        const rCheck = validateRollConfig({
          rollWidthM: customRollW ?? activeProject.config.rollWidthM,
          rollLengthM: customRollL ?? activeProject.config.rollLengthM,
          patternRepeatM: customRepeat ?? activeProject.config.patternRepeatM,
          cuttingAllowanceM: activeProject.config.cuttingAllowanceM,
        });
        if (!rCheck.ok) {
          setFormError(rCheck.error ?? 'إعدادات الرول المخصصة للغرفة غير صالحة.');
          return;
        }
      }
    }

    setFormError(null);
    setDiagnosticPreview(false);
    const payload: RoomInput = {
      id: editingRoomId ?? uid('room'),
      name: roomName.trim() || `${system === 'area_rug' ? 'قطعة سجاد' : 'غرفة'} ${activeProject.rooms.length + 1}`,
      shape: effectiveShape,
      lengthM: len,
      widthM: effectiveWidth,
      cutLengthM: effectiveShape === 'lshape' ? cLen : 0,
      cutWidthM: effectiveShape === 'lshape' ? cWid : 0,
      flooringSystem: system,
      pileDirectionOverride: pileOverride === 'inherit' ? undefined : pileOverride,
      catalogItemId: roomCatalogId || undefined,
      materialName: roomMaterialName.trim() || undefined,
      materialPricePerM2: customPrice,
      rollWidthM: customRollW,
      rollLengthM: customRollL,
      patternRepeatM: customRepeat,
      patternStartOffsetM: customOffset,
      lotNumber: roomLotNumber.trim() || undefined,
      allowSeams: roomAllowSeams === 'inherit' ? undefined : roomAllowSeams === 'yes',
      ...(effectiveRoomPlainCarpet ? { isPlainCarpet: true } : {}),
      columnCount: validCols,
      columnAreaM2: validColArea,
      rugShape: system === 'area_rug' ? rugShape : undefined,
      quantity: validQty,
      pricingMode: system === 'area_rug' ? rugPricingMode : undefined,
      piecePrice: system === 'area_rug' && rugPricingMode === 'per_piece' ? validPiecePrice : undefined,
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
  const allWarnings = calc?.warnings ?? [];

  const quoteMessage = calc
    ? [
        `رقم العرض: ${quoteNo}`,
        buildProjectQuoteMessage(activeProject, calc, (n, d = 2) => formatNum(n, d), formatCurrency),
        activeProject.validityDays ? `صلاحية العرض: ${activeProject.validityDays} يوماً` : null,
        activeProject.paymentTerms ? `شروط الدفع: ${activeProject.paymentTerms}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    : '';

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
                setDiagnosticPreview(false);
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
            data-testid="print-quote-btn"
            disabled={isBlocked}
            onClick={() => {
              if (!isBlocked) window.print();
            }}
            title={isBlocked ? 'إصدار عرض PDF موقوف لوجود خطأ هندسي أو تعارض في البيانات' : 'طباعة عرض السعر التجاري'}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              isBlocked
                ? 'cursor-not-allowed border-red-500/35 bg-red-500/10 text-red-400/70'
                : 'border-[var(--fp-border)] hover:bg-slate-500/10'
            }`}
          >
            <Printer className="h-3.5 w-3.5" /> طباعة / PDF
          </button>
          {isBlocked ? (
            <button
              type="button"
              disabled
              data-testid="whatsapp-quote-blocked"
              title="إرسال العرض عبر WhatsApp موقوف لوجود خطأ هندسي"
              className="flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-400/80"
            >
              <Share2 className="h-3.5 w-3.5" /> إرسال عرض WhatsApp (موقوف)
            </button>
          ) : (
            <a
              href={buildWhatsAppHref(quoteMessage, activeProject.clientPhone)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="whatsapp-quote-btn"
              className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#080F1D] hover:brightness-105"
            >
              <Share2 className="h-3.5 w-3.5" /> إرسال عرض WhatsApp
            </a>
          )}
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
                setDiagnosticPreview(false);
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

      {/* FP09-02 Commercial Quote Blocking Alert Banner */}
      {isBlocked && calc && (
        <section
          role="alert"
          data-testid="quote-blocking-banner"
          className="rounded-2xl border border-red-500/50 bg-red-500/10 p-4 space-y-3 no-print"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-red-400">
                  تم إيقاف اعتماد عرض السعر التجاري (طباعة PDF / إرسال WhatsApp)
                </h3>
                <p className="text-xs text-[var(--fp-text)]">
                  يحتوي المشروع على أخطاء هندسية أو تعارض في مدخلات الكميات. عالج الأسباب التالية لإعادة تفعيل العرض التجاري:
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="diagnostic-preview-btn"
              onClick={() => setDiagnosticPreview((v) => !v)}
              className="flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{diagnosticPreview ? 'إغلاق المعاينة التشخيصية' : 'معاينة تشخيصية (غير صالحة كعرض تجاري)'}</span>
            </button>
          </div>

          <ul className="space-y-2">
            {calc.blockingErrors.map((err, idx) => (
              <li
                key={`${err.code}-${idx}`}
                className="rounded-xl border border-red-500/30 bg-[var(--fp-panel)]/70 px-3 py-2 text-xs space-y-1"
              >
                <div className="font-bold text-red-300">
                  {err.roomName ? `الغرفة / القطعة: ${err.roomName}` : 'إعدادات النظام / المشروع'} — {err.message}
                </div>
                <div className="text-[11px] text-[var(--fp-muted)]">
                  <strong className="text-amber-300">الحل المقترح:</strong> {err.fixHint}
                </div>
              </li>
            ))}
          </ul>

          {diagnosticPreview && (
            <div
              data-testid="diagnostic-preview-panel"
              className="rounded-xl border-2 border-dashed border-amber-400/60 bg-amber-500/10 p-3.5 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2 font-extrabold text-amber-300">
                <span>معاينة تشخيصية هندسية فقط — غير صالحة كعرض سعر تجاري رسمي</span>
                <span className="font-num">{calc.blockingErrors.length} أخطاء</span>
              </div>
              <p className="text-[11px] text-[var(--fp-text)]">
                المساحة الصافية الأولية للغرف السليمة: <strong className="font-num">{formatArea(effectiveAreas.net)}</strong> ·
                العرض التجاري النهائي (الطباعة والمشاركة) محجوب تماماً حتى تصحيح جميع البنود المعيقة أعلاه.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Printable Header */}
      <div className="hidden print-only border-b border-slate-300 pb-3 mb-4 space-y-1">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-slate-900">
            FloorPulse AI — {isBlocked ? 'تقرير تشخيصي موقوف (غير تجاري)' : `عرض سعر ومخطط ${FLOORING_SYSTEM_LABELS[system]}`}
          </h2>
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
        {system === 'roll' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
            <div>
              <span className="font-bold text-emerald-300">
                {isPlainCarpetMode ? 'نمط الموكيت السادة (بدون تكرار نقشة)' : 'نمط السجاد / الموكيت المنقوش'}
              </span>
              <span className="mr-2 text-[11px] text-[var(--fp-muted)]">
                {isPlainCarpetMode
                  ? 'تكرار النقشة معطّل تلقائياً (0m) مع دعم قيد توحيد اتجاه الوبرة.'
                  : 'يمكن تفعيل نمط الموكيت السادة لإخفاء تكرار النقشة وتوحيد اتجاه الوبرة.'}
              </span>
            </div>
            <button
              type="button"
              data-testid="calc-plain-carpet-toggle"
              onClick={() => {
                const next = !isPlainCarpetMode;
                void updateActiveProject((p) => ({
                  ...p,
                  config: {
                    ...p.config,
                    isPlainCarpetMode: next,
                    patternRepeatM: next ? 0 : p.config.patternRepeatM,
                    unifyPileDirection: next ? true : p.config.unifyPileDirection,
                    allowAutoRotate: next ? false : p.config.allowAutoRotate,
                  },
                  rooms: next
                    ? p.rooms.map((r) => ({ ...r, isPlainCarpet: true, patternRepeatM: 0, patternStartOffsetM: 0 }))
                    : p.rooms.map((r) => ({ ...r, isPlainCarpet: false })),
                }));
              }}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                isPlainCarpetMode
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-[var(--fp-border)] bg-[var(--fp-panel)] text-[var(--fp-text)] hover:border-emerald-400'
              }`}
            >
              {isPlainCarpetMode ? '✓ وضع الموكيت السادة مفعّل' : 'تفعيل وضع الموكيت السادة'}
            </button>
          </div>
        )}

        {(system === 'roll' || system === 'mosque') && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">عرض الرول (m)</span>
              <EnglishNumberInput
                value={activeProject.config.rollWidthM}
                onValueChange={(raw) => { if (raw !== '') updateNumericConfig('rollWidthM', raw); }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">طول الرول (m)</span>
              <EnglishNumberInput
                value={activeProject.config.rollLengthM}
                onValueChange={(raw) => { if (raw !== '') updateNumericConfig('rollLengthM', raw); }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            {!isPlainCarpetMode && (
              <label className="space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">تكرار النقشة (m)</span>
                <EnglishNumberInput
                  value={activeProject.config.patternRepeatM}
                  onValueChange={(raw) => { if (raw !== '') updateNumericConfig('patternRepeatM', raw); }}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
            )}
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">سماحية القص (m)</span>
              <EnglishNumberInput
                value={activeProject.config.cuttingAllowanceM}
                onValueChange={(raw) => { if (raw !== '') updateNumericConfig('cuttingAllowanceM', raw); }}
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
                  <EnglishNumberInput
                    allowNegative
                    value={activeProject.config.qiblaAngleDeg ?? 0}
                    onValueChange={(raw) => { if (raw !== '' && raw !== '-') updateNumericConfig('qiblaAngleDeg', raw); }}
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
              <EnglishNumberInput
                value={activeProject.config.tileWidthCm ?? 50}
                onValueChange={(raw) => { if (raw !== '') updateNumericConfig('tileWidthCm', raw); }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">طول البلاطة (cm)</span>
              <EnglishNumberInput
                value={activeProject.config.tileLengthCm ?? 50}
                onValueChange={(raw) => { if (raw !== '') updateNumericConfig('tileLengthCm', raw); }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">قطع بالصندوق</span>
              <EnglishNumberInput
                integer
                value={activeProject.config.piecesPerBox ?? 20}
                onValueChange={(raw) => { if (raw !== '') updateNumericConfig('piecesPerBox', raw); }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">تغطية الكرتون (m²)</span>
              <EnglishNumberInput
                value={activeProject.config.boxCoverageM2 ?? 5}
                onValueChange={(raw) => { if (raw !== '') updateNumericConfig('boxCoverageM2', raw); }}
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
              <EnglishNumberInput
                placeholder={String(TILE_PATTERN_WASTE_PCT[activeProject.config.tilePattern ?? 'quarter_turn'])}
                value={activeProject.config.tileWasteOverridePct ?? ''}
                onValueChange={(raw) => {
                  const val = raw.trim();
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
              <EnglishNumberInput
                value={activeProject.config.rugFinishingRatePerM ?? 18}
                onValueChange={(raw) => { if (raw !== '') updateNumericConfig('rugFinishingRatePerM', raw); }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
          </div>
        )}

        {/* Pricing Inputs */}
        <div className="grid grid-cols-2 gap-3 border-t border-[var(--fp-border)] pt-3 md:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'سعر الخامة (SAR/m²)', key: 'materialPricePerM2' as const, val: activeProject.config.materialPricePerM2 },
            { label: 'اللباد (SAR/m²)', key: 'underlayPricePerM2' as const, val: activeProject.config.underlayPricePerM2 },
            { label: 'التركيب (SAR/m²)', key: 'installPricePerM2' as const, val: activeProject.config.installPricePerM2 },
            { label: 'النقل (SAR)', key: 'transportCost' as const, val: activeProject.config.transportCost },
            { label: 'الخصم (SAR)', key: 'discountAmount' as const, val: activeProject.config.discountAmount },
            { label: 'الضريبة (%)', key: 'vatRatePct' as const, val: activeProject.config.vatRatePct },
          ].map(({ label, key, val }) => (
            <label key={key} className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">{label}</span>
              <EnglishNumberInput
                value={val}
                onValueChange={(raw) => { if (raw !== '') updateNumericConfig(key, raw); }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>
          ))}
        </div>

        {/* Extras & Accessories */}
        <div className="grid grid-cols-2 gap-3 border-t border-[var(--fp-border)] pt-3 md:grid-cols-4">
          <label className="space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">نعلات / إطارات (m طولي)</span>
            <EnglishNumberInput
              value={activeProject.config.skirtingLinearM ?? 0}
              onValueChange={(raw) => { if (raw !== '') updateNumericConfig('skirtingLinearM', raw); }}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">سعر النعلات (SAR/m)</span>
            <EnglishNumberInput
              value={activeProject.config.skirtingRatePerM ?? 0}
              onValueChange={(raw) => { if (raw !== '') updateNumericConfig('skirtingRatePerM', raw); }}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">فك وإزالة القديم (SAR/m²)</span>
            <EnglishNumberInput
              value={activeProject.config.removalRatePerM2 ?? 0}
              onValueChange={(raw) => { if (raw !== '') updateNumericConfig('removalRatePerM2', raw); }}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--fp-muted)]">غراء / لاصق (SAR/m²)</span>
            <EnglishNumberInput
              value={activeProject.config.adhesiveRatePerM2 ?? 0}
              onValueChange={(raw) => { if (raw !== '') updateNumericConfig('adhesiveRatePerM2', raw); }}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
            />
          </label>
        </div>

        {(system === 'roll' || system === 'mosque') && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center gap-5 text-xs font-semibold">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="allow-auto-rotate-checkbox"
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
                  data-testid="calc-unify-pile-checkbox"
                  checked={Boolean(activeProject.config.unifyPileDirection)}
                  onChange={(e) => {
                    const unify = e.target.checked;
                    void updateActiveProject((p) => ({
                      ...p,
                      config: {
                        ...p.config,
                        unifyPileDirection: unify,
                        allowAutoRotate: unify ? false : p.config.allowAutoRotate,
                      },
                    }));
                  }}
                  className="h-4 w-4 accent-[#10B981]"
                />
                <span>توحيد اتجاه الوبرة لجميع الشرائح</span>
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

            {pileRotationConflict && (
              <div
                role="alert"
                data-testid="calc-pile-rotation-warning"
                className="flex items-start gap-2 rounded-lg border border-amber-500/45 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-300"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  تحذير اتجاه الوبرة: تفعيل التدوير التلقائي مع الموكيت السادة أو خيار «توحيد اتجاه الوبرة» قد يدير بعض الشرائح 90° ويسبب اختلافاً بصرياً في انعكاس الوبرة. أوقف التدوير التلقائي للحفاظ على اتجاه موحد.
                </span>
              </div>
            )}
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
                {system === 'area_rug' && rugShape === 'round'
                  ? 'القطر (m)'
                  : system === 'area_rug' && rugShape === 'square'
                    ? 'طول الضلع (m)'
                    : 'الطول الكلي (m)'}
              </span>
              <EnglishNumberInput
                value={roomLen}
                onValueChange={setRoomLen}
                aria-label="الطول الكلي"
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
              />
            </label>

            {!(system === 'area_rug' && (rugShape === 'round' || rugShape === 'square')) && (
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">العرض الكلي (m)</span>
                <EnglishNumberInput
                  value={roomWid}
                  onValueChange={setRoomWid}
                  aria-label="العرض الكلي"
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
            )}

            {system === 'area_rug' ? (
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الكمية (قطع)</span>
                <EnglishNumberInput
                  integer
                  value={rugQty}
                  onValueChange={setRugQty}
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
                <EnglishNumberInput
                  value={cutLen}
                  onValueChange={setCutLen}
                  aria-label="طول الجزء المقتطع"
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">عرض الجزء المقتطع (m)</span>
                <EnglishNumberInput
                  value={cutWid}
                  onValueChange={setCutWid}
                  aria-label="عرض الجزء المقتطع"
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
            </div>
          )}

          {system === 'area_rug' && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">تسعير القطعة</span>
                <select
                  value={rugPricingMode}
                  onChange={(e) => setRugPricingMode(e.target.value as RugPricingMode)}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
                >
                  <option value="per_m2">بالمتر المربع (SAR/m²)</option>
                  <option value="per_piece">سعر ثابت للقطعة (SAR)</option>
                </select>
              </label>
              {rugPricingMode === 'per_piece' && (
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--fp-muted)]">سعر القطعة الواحدة (SAR)</span>
                  <EnglishNumberInput
                    value={rugPiecePrice}
                    onValueChange={setRugPiecePrice}
                    placeholder="650"
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                  />
                </label>
              )}
            </div>
          )}

          {system === 'mosque' && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">عدد الأعمدة الداخلية</span>
                <EnglishNumberInput
                  integer
                  value={colCount}
                  onValueChange={setColCount}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">مساحة كل عمود (m²)</span>
                <EnglishNumberInput
                  value={colArea}
                  onValueChange={setColArea}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num"
                />
              </label>
            </div>
          )}

          {(system === 'roll' || system === 'mosque') && (
            <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)]/60 p-2.5 space-y-2">
              <button
                type="button"
                data-testid="toggle-room-material-override"
                onClick={() => setRoomCustomMatOpen((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-bold text-[var(--fp-cyan)]"
              >
                <span>تخصيص خامة / سعر / تشغيلة / نقشة لهذه الغرفة (اختياري لتعدد الخامات)</span>
                <span className="text-[11px] text-[var(--fp-muted)]">{roomCustomMatOpen ? 'إخفاء' : 'فتح'}</span>
              </button>

              {roomCustomMatOpen && (
                <div className="grid grid-cols-2 gap-2.5 pt-1 md:grid-cols-4">
                  <label className="space-y-1">
                    <span className="text-[10px] font-semibold text-[var(--fp-muted)]">اختيار من الكتالوج</span>
                    <select
                      value={roomCatalogId}
                      data-testid="room-catalog-select"
                      onChange={(e) => {
                        const cid = e.target.value;
                        setRoomCatalogId(cid);
                        const found = store.catalog.find((c) => c.id === cid);
                        if (found) {
                          const isPlain = found.category === 'موكيت سادة' || Boolean(found.isPlainCarpet);
                          setRoomMaterialName(found.name);
                          setRoomPriceM2(String(found.pricePerM2));
                          setRoomRollWid(String(found.rollWidthM));
                          setRoomRollLen(String(found.rollLengthM));
                          setRoomRepeatM(isPlain ? '0' : String(found.patternRepeatM));
                        }
                      }}
                      className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1.5 text-xs"
                    >
                      <option value="">خامة المشروع الافتراضية</option>
                      {store.catalog.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.pricePerM2} SAR)
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-semibold text-[var(--fp-muted)]">اسم الخامة</span>
                    <input
                      type="text"
                      value={roomMaterialName}
                      onChange={(e) => setRoomMaterialName(e.target.value)}
                      placeholder="اختياري"
                      className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1.5 text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-semibold text-[var(--fp-muted)]">سعر الغرفة (SAR/m²)</span>
                    <EnglishNumberInput
                      value={roomPriceM2}
                      onValueChange={setRoomPriceM2}
                      placeholder={String(activeProject.config.materialPricePerM2)}
                      data-testid="room-price-input"
                      className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1.5 text-xs font-num"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-semibold text-[var(--fp-muted)]">رقم التشغيلة (Lot)</span>
                    <input
                      type="text"
                      value={roomLotNumber}
                      onChange={(e) => setRoomLotNumber(e.target.value)}
                      placeholder="مثال: LOT-2026A"
                      className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1.5 text-xs font-num"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-semibold text-[var(--fp-muted)]">عرض الرول (m)</span>
                    <EnglishNumberInput
                      value={roomRollWid}
                      onValueChange={setRoomRollWid}
                      placeholder={String(activeProject.config.rollWidthM)}
                      className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1.5 text-xs font-num"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] font-semibold text-[var(--fp-muted)]">طول الرول (m)</span>
                    <EnglishNumberInput
                      value={roomRollLen}
                      onValueChange={setRoomRollLen}
                      placeholder={String(activeProject.config.rollLengthM)}
                      className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1.5 text-xs font-num"
                    />
                  </label>
                  {!(isPlainCarpetMode || selectedRoomCatalogIsPlain) && (
                    <>
                      <label className="space-y-1">
                        <span className="text-[10px] font-semibold text-[var(--fp-muted)]">تكرار النقشة (m)</span>
                        <EnglishNumberInput
                          value={roomRepeatM}
                          onValueChange={setRoomRepeatM}
                          placeholder={String(activeProject.config.patternRepeatM)}
                          className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1.5 text-xs font-num"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] font-semibold text-[var(--fp-muted)]">بداية النقشة / الوصلة (m)</span>
                        <EnglishNumberInput
                          value={roomPatternOffsetM}
                          onValueChange={setRoomPatternOffsetM}
                          placeholder="اختياري"
                          className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1.5 text-xs font-num"
                        />
                      </label>
                    </>
                  )}
                  <label className="space-y-1">
                    <span className="text-[10px] font-semibold text-[var(--fp-muted)]">الوصلات الطولية</span>
                    <select
                      value={roomAllowSeams}
                      onChange={(e) => setRoomAllowSeams(e.target.value as 'inherit' | 'yes' | 'no')}
                      className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1.5 text-xs"
                    >
                      <option value="inherit">تبع إعداد المشروع</option>
                      <option value="yes">مسموح بالوصلات</option>
                      <option value="no">منع الوصلات الطولية</option>
                    </select>
                  </label>
                </div>
              )}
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
                        {(r.materialName || r.materialPricePerM2 !== undefined || r.lotNumber || r.pricingMode === 'per_piece') && (
                          <div className="text-[10px] font-normal text-[var(--fp-muted)]">
                            {r.materialName || 'خامة مخصصة'}
                            {r.pricingMode === 'per_piece' && r.piecePrice !== undefined
                              ? ` · ${formatNum(r.piecePrice, 2)} SAR/قطعة`
                              : r.materialPricePerM2 !== undefined
                                ? ` · ${formatNum(r.materialPricePerM2, 2)} SAR/m²`
                                : ''}
                            {r.lotNumber ? ` · LOT ${r.lotNumber}` : ''}
                          </div>
                        )}
                        {rp?.patternMatchStatus === 'needs_field_check' && (
                          <div className="text-[10px] font-semibold text-amber-400">
                            مطابقة النقشة تحتاج تحققًا ميدانيًا
                          </div>
                        )}
                        {r.pileDirectionOverride && (
                          <div className="text-[10px] font-normal text-[var(--fp-cyan)]">
                            قيد وبرة: {r.pileDirectionOverride === 'directional' ? 'مقيد' : r.pileDirectionOverride === 'free' ? 'حر' : 'ثنائي'}
                          </div>
                        )}
                        {r.isPlainCarpet && (
                          <div data-testid="calc-plain-badge" className="text-[10px] font-semibold text-emerald-400">
                            موكيت سادة · بدون تكرار نقشة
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
                          <div>
                            <span>{formatIntEn(mp.usableRowCount)} صف صلاة · {formatIntEn(mp.estimatedWorshippers)} مصلي</span>
                            {mp.installRowCount !== mp.usableRowCount && (
                              <div className="text-[10px] text-[var(--fp-muted)]">
                                شرائح القص والتركيب: {formatIntEn(mp.installRowCount)}
                              </div>
                            )}
                          </div>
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
            <EnglishNumberInput
              integer
              value={activeProject.validityDays ?? 14}
              onValueChange={(raw) => {
                if (raw === '') return;
                void updateActiveProject((p) => ({
                  ...p,
                  validityDays: Math.max(1, Math.min(365, Math.round(parseStrictNumber(raw) ?? 14))),
                }));
              }}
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
                <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--fp-muted)]">
                  <span>السعة ({mosqueSummary.isEstimated ? 'تقديري' : 'صفوف كاملة'})</span>
                  {mosqueSummary.isEstimated && (
                    <span
                      data-testid="mosque-estimated-badge"
                      className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300"
                    >
                      تقديري
                    </span>
                  )}
                </div>
                <div className="mt-1 font-num text-base font-bold text-emerald-400" data-testid="mosque-worshippers-kpi">
                  {formatIntEn(mosqueSummary.totalEstimatedWorshippers)} مصلي
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">بعرض كتف 0.60m للصفوف المكتملة</div>
              </div>
              <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
                <div className="text-[11px] text-[var(--fp-muted)]">الصفوف القابلة للصلاة</div>
                <div className="mt-1 font-num text-base font-bold" data-testid="mosque-usable-rows-kpi">
                  {formatIntEn(mosqueSummary.totalUsableRowCount)} صف
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">
                  {formatNum(mosqueSummary.totalRowLinearM)} m طولي
                  {mosqueSummary.totalInstallRowCount !== mosqueSummary.totalUsableRowCount
                    ? ` · شرائح التركيب: ${formatIntEn(mosqueSummary.totalInstallRowCount)}`
                    : ''}
                </div>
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
              {rugSummary.referenceRoomAreaM2 && rugSummary.coveredUnionAreaM2 !== undefined && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3">
                  <div className="text-[11px] text-[var(--fp-muted)]">تغطية الغرفة المرجعية</div>
                  <div className="mt-1 font-num text-base font-bold text-emerald-300" data-testid="rug-room-coverage-kpi">
                    {formatNum(rugSummary.coveredUnionAreaM2)} / {formatNum(rugSummary.referenceRoomAreaM2)} m²
                  </div>
                  <div className="mt-0.5 font-num text-[10px] text-[var(--fp-muted)]">
                    تغطية {formatNum(rugSummary.coveragePct ?? 0, 1)}% · المتبقي {formatNum(Math.max(0, rugSummary.referenceRoomAreaM2 - rugSummary.coveredUnionAreaM2))} m²
                  </div>
                </div>
              )}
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
            <div className="mt-1 font-num text-base font-bold" data-testid="material-cost-kpi">
              {isBlocked ? 'موقوف' : formatCurrency(pricingSummary.materialCost)}
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">
              {(cuttingSummary.materialGroups?.length ?? 0) > 1
                ? `مجمّع لعدد ${cuttingSummary.materialGroups?.length} خامات`
                : `${cuttingSummary.materialGroups?.[0]?.materialPricePerM2 ?? activeProject.config.materialPricePerM2} SAR/m²`}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">اللباد + التركيب</div>
            <div className="mt-1 font-num text-base font-bold">
              {isBlocked ? 'موقوف' : formatCurrency(pricingSummary.underlayCost + pricingSummary.installCost)}
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">
              لباد {formatCurrency(pricingSummary.underlayCost)} · تركيب {formatCurrency(pricingSummary.installCost)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">الإضافات والنقل</div>
            <div className="mt-1 font-num text-base font-bold">
              {isBlocked ? 'موقوف' : formatCurrency(extrasSummary.totalExtrasCost + pricingSummary.transportCost)}
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">
              إضافات {formatCurrency(extrasSummary.totalExtrasCost)} · نقل {formatCurrency(pricingSummary.transportCost)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3">
            <div className="text-[11px] text-[var(--fp-muted)]">الضريبة ({activeProject.config.vatRatePct}%)</div>
            <div className="mt-1 font-num text-base font-bold">
              {isBlocked ? 'موقوف' : formatCurrency(pricingSummary.vatAmount)}
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">قبل الضريبة {formatCurrency(pricingSummary.subtotalBeforeTax)}</div>
          </div>
          <div className={`rounded-xl border p-3 ${isBlocked ? 'border-red-500/50 bg-red-500/10' : 'border-[var(--fp-gold)]/50 bg-amber-500/10'}`}>
            <div className="text-[11px] text-[var(--fp-muted)]">الإجمالي النهائي</div>
            <div
              className={`mt-1 font-num text-base font-bold ${isBlocked ? 'text-red-400' : 'text-[var(--fp-gold)]'}`}
              data-testid="grand-total-kpi"
            >
              {isBlocked ? 'موقوف (خطأ هندسي)' : formatCurrency(pricingSummary.grandTotal)}
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--fp-muted)]">
              {isBlocked ? 'عالج الأخطاء أعلاه لإصدار التسعير' : 'شامل الضريبة'}
            </div>
          </div>
        </div>

        {/* Multi-Material Groups & Physical Roll Packing Summary */}
        {(system === 'roll' || system === 'mosque') &&
          !isBlocked &&
          ((cuttingSummary.materialGroups?.length ?? 0) > 0 || (cuttingSummary.rollPacks?.length ?? 0) > 0) && (
            <div className="grid grid-cols-1 gap-3 border-t border-[var(--fp-border)] pt-3 lg:grid-cols-2">
              {cuttingSummary.materialGroups && cuttingSummary.materialGroups.length > 0 && (
                <div
                  data-testid="material-groups-summary"
                  className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)]/70 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[var(--fp-gold)]">
                      توزيع الخامات ومجموعات القص ({cuttingSummary.materialGroups.length})
                    </h4>
                  </div>
                  <div className="space-y-1.5 text-[11px]">
                    {cuttingSummary.materialGroups.map((grp) => (
                      <div
                        key={grp.groupKey}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2.5 py-1.5"
                      >
                        <div>
                          <div className="font-bold text-[var(--fp-text)]">
                            {grp.materialName}
                            {grp.lotNumber ? <span className="mr-1.5 font-num text-[10px] text-[var(--fp-cyan)]">LOT {grp.lotNumber}</span> : null}
                          </div>
                          <div className="text-[10px] text-[var(--fp-muted)] font-num">
                            رول {grp.rollWidthM}×{grp.rollLengthM}m · {grp.rollsNeeded} رول · {formatArea(grp.orderedAreaM2)}
                          </div>
                        </div>
                        <div className="text-left font-num">
                          <div className="font-bold text-[var(--fp-gold)]">{formatCurrency(grp.materialCost)}</div>
                          <div className="text-[10px] text-[var(--fp-muted)]">{formatNum(grp.materialPricePerM2, 2)} SAR/m²</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {cuttingSummary.rollPacks && cuttingSummary.rollPacks.length > 0 && (
                <div
                  data-testid="roll-packs-summary"
                  className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)]/70 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[var(--fp-cyan)]">
                      تفاصيل تجميع الرولات والذيل المتبقي ({cuttingSummary.rollPacks.length} رول)
                    </h4>
                  </div>
                  <div className="space-y-1.5 text-[11px] max-h-44 overflow-y-auto fp-scroll">
                    {cuttingSummary.rollPacks.map((rp) => (
                      <div
                        key={rp.rollNumber}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2.5 py-1.5 font-num"
                      >
                        <div>
                          <span className="font-bold text-[var(--fp-gold)]">رول #{rp.rollNumber}</span>
                          <span className="mx-1.5 text-[var(--fp-muted)]">·</span>
                          <span className="text-[var(--fp-text)]">{rp.materialName}</span>
                          {rp.lotNumber && <span className="mr-1.5 text-[10px] text-[var(--fp-cyan)]">[{rp.lotNumber}]</span>}
                        </div>
                        <div className="text-left">
                          <span>مستخدم {formatNum(rp.usedLengthM)} / {formatNum(rp.rollLengthM)} m</span>
                          <span className="mr-2 text-[var(--fp-cyan)]">· المتبقي {formatNum(rp.tailLengthM)} m</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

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
