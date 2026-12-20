import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import { Plus, Search, Trash2, Pencil, Sparkles, Ruler, X } from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { AreaRugShape, CatalogItem, FlooringSystem, MaterialCategory, PileDirection, RugPricingMode, TilePattern } from '../types';
import { parseStrictNumber, isFiniteNonNegative, isFinitePositive } from '../engines/cutting/cuttingEngine';
import { FLOORING_SYSTEM_LABELS, MOSQUE_ROW_WIDTHS, RUG_SHAPE_LABELS, TILE_PATTERN_LABELS } from '../engines/flooring/flooringSystemsEngine';
import { createDefaultAreaRugItem, createInitialAreaRugLayout } from '../engines/areaRug/rugPlacement';
import { resolveEffectiveStudioSide } from '../engines/studio/studioSide';
import { createDefaultPlainCarpetConfig } from '../engines/visualization/plainCarpetRenderer';
import { validateAndReadImageFile } from '../services/images/imageValidation';
import { isAllowedImageSource } from '../services/images/imagePolicy';
import { formatCurrency, formatNum, uid } from '../utils/format';
import { EnglishNumberInput } from '../components/common/EnglishInputs';

interface CatalogPageProps {
  store: FloorPulseStore;
}

const CATEGORIES: MaterialCategory[] = ['سجاد', 'موكيت', 'موكيت سادة', 'باركيه', 'فينيل', 'عشب صناعي'];

