import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import { Plus, Search, Trash2, Pencil, Sparkles, Ruler, X } from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { CatalogItem, FlooringSystem, MaterialCategory, PileDirection, TilePattern } from '../types';
import { parseStrictNumber, isFiniteNonNegative, isFinitePositive } from '../engines/cutting/cuttingEngine';
import { FLOORING_SYSTEM_LABELS, MOSQUE_ROW_WIDTHS, TILE_PATTERN_LABELS } from '../engines/flooring/flooringSystemsEngine';
import { validateAndReadImageFile } from '../services/images/imageValidation';
import { isAllowedImageSource } from '../services/images/imagePolicy';
import { formatCurrency, formatNum, uid } from '../utils/format';
import { EnglishNumberInput } from '../components/common/EnglishInputs';

interface CatalogPageProps {
  store: FloorPulseStore;
}

const CATEGORIES: MaterialCategory[] = ['سجاد', 'موكيت', 'باركيه', 'فينيل', 'عشب صناعي'];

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
  const [specs, setSpecs] = useState('');
  const [imageUrl, setImageUrl] = useState('');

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
    setSpecs('');
    setImageUrl('');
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

    const payload: CatalogItem = {
      id: editingId ?? uid('mat'),
      sku: sku.trim(),
      name: name.trim(),
      collection: collection.trim() || 'مجموعة خاصة',
      color: color.trim() || '-',
      category,
      flooringSystem,
      pricePerM2: p,
      rollWidthM: rw,
      rollLengthM: rl,
      patternRepeatM: pr,
      pileDirection,
      ...(flooringSystem === 'tiles'
        ? { tileWidthCm: tw ?? 50, tileLengthCm: tl ?? 50, piecesPerBox: ppb, boxCoverageM2: bCov ?? 5, defaultTilePattern }
        : {}),
      ...(flooringSystem === 'mosque' ? { defaultRowWidthM: rW } : {}),
      ...(flooringSystem === 'area_rug' ? { defaultFinishingRatePerM: fRate } : {}),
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
    setSpecs(item.specs);
    setImageUrl(item.imageUrl);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const applyToStudio = (item: CatalogItem) => {
    const sys = item.flooringSystem ?? 'roll';
    const nextMode =
      sys === 'tiles'
        ? 'tiles_grid'
        : sys === 'mosque'
          ? 'mosque_rows'
          : sys === 'area_rug'
            ? 'center_rug'
            : 'wall_to_wall';

    updateStudio(
      (prev) => {
        const targetKey =
          (prev.compareMode === 'two_models' || prev.compareMode === 'side_by_side') && prev.activeSide === 'B'
            ? 'layerB'
            : 'layerA';
        return {
          ...prev,
          [targetKey]: {
            ...prev[targetKey],
            catalogItemId: item.id,
            textureUrl: item.textureUrl || item.imageUrl,
            name: item.name,
            tileSizeM: item.patternRepeatM > 0 ? item.patternRepeatM : 1.2,
            layingMode: prev[targetKey].layingMode === 'blank' ? nextMode : prev[targetKey].layingMode,
            ...(item.defaultTilePattern ? { tilePattern: item.defaultTilePattern } : {}),
            ...(item.defaultRowWidthM ? { mosqueRowWidthM: item.defaultRowWidthM } : {}),
          },
        };
      },
      true,
    );
    pushToast('success', `تم تطبيق "${item.name}" في الاستوديو.`);
    setActivePage('studio');
  };

  const applyToCalculator = async (item: CatalogItem) => {
    await updateActiveProject((p) => ({
      ...p,
      config: {
        ...p.config,
        flooringSystem: item.flooringSystem ?? p.config.flooringSystem ?? 'roll',
        rollWidthM: item.rollWidthM,
        rollLengthM: item.rollLengthM,
        patternRepeatM: item.patternRepeatM,
        materialPricePerM2: item.pricePerM2,
        allowAutoRotate: item.pileDirection === 'free',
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
              <select value={category} onChange={(e) => setCategory(e.target.value as MaterialCategory)} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs">
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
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
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">تكرار النقشة (m)</span>
              <EnglishNumberInput value={patternRepeat} onValueChange={setPatternRepeat} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs font-num" />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold text-[var(--fp-muted)]">صورة الخامة (IndexedDB)</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageUpload} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs" />
            </label>
          </div>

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
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-3 md:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--fp-muted)]">سعر التشطيب (SAR/m)</span>
                <EnglishNumberInput value={defaultFinishingRatePerM} onValueChange={setDefaultFinishingRatePerM} className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5 text-xs font-num" />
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
                </div>

                <div className="flex items-center justify-between border-t border-[var(--fp-border)] pt-2 text-xs">
                  <span className="font-num font-bold text-[var(--fp-gold)]">{formatCurrency(item.pricePerM2)}</span>
                  <span className="font-num text-[11px] text-[var(--fp-muted)]">
                    {formatNum(item.rollWidthM, 1)}m × {formatNum(item.rollLengthM, 0)}m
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
                <div className="flex items-center justify-end gap-2 pt-0.5">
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
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