export function CatalogPage({ store }: CatalogPageProps) {
  const { catalog, persistCatalog, updateStudio, updateActiveProject, setActivePage, pushToast } = store;

  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<string>('الكل');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [collection, setCollection] = useState('');
  const [color, setColor] = useState('');
  const [category, setCategory] = useState<MaterialCategory>('سجاد');
  const [flooringSystem, setFlooringSystem] = useState<FlooringSystem>('roll');
  const [price, setPrice] = useState('85');
  const [rollWidth, setRollWidth] = useState('4');
  const [rollLength, setRollLength] = useState('25');
  const [patternRepeat, setPatternRepeat] = useState('0');
  const [pileDirection, setPileDirection] = useState<PileDirection>('directional');
  const [tileWcm, setTileWcm] = useState('50');
  const [tileLcm, setTileLcm] = useState('50');
  const [piecesPerBox, setPiecesPerBox] = useState('20');
  const [boxCoverageM2, setBoxCoverageM2] = useState('5');
  const [defaultTilePattern, setDefaultTilePattern] = useState<TilePattern>('quarter_turn');
  const [defaultRowWidthM, setDefaultRowWidthM] = useState('1.25');
  const [defaultFinishingRatePerM, setDefaultFinishingRatePerM] = useState('18');
  const [rugPricingMode, setRugPricingMode] = useState<RugPricingMode>('per_m2');
  const [piecePrice, setPiecePrice] = useState('650');
  const [defaultRugLengthM, setDefaultRugLengthM] = useState('3');
  const [defaultRugWidthM, setDefaultRugWidthM] = useState('2');
  const [defaultRugShape, setDefaultRugShape] = useState<AreaRugShape>('rect');
  const [specs, setSpecs] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [colorCode, setColorCode] = useState('');
  const [yarnType, setYarnType] = useState('');
  const [pileType, setPileType] = useState('');
  const [pileHeightMm, setPileHeightMm] = useState('');
  const [totalThicknessMm, setTotalThicknessMm] = useState('');
  const [installPricePerM2, setInstallPricePerM2] = useState('');
  const [underlayPricePerM2, setUnderlayPricePerM2] = useState('');

  const isPlainCategory = category === 'موكيت سادة';

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setSku('');
    setCollection('');
    setColor('');
    setCategory('سجاد');
    setFlooringSystem('roll');
    setPrice('85');
    setRollWidth('4');
    setRollLength('25');
    setPatternRepeat('0');
    setPileDirection('directional');
    setTileWcm('50');
    setTileLcm('50');
    setPiecesPerBox('20');
    setBoxCoverageM2('5');
    setDefaultTilePattern('quarter_turn');
    setDefaultRowWidthM('1.25');
    setDefaultFinishingRatePerM('18');
    setRugPricingMode('per_m2');
    setPiecePrice('650');
    setDefaultRugLengthM('3');
    setDefaultRugWidthM('2');
    setDefaultRugShape('rect');
    setSpecs('');
    setImageUrl('');
    setColorCode('');
    setYarnType('');
    setPileType('');
    setPileHeightMm('');
    setTotalThicknessMm('');
    setInstallPricePerM2('');
    setUnderlayPricePerM2('');
    setError(null);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await validateAndReadImageFile(file);
    if (!res.ok || !res.dataUrl) {
      setError(res.error ?? 'فشل التحقق من الصورة.');
      return;
    }
    setError(null);
    setImageUrl(res.dataUrl);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const p = parseStrictNumber(price);
    const rw = parseStrictNumber(rollWidth);
    const rl = parseStrictNumber(rollLength);
    const pr = parseStrictNumber(patternRepeat);

    if (!name.trim()) {
      setError('اسم المنتج/الخامة مطلوب.');
      return;
    }
    if (p === null || !isFiniteNonNegative(p)) {
      setError('السعر يجب أن يكون رقماً صالحاً غير سالب.');
      return;
    }
    if (rw === null || !isFinitePositive(rw) || rl === null || !isFinitePositive(rl)) {
      setError('عرض وطول الرول يجب أن يكونا أكبر من الصفر.');
      return;
    }
    if (pr === null || !isFiniteNonNegative(pr)) {
      setError('تكرار النقشة لا يمكن أن يكون سالباً.');
      return;
    }
    if (!isAllowedImageSource(imageUrl, { allowEmpty: true })) {
      setError('مصدر صورة الخامة غير مصرح به أو يتجاوز الحد المسموح.');
      return;
    }

    setError(null);
    const tw = parseStrictNumber(tileWcm);
    const tl = parseStrictNumber(tileLcm);
    const ppbRaw = parseStrictNumber(piecesPerBox);
    const bCov = parseStrictNumber(boxCoverageM2);
    const rW = parseStrictNumber(defaultRowWidthM) ?? 1.25;
    const fRate = parseStrictNumber(defaultFinishingRatePerM) ?? 18;
    const pPrice = parseStrictNumber(piecePrice);
    const dRugLen = parseStrictNumber(defaultRugLengthM);
    const dRugWid = parseStrictNumber(defaultRugWidthM);

    if (flooringSystem === 'area_rug') {
      if (dRugLen === null || !isFinitePositive(dRugLen) || dRugLen < 0.2 || dRugLen > 50) {
        setError('الطول الافتراضي لسجاد القطع يجب أن يكون بين 0.2 و 50 م.');
        return;
      }
      if (dRugWid === null || !isFinitePositive(dRugWid) || dRugWid < 0.2 || dRugWid > 50) {
        setError('العرض الافتراضي لسجاد القطع يجب أن يكون بين 0.2 و 50 م.');
        return;
      }
      if (rugPricingMode === 'per_piece' && (pPrice === null || !isFiniteNonNegative(pPrice))) {
        setError('سعر القطعة الواحدة يجب أن يكون رقماً صالحاً غير سالب.');
        return;
      }
    }

    if (flooringSystem === 'tiles') {
      if (tw === null || tw < 5 || tw > 300 || tl === null || tl < 5 || tl > 300) {
        setError('أبعاد البلاطة يجب أن تكون بين 5 و 300 سم.');
        return;
      }
      if (ppbRaw === null || !Number.isInteger(ppbRaw) || ppbRaw < 1 || ppbRaw > 500) {
        setError('عدد القطع في الكرتون يجب أن يكون عدداً صحيحاً بين 1 و 500.');
        return;
      }
      const expectedCov = ((tw / 100) * (tl / 100)) * ppbRaw;
      const tol = Math.max(0.01, expectedCov * 0.02);
      if (bCov === null || !isFinitePositive(bCov) || Math.abs(bCov - expectedCov) > tol) {
        setError(`تغطية الكرتون (${bCov ?? '-'} م²) لا تطابق مساحة البلاطة × العدد (${expectedCov.toFixed(2)} م²).`);
        return;
      }
    }

    const ppb = ppbRaw !== null && Number.isInteger(ppbRaw) ? ppbRaw : 20;

    const phMm = pileHeightMm.trim() ? parseStrictNumber(pileHeightMm) : undefined;
    const ttMm = totalThicknessMm.trim() ? parseStrictNumber(totalThicknessMm) : undefined;
    const instM2 = installPricePerM2.trim() ? parseStrictNumber(installPricePerM2) : undefined;
    const undM2 = underlayPricePerM2.trim() ? parseStrictNumber(underlayPricePerM2) : undefined;
    if (phMm !== undefined && (phMm === null || !isFinitePositive(phMm))) {
      setError('ارتفاع الوبرة (mm) يجب أن يكون رقماً موجباً.');
      return;
    }
    if (ttMm !== undefined && (ttMm === null || !isFinitePositive(ttMm))) {
      setError('السماكة الإجمالية (mm) يجب أن تكون رقماً موجباً.');
      return;
    }
    if (instM2 !== undefined && (instM2 === null || !isFiniteNonNegative(instM2))) {
      setError('سعر التركيب المخصص يجب أن يكون رقماً غير سالب.');
      return;
    }
    if (undM2 !== undefined && (undM2 === null || !isFiniteNonNegative(undM2))) {
      setError('سعر اللباد المخصص يجب أن يكون رقماً غير سالب.');
      return;
    }

    const effectiveSystem: FlooringSystem = isPlainCategory ? 'roll' : flooringSystem;
    const payload: CatalogItem = {
      id: editingId ?? uid('mat'),
      sku: sku.trim(),
      name: name.trim(),
      collection: collection.trim() || (isPlainCategory ? 'موكيت سادة' : 'مجموعة خاصة'),
      color: color.trim() || '-',
      category,
      flooringSystem: effectiveSystem,
      ...(isPlainCategory ? { isPlainCarpet: true } : {}),
      pricePerM2: p,
      rollWidthM: rw,
      rollLengthM: rl,
      patternRepeatM: isPlainCategory ? 0 : pr,
      pileDirection,
      ...(colorCode.trim() ? { colorCode: colorCode.trim() } : {}),
      ...(yarnType.trim() ? { yarnType: yarnType.trim() } : {}),
      ...(pileType.trim() ? { pileType: pileType.trim() } : {}),
      ...(phMm !== undefined && phMm !== null ? { pileHeightMm: phMm } : {}),
      ...(ttMm !== undefined && ttMm !== null ? { totalThicknessMm: ttMm } : {}),
      ...(instM2 !== undefined && instM2 !== null ? { installPricePerM2: instM2 } : {}),
      ...(undM2 !== undefined && undM2 !== null ? { underlayPricePerM2: undM2 } : {}),
      ...(effectiveSystem === 'tiles'
        ? { tileWidthCm: tw ?? 50, tileLengthCm: tl ?? 50, piecesPerBox: ppb, boxCoverageM2: bCov ?? 5, defaultTilePattern }
        : {}),
      ...(effectiveSystem === 'mosque' ? { defaultRowWidthM: rW } : {}),
      ...(effectiveSystem === 'area_rug'
        ? {
            defaultFinishingRatePerM: fRate,
            pricingMode: rugPricingMode,
            ...(rugPricingMode === 'per_piece' ? { piecePrice: pPrice ?? 0 } : {}),
            defaultRugLengthM: dRugLen ?? 3,
            defaultRugWidthM: defaultRugShape === 'round' || defaultRugShape === 'square' ? (dRugLen ?? 3) : (dRugWid ?? 2),
            defaultRugShape,
          }
        : {}),
      specs: specs.trim(),
      imageUrl: imageUrl || '/assets/textures/beige-loop-carpet.jpg',
      textureUrl: imageUrl || '/assets/textures/beige-loop-carpet.jpg',
      createdAt: new Date().toISOString(),
    };

    const next = editingId
      ? catalog.map((item) => (item.id === editingId ? payload : item))
      : [payload, ...catalog];

    const ok = await persistCatalog(next);
    if (ok) {
      pushToast('success', editingId ? `تم تحديث الخامة "${payload.name}".` : `تمت إضافة الخامة "${payload.name}".`);
      resetForm();
    }
  };

  const startEdit = (item: CatalogItem) => {
    setEditingId(item.id);
    setName(item.name);
    setSku(item.sku);
    setCollection(item.collection);
    setColor(item.color);
    setCategory(item.category);
    setFlooringSystem(item.flooringSystem ?? 'roll');
    setPrice(String(item.pricePerM2));
    setRollWidth(String(item.rollWidthM));
    setRollLength(String(item.rollLengthM));
    setPatternRepeat(String(item.patternRepeatM));
    setPileDirection(item.pileDirection);
    setTileWcm(String(item.tileWidthCm ?? 50));
    setTileLcm(String(item.tileLengthCm ?? 50));
    setPiecesPerBox(String(item.piecesPerBox ?? 20));
    setBoxCoverageM2(String(item.boxCoverageM2 ?? 5));
    setDefaultTilePattern(item.defaultTilePattern ?? 'quarter_turn');
    setDefaultRowWidthM(String(item.defaultRowWidthM ?? 1.25));
    setDefaultFinishingRatePerM(String(item.defaultFinishingRatePerM ?? 18));
    setRugPricingMode(item.pricingMode ?? 'per_m2');
    setPiecePrice(String(item.piecePrice ?? 650));
    setDefaultRugLengthM(String(item.defaultRugLengthM ?? 3));
    setDefaultRugWidthM(String(item.defaultRugWidthM ?? 2));
    setDefaultRugShape(item.defaultRugShape ?? 'rect');
    setSpecs(item.specs);
    setImageUrl(item.imageUrl);
    setColorCode(item.colorCode ?? '');
    setYarnType(item.yarnType ?? '');
    setPileType(item.pileType ?? '');
    setPileHeightMm(item.pileHeightMm !== undefined ? String(item.pileHeightMm) : '');
    setTotalThicknessMm(item.totalThicknessMm !== undefined ? String(item.totalThicknessMm) : '');
    setInstallPricePerM2(item.installPricePerM2 !== undefined ? String(item.installPricePerM2) : '');
    setUnderlayPricePerM2(item.underlayPricePerM2 !== undefined ? String(item.underlayPricePerM2) : '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const convertToPlainCarpet = async (item: CatalogItem) => {
    const next = catalog.map((c) =>
      c.id === item.id
        ? {
            ...c,
            category: 'موكيت سادة' as MaterialCategory,
            flooringSystem: 'roll' as FlooringSystem,
            isPlainCarpet: true,
            patternRepeatM: 0,
          }
        : c,
    );
    const ok = await persistCatalog(next);
    if (ok) {
      pushToast('success', `تم تحويل "${item.name}" إلى تصنيف «موكيت سادة» مع الحفاظ على كامل البيانات.`);
    }
  };

  const applyToStudio = (item: CatalogItem) => {
    const isPlainItem = item.category === 'موكيت سادة' || item.isPlainCarpet === true;
    const sys = isPlainItem ? 'roll' : (item.flooringSystem ?? 'roll');
    const nextMode =
      isPlainItem
        ? 'plain_carpet'
        : sys === 'tiles'
          ? 'tiles_grid'
          : sys === 'mosque'
            ? 'mosque_rows'
            : sys === 'area_rug'
              ? 'center_rug'
              : 'wall_to_wall';

    updateStudio(
      (prev) => {
        const targetSide = resolveEffectiveStudioSide(prev);
        const targetKey = targetSide === 'B' ? 'layerB' : 'layerA';
        const layoutKey = targetSide === 'B' ? 'areaRugLayoutB' : 'areaRugLayout';
        const nextTex = item.textureUrl || item.imageUrl;
        const shouldForceMode = isPlainItem || sys === 'area_rug' || prev[targetKey].layingMode === 'blank';
        const updatedLayer = {
          ...prev[targetKey],
          catalogItemId: item.id,
          textureUrl: nextTex,
          name: item.name,
          tileSizeM: item.patternRepeatM > 0 ? item.patternRepeatM : 1.2,
          layingMode: shouldForceMode ? nextMode : prev[targetKey].layingMode,
          ...(isPlainItem
            ? {
                plainCarpet: {
                  ...createDefaultPlainCarpetConfig(),
                  ...(prev[targetKey].plainCarpet ?? {}),
                  colorFidelityMode: 'original_color' as const,
                  pileMode: (item.pileDirection === 'free' ? 'free' : 'longitudinal') as 'longitudinal' | 'free',
                  cropMargins: { top: 0, right: 0, bottom: 0, left: 0 },
                  rectifyQuad: undefined,
                },
              }
            : {}),
          ...(item.defaultTilePattern ? { tilePattern: item.defaultTilePattern } : {}),
          ...(item.defaultRowWidthM ? { mosqueRowWidthM: item.defaultRowWidthM } : {}),
          ...(sys === 'area_rug'
            ? {
                rugShape: item.defaultRugShape ?? prev[targetKey].rugShape ?? 'rect',
                rugLengthM: item.defaultRugLengthM ?? prev[targetKey].rugLengthM ?? 3.0,
                rugWidthM: item.defaultRugWidthM ?? prev[targetKey].rugWidthM ?? 2.0,
                rugPricingMode: item.pricingMode ?? 'per_m2',
                rugPiecePrice: item.piecePrice,
              }
            : {}),
        };

        const curTargetLayout = targetSide === 'B' ? prev.areaRugLayoutB : prev.areaRugLayout;
        let nextTargetAreaRugLayout = curTargetLayout;
        if (updatedLayer.layingMode === 'center_rug') {
          const baseLayout = curTargetLayout ?? createInitialAreaRugLayout(updatedLayer);
          const selId = baseLayout.selectedRugId ?? baseLayout.rugs[0]?.id;
          const nextRugs =
            baseLayout.rugs.length > 0
              ? baseLayout.rugs.map((r) =>
                  r.id === selId
                    ? {
                        ...r,
                        catalogItemId: item.id,
                        name: item.name,
                        textureUrl: nextTex,
                        shape: item.defaultRugShape ?? r.shape,
                        lengthM: item.defaultRugLengthM ?? r.lengthM,
                        widthM:
                          (item.defaultRugShape ?? r.shape) === 'round' || (item.defaultRugShape ?? r.shape) === 'square'
                            ? (item.defaultRugLengthM ?? r.lengthM)
                            : (item.defaultRugWidthM ?? r.widthM),
                        pricingMode: item.pricingMode ?? r.pricingMode ?? 'per_m2',
                        pricePerM2: item.pricePerM2,
                        piecePrice: item.piecePrice,
                      }
                    : r,
                )
              : [createDefaultAreaRugItem(updatedLayer, { id: 'rug-primary-1' })];
          nextTargetAreaRugLayout = {
            ...baseLayout,
            legacyRepeatMode: false,
            rugs: nextRugs,
            selectedRugId: nextRugs[0]?.id ?? selId ?? null,
          };
        }

        return {
          ...prev,
          [targetKey]: updatedLayer,
          ...(nextTargetAreaRugLayout ? { [layoutKey]: nextTargetAreaRugLayout } : {}),
        };
      },
      true,
    );
    pushToast('success', `تم تطبيق "${item.name}" في الاستوديو.`);
    setActivePage('studio');
  };

  const applyToCalculator = async (item: CatalogItem) => {
    const isPlain = item.category === 'موكيت سادة' || item.isPlainCarpet === true;
    await updateActiveProject((p) => ({
      ...p,
      config: {
        ...p.config,
        flooringSystem: isPlain ? 'roll' : (item.flooringSystem ?? p.config.flooringSystem ?? 'roll'),
        isPlainCarpetMode: isPlain,
        unifyPileDirection: isPlain ? item.pileDirection !== 'free' : p.config.unifyPileDirection,
        rollWidthM: item.rollWidthM,
        rollLengthM: item.rollLengthM,
        patternRepeatM: isPlain ? 0 : item.patternRepeatM,
        materialPricePerM2: item.pricePerM2,
        ...(item.installPricePerM2 !== undefined ? { installPricePerM2: item.installPricePerM2 } : {}),
        ...(item.underlayPricePerM2 !== undefined ? { underlayPricePerM2: item.underlayPricePerM2 } : {}),
        allowAutoRotate: isPlain ? item.pileDirection === 'free' : item.pileDirection === 'free',
        ...(item.tileWidthCm ? { tileWidthCm: item.tileWidthCm } : {}),
        ...(item.tileLengthCm ? { tileLengthCm: item.tileLengthCm } : {}),
        ...(item.piecesPerBox ? { piecesPerBox: item.piecesPerBox } : {}),
        ...(item.boxCoverageM2 ? { boxCoverageM2: item.boxCoverageM2 } : {}),
        ...(item.defaultTilePattern ? { tilePattern: item.defaultTilePattern } : {}),
        ...(item.defaultRowWidthM ? { mosqueRowWidthM: item.defaultRowWidthM } : {}),
        ...(item.defaultFinishingRatePerM !== undefined ? { rugFinishingRatePerM: item.defaultFinishingRatePerM } : {}),
      },
    }));
    pushToast('success', `تم تطبيق مواصفات "${item.name}" في الحاسبة.`);
    setActivePage('calculator');
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((i) => {
      if (catFilter !== 'الكل' && i.category !== catFilter) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.collection.toLowerCase().includes(q) ||
        i.color.toLowerCase().includes(q)
      );
    });
  }, [catalog, query, catFilter]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Add / Edit Form */}
      <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--fp-gold)]">
            {editingId ? 'تعديل خامة محفوظة' : 'إضافة منتج / خامة جديدة'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="flex items-center gap-1 text-xs text-[var(--fp-muted)] hover:text-[var(--fp-text)]"
            >
              <X className="h-3.5 w-3.5" /> إلغاء التعديل
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">اسم الموديل *</span>
              <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs" placeholder="سجاد فاخر" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">رمز الصنف (SKU)</span>
              <input lang="en-US" dir="ltr" value={sku} onChange={(e) => setSku(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" placeholder="FP-101" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">المجموعة</span>
              <input value={collection} onChange={(e) => setCollection(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs" placeholder="التراث" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">اللون</span>
              <input value={color} onChange={(e) => setColor(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs" placeholder="بيج / ذهبي" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">التصنيف</span>
              <select
                data-testid="catalog-category-select"
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value as MaterialCategory;
                  setCategory(nextCat);
                  if (nextCat === 'موكيت سادة') {
                    setFlooringSystem('roll');
                    setPatternRepeat('0');
                  }
                }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
              >
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">نظام الأرضية</span>
              <select value={isPlainCategory ? 'roll' : flooringSystem} disabled={isPlainCategory} onChange={(e) => setFlooringSystem(e.target.value as FlooringSystem)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs disabled:opacity-60">
                {(Object.keys(FLOORING_SYSTEM_LABELS) as FlooringSystem[]).map((sys) => (
                  <option key={sys} value={sys}>{FLOORING_SYSTEM_LABELS[sys]}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">السعر (SAR/m²)</span>
              <EnglishNumberInput value={price} onValueChange={setPrice} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">اتجاه الوبرة</span>
              <select value={pileDirection} onChange={(e) => setPileDirection(e.target.value as PileDirection)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs">
                <option value="directional">مقيد الاتجاه</option>
                <option value="bidirectional">ثنائي الاتجاه</option>
                <option value="free">حر (يسمح بالتدوير)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">عرض الرول (m)</span>
              <EnglishNumberInput value={rollWidth} onValueChange={setRollWidth} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">طول الرول (m)</span>
              <EnglishNumberInput value={rollLength} onValueChange={setRollLength} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
            </label>
            {!isPlainCategory && (
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">تكرار النقشة (m)</span>
                <EnglishNumberInput value={patternRepeat} onValueChange={setPatternRepeat} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
              </label>
            )}
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">صورة الخامة (IndexedDB)</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageUpload} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs" />
            </label>
          </div>

          {isPlainCategory && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--fp-cyan)]/35 bg-[var(--fp-surface-alt)] p-3 md:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">رمز اللون (اختياري)</span>
                <input value={colorCode} onChange={(e) => setColorCode(e.target.value)} placeholder="مثال: RAL-7035" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">نوع الخيط (اختياري)</span>
                <input value={yarnType} onChange={(e) => setYarnType(e.target.value)} placeholder="نايلون / بولي بروبلين" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">نوع الوبرة (اختياري)</span>
                <input value={pileType} onChange={(e) => setPileType(e.target.value)} placeholder="Cut Pile / Loop" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs" />
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--fp-muted)]">ارتفاع الوبرة (mm)</span>
                  <EnglishNumberInput value={pileHeightMm} onValueChange={setPileHeightMm} placeholder="اختياري" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num" />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--fp-muted)]">السماكة (mm)</span>
                  <EnglishNumberInput value={totalThicknessMm} onValueChange={setTotalThicknessMm} placeholder="اختياري" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num" />
                </label>
              </div>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">سعر التركيب (SAR/m² اختياري)</span>
                <EnglishNumberInput value={installPricePerM2} onValueChange={setInstallPricePerM2} placeholder="افتراضي المشروع" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">سعر اللباد (SAR/m² اختياري)</span>
                <EnglishNumberInput value={underlayPricePerM2} onValueChange={setUnderlayPricePerM2} placeholder="افتراضي المشروع" className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num" />
              </label>
            </div>
          )}

          {flooringSystem === 'tiles' && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3 md:grid-cols-5">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">عرض البلاطة (cm)</span>
                <EnglishNumberInput value={tileWcm} onValueChange={setTileWcm} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">طول البلاطة (cm)</span>
                <EnglishNumberInput value={tileLcm} onValueChange={setTileLcm} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">قطع بالصندوق</span>
                <EnglishNumberInput integer value={piecesPerBox} onValueChange={setPiecesPerBox} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">تغطية الكرتون (m²)</span>
                <EnglishNumberInput value={boxCoverageM2} onValueChange={setBoxCoverageM2} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">النمط الافتراضي</span>
                <select value={defaultTilePattern} onChange={(e) => setDefaultTilePattern(e.target.value as TilePattern)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs">
                  {(Object.keys(TILE_PATTERN_LABELS) as TilePattern[]).map((p) => (
                    <option key={p} value={p}>{TILE_PATTERN_LABELS[p]}</option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {flooringSystem === 'mosque' && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3 md:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">عرض الصف الافتراضي</span>
                <select value={defaultRowWidthM} onChange={(e) => setDefaultRowWidthM(e.target.value)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num">
                  {MOSQUE_ROW_WIDTHS.map((w) => <option key={w} value={String(w)}>{w.toFixed(2)} m</option>)}
                </select>
              </label>
            </div>
          )}

          {flooringSystem === 'area_rug' && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3 md:grid-cols-6">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">طريقة التسعير</span>
                <select
                  value={rugPricingMode}
                  onChange={(e) => setRugPricingMode(e.target.value as RugPricingMode)}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs"
                >
                  <option value="per_m2">بالمتر المربع (SAR/m²)</option>
                  <option value="per_piece">بالقطعة الثابتة (SAR)</option>
                </select>
              </label>
              {rugPricingMode === 'per_piece' && (
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--fp-muted)]">سعر القطعة (SAR)</span>
                  <EnglishNumberInput
                    value={piecePrice}
                    onValueChange={setPiecePrice}
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num"
                  />
                </label>
              )}
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الشكل الافتراضي</span>
                <select
                  value={defaultRugShape}
                  onChange={(e) => setDefaultRugShape(e.target.value as AreaRugShape)}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs"
                >
                  {(Object.keys(RUG_SHAPE_LABELS) as AreaRugShape[]).map((sh) => (
                    <option key={sh} value={sh}>{RUG_SHAPE_LABELS[sh]}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">الطول الافتراضي (m)</span>
                <EnglishNumberInput
                  value={defaultRugLengthM}
                  onValueChange={setDefaultRugLengthM}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">العرض الافتراضي (m)</span>
                <EnglishNumberInput
                  value={defaultRugWidthM}
                  onValueChange={setDefaultRugWidthM}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">سعر التشطيب (SAR/m)</span>
                <EnglishNumberInput
                  value={defaultFinishingRatePerM}
                  onValueChange={setDefaultFinishingRatePerM}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num"
                />
              </label>
            </div>
          )}

          <input
            value={specs}
            onChange={(e) => setSpecs(e.target.value)}
            placeholder="ملاحظات فنية (السماكة، الكثافة، مقاومة البقع...)"
            className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-3 py-2 text-xs"
          />

          {error && <p role="alert" className="text-xs font-semibold text-red-400">{error}</p>}

          <button type="submit" className="flex items-center gap-2 rounded-lg bg-[#0E7490] px-4 py-2 text-xs font-bold text-white hover:brightness-110">
            <Plus className="h-4 w-4" />
            <span>{editingId ? 'حفظ التعديلات' : 'حفظ الخامة في الكتالوج'}</span>
          </button>
        </form>
      </section>

      {/* Filters & Catalog Grid */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {['الكل', ...CATEGORIES].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  catFilter === c
                    ? 'bg-[#0E7490] text-white'
                    : 'bg-[var(--fp-surface)] border border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <label className="relative flex items-center">
            <Search className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[var(--fp-muted)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="بحث بالاسم أو SKU..."
              className="w-56 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] py-1.5 pr-8 pl-3 text-xs"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)]"
            >
              <img
                src={item.imageUrl}
                alt={item.name}
                className="h-36 w-full object-cover bg-slate-800"
                referrerPolicy="no-referrer"
              />
              <div className="flex flex-1 flex-col p-3.5 space-y-2">
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--fp-muted)]">
                    <span>{item.category} · {item.collection}</span>
                    {item.sku && <span className="font-num">{item.sku}</span>}
                  </div>
                  <h3 className="mt-0.5 text-sm font-bold">{item.name}</h3>
                  <p className="mt-0.5 text-[11px] text-[var(--fp-muted)]">{item.specs || item.color}</p>
                  {item.colorRecipe && item.colorRecipe.length > 0 && (
                    <div
                      data-testid={`catalog-color-recipe-${item.id}`}
                      className="mt-1.5 space-y-1"
                      title={item.colorRecipe.map((s) => `${s.targetHex} (${s.sharePct.toFixed(1)}%)`).join(' · ')}
                    >
                      <div className="flex items-center gap-1">
                        <div className="flex h-2.5 flex-1 overflow-hidden rounded border border-[var(--fp-border)]">
                          {item.colorRecipe.map((sw) => (
                            <span
                              key={sw.id}
                              style={{
                                width: `${Math.max(4, sw.sharePct)}%`,
                                backgroundColor: sw.targetHex,
                              }}
                            />
                          ))}
                        </div>
                        <span className="shrink-0 text-[9.5px] font-bold font-num text-[var(--fp-cyan)]">
                          {item.colorRecipe.length}C
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1" dir="ltr">
                        {item.colorRecipe.slice(0, 4).map((sw) => (
                          <span
                            key={sw.id}
                            className="inline-flex items-center gap-1 rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-1 py-0.5 text-[9px] font-num text-[var(--fp-muted)]"
                          >
                            <span
                              className="h-2 w-2 rounded-sm border border-white/20"
                              style={{ backgroundColor: sw.targetHex }}
                            />
                            {sw.targetHex} {sw.sharePct.toFixed(0)}%
                          </span>
                        ))}
                        {item.colorRecipe.length > 4 && (
                          <span className="text-[9px] font-num text-[var(--fp-muted)]">
                            +{item.colorRecipe.length - 4}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-[var(--fp-border)] pt-2 text-xs">
                  <span className="font-num font-bold text-[var(--fp-gold)]">
                    {item.flooringSystem === 'area_rug' && item.pricingMode === 'per_piece' && item.piecePrice !== undefined
                      ? `${formatCurrency(item.piecePrice)} / قطعة`
                      : formatCurrency(item.pricePerM2)}
                  </span>
                  <span className="font-num text-[11px] text-[var(--fp-muted)]">
                    {item.flooringSystem === 'area_rug' && item.defaultRugWidthM && item.defaultRugLengthM
                      ? `${formatNum(item.defaultRugWidthM, 2)}m × ${formatNum(item.defaultRugLengthM, 2)}m`
                      : `${formatNum(item.rollWidthM, 1)}m × ${formatNum(item.rollLengthM, 0)}m`}
                  </span>
                </div>

                <div className="mt-auto grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => applyToStudio(item)}
                    className="flex items-center justify-center gap-1 rounded-lg bg-[#F5C451] py-1.5 text-[11px] font-bold text-[#080F1D] hover:brightness-105"
                  >
                    <Sparkles className="h-3 w-3" /> للاستوديو
                  </button>
                  <button
                    type="button"
                    onClick={() => applyToCalculator(item)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border)] py-1.5 text-[11px] font-semibold hover:bg-slate-500/10"
                  >
                    <Ruler className="h-3 w-3 text-[var(--fp-cyan)]" /> للحاسبة
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div>
                    {item.category !== 'موكيت سادة' && (
                      <button
                        type="button"
                        data-testid={`convert-plain-${item.id}`}
                        onClick={() => convertToPlainCarpet(item)}
                        className="text-[10.5px] font-semibold text-[var(--fp-cyan)] hover:underline"
                      >
                        تحويل لموكيت سادة
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      className="flex items-center gap-1 text-[11px] text-[var(--fp-muted)] hover:text-[var(--fp-text)]"
                    >
                      <Pencil className="h-3 w-3" /> تعديل
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await persistCatalog(catalog.filter((x) => x.id !== item.id));
                        pushToast('info', `تم حذف "${item.name}".`);
                      }}
                      className="flex items-center gap-1 text-[11px] text-red-400 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" /> حذف
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
