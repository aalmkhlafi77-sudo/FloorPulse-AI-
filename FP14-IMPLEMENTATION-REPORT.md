# FloorPulse AI — FP14 Implementation & Verification Report
**تطوير الواقعية البصرية ودقة الخامات ومعرض الرولات الاحترافي**

---

## 1. Executive Summary
تم استكمال وتطوير المرحلة **FP14** لمعالجة جودة العرض البصري ودقة الألوان وهندسة الرولات ثلاثية الأبعاد وتطوير معرض الرولات الافتراضي ونظام الموكيت السادة والتصدير التجاري عالي الدقة في تطبيق **FloorPulse AI** (React + TypeScript + Vite + Three.js r187). تم التحقق من جميع المسارات برمجياً وبصرياً داخل متصفح حقيقي عبر `playwright-cli` مع صفر أخطاء وصفر تحذيرات في وحدة التحكم (`Errors: 0, Warnings: 0`)، واجتياز **80 / 80** اختبار وحدة.

---

## 2. Per-Item Completion Status (`FP14-01` – `FP14-13`)

| البند | الوصف | الحالة | الدليل |
|---|---|---|---|
| **FP14-01** | إزالة تحذير `PCFSoftShadowMap` (`THREE.PCFShadowMap`) والحفاظ على استقرار WebGL | ✅ مكتمل | Console: `Errors: 0, Warnings: 0` |
| **FP14-02** | مدير تحميل الأصول `MaterialAssetManager` (`img.decode()`، توازن التوازي، LRU 64، شريط تقدم، إعادة محاولة) | ✅ مكتمل | اختبار `FP14-02` + `02-after-showroom-5rolls.png` |
| **FP14-03** | معالجة بهتان الألوان + 3 أوضاع عرض (`accurate`/`realistic`/`commercial`) + ضوابط التعرض ودرجة اللون | ✅ مكتمل | `04`, `06` + `ΔE00: 0.61` |
| **FP14-04** | دقة خامات ديناميكية (`auto`/`performance`/`balanced`/`high`/`ultra` + ترقية للمقرب والتصدير) مع Anisotropy وMipmaps | ✅ مكتمل | اختبار `FP14-04` + `07-texture-detail.png` |
| **FP14-05** | رول مركب `THREE.Group` (حواف دائرية، مقطع ملفوف حلزوني، قلب كرتوني داخلي، ظل تلامس، خفوت إضاءة أسطواني ناعم) | ✅ مكتمل | `05-closeup-roll-geometry.png` |
| **FP14-06** | 4 قوالب معمارية (`dark_showroom`, `light_gallery`, `premium_gallery`, `studio_neutral`) | ✅ مكتمل | `04`, `12-template-*.png` |
| **FP14-07** | أرفف ديكور جانبية مرنة (0–5) ومنصة سفلية ملتصقة بالصف مع تباعد افتراضي `2 cm` (`2`/`4`/`8`/`24 cm`) | ✅ مكتمل | `02`, `04` |
| **FP14-08** | 10+ زوايا كاميرا جاهزة + FOV + حفظ زاوية مخصصة + تسميات ثلاثية الأبعاد مانعة للتداخل مع دليل كامل أسفل المشهد | ✅ مكتمل | `02`, `04` |
| **FP14-09** | أوضاع أرضية المعرض (`showroom`/`full`/`front_area`/`runner`/`unrolled`) + تدوير مستقل + تطابق وحدة التكرار | ✅ مكتمل | `08-floor-carpet-modes.png` |
| **FP14-10** | ترقية الموكيت السادة (مقاس عينة cm، `detailScale`، `colorUniformity`، تحذير التضخم 15×، مقارنة 100%) | ✅ مكتمل | `09`, `10`, `10b-plain-panel-controls.png` |
| **FP14-11** | نظام التصدير التجاري (`HD`/`Full HD`/`2K`/`4K`/مخصص، نسب `16:9`/`4:3`/`1:1`/`4:5`/`9:16`، `PNG`/`JPEG`/`WebP`) | ✅ مكتمل | `11-export-verification.png` + أبعاد ملفات فعلية |
| **FP14-12** | إعدادات جودة تكيفية وسلاسة عرض 1 / 3 / 5 / 10 / 16 رول | ✅ مكتمل | اختبار إجهاد `1 → 16 → 5` |
| **FP14-13** | مقارنة ثلاثية (الأصل + المعالج Flat + الرول 3D) مع مقياس لوني CIEDE2000 `ΔE00` + اختبارات + تقرير QA | ✅ مكتمل | `06-compare-3pane-probe.png` + `80/80` اختبار |

---

## 3. Root Causes Discovered & Resolved
1. **تحذير Three.js r187 `PCFSoftShadowMap`**: تم استبداله بـ `THREE.PCFShadowMap` مما أزال التحذير نهائياً.
2. **بهتان ألوان الرولات ثلاثية الأبعاد**: في Three.js r155+ أدى جمع شدة `HemisphereLight` + `DirectionalLight` (key/fill) + عدة `SpotLight` (بمعامل decay منخفض `1.35`) + انعكاس `envMap` إلى تضخم الإضاءة فوق القيمة الفعلية (~3.5×). تمت إعادة المعايرة في الوضع الواقعي (`decay: 2.0`، `exposure * 0.72`، `envMapIntensity * 0.14` على الرولات و`0.18` على أرضية الموكيت، `roughness: 0.97`، وتخفيف `sheen`) مع الإبقاء على وضع «مطابقة لونية» بـ `MeshBasicMaterial` (`toneMapped: false`).
3. **خطوط سوداء حادة على حواف الأسطوانة**: تم استبدال التدرج الخطي الحاد في `createCylinderCreviceOverlayTexture` بخفوت جيب تمام ناعم (`Math.pow(1 - facing, 2.2)`) يحاكي عمق الاسطوانة دون خطوط فاصلة حادة.
4. **قص السقف ووحدات الإضاءة في اللقطة الرئيسية**: تم خفض السقف الصناعي وقضيب الإضاءة (`maxHeightM + 1.18`) وتوسيع تأطير الكاميرا الافتراضي ليظهر السقف وأضواء التتبع والمنصة والأرضية الرخامية معاً.
5. **تغطية شريط الدليل المختصر لأرضية المعرض واقتطاع الأسماء العربية**: تم نقل شريط `gallery-compact-legend` خارج حاوية المشهد ثلاثي الأبعاد ليجلس أسفل الإطار مباشرة، وإزالة اقتطاع `.slice(0, 14)` لعرض الأسماء العربية كاملة، وضبط إزاحة الشارات الرقمية على حافة المنصة.
6. **تأخير ظهور رولات الموجة الخمسة عند أول فتح**: رفع مهلة `fallbackStageTimerId` من `250ms` إلى `1600ms` وانتظار فك الترميز منع وميض المنصة الفارغة عند التحميل الأولي.

---

## 4. Key Changed Files
- **ملفات جديدة**:
  - `src/engines/gallery/colorFidelity.ts` (حساب CIEDE2000 `deltaE2000`، حرارة اللون Kelvin، قيود الإضاءة، `buildColorProbeResult`)
  - `src/engines/gallery/materialAssetManager.ts` (إدارة تحميل الصور المتوازي المحدود وذاكرة LRU وإعادة المحاولة)
- **ملفات محدّثة**:
  - `src/components/gallery/RollGalleryCanvas3D.tsx`
  - `src/pages/RollGalleryPage.tsx`
  - `src/engines/gallery/rollGalleryMath.ts`
  - `src/engines/visualization/plainCarpetRenderer.ts`
  - `src/components/studio/PlainCarpetPanel.tsx`
  - `src/components/studio/StudioControls.tsx`
  - `src/services/backup/backupService.ts`
  - `src/types/index.ts`
  - `tests/floorpulse.test.ts`

---

## 5. Engineering & Visual Verification Summary
- **التحقق من البناء والتصريف**:
  - `compile_applet` → Build succeeded
  - `lint_applet` (`tsc --noEmit`) → 0 errors
- **اختبارات الوحدة (`npx --no-install tsx --test tests/floorpulse.test.ts`)**:
  - الإجمالي: **80** اختباراً (74 سابقاً + 6 جديدة لـ FP14)
  - النتيجة: **80 ناجح / 0 فاشل** (`duration_ms ≈ 1978ms`)
- **معايرة الألوان الفعلية (مقارنة ثلاثية + مقياس لوني)**:
  - العينة المختبرة: `أوراق زيتوني وفحمي 01`
  - قراءة المقياس: `#9D9088` (الأصل) → `#9E9188` (المعالج) | **`ΔE00: 0.61`** (فارق غير محسوس بصرياً للعين المجردة)
- **أبعاد ملفات التصدير التجاري الفعلية (اختبار برمجي داخل المتصفح)**:
  - `FloorPulse-Gallery-1920x1080.png` → **1920 × 1080** (`ok: true`)
  - `FloorPulse-Gallery-1920x1920.jpeg` → **1920 × 1920** (`ok: true`)
  - `FloorPulse-Gallery-1536x1920.png` → **1536 × 1920** (`ok: true`)
  - `FloorPulse-Gallery-3840x2160.webp` → **3840 × 2160** (`ok: true`)
- **الموكيت السادة (Studio)**:
  - الوضع الطبيعي المتجانس (`09-plain-carpet-natural.png`): بدون تحذير تضخم، نسيج متوازن طبيعي.
  - وضع التمدد المباشر (`10-plain-natural-vs-direct.png`, `10b-plain-panel-controls.png`): ظهور تحذير التضخم (`15×`) وبطاقة المقارنة 100% ومعلومات العينة (`#2C442F`, `RGB(44, 68, 47)`, `40 × 40 cm`).
- **اختبارات الإجهاد والثبات**:
  - تبديل 20× بين الاستوديو ومعرض الرولات (`40` نقرة): `hasCanvas: true, hasWebglErr: false`
  - تبديل 20× بين المقارنة الثلاثية والمنظور المائل: `hasCanvas: true`
  - تغيير عدد الرولات `1 → 16 → 5`: استجابة دقيقة (`1 / 16`, `16 / 16`, `5 / 16`)
  - ثبات **IndexedDB** بعد إعادة تحميل كاملة: استُعيد اسم المجموعة (`تشكيلة اختبار الثبات FP14`) والقالب (`light_gallery`) والتباعد (`8 cm`) ثم أُعيدت الإعدادات الافتراضية النظيفة.
- **سجل وحدة التحكم (`playwright-cli console`)**:
  - **Errors: 0, Warnings: 0** (رسالة Info وحيدة خاصة بـ React DevTools).

---

## 6. Saved Visual QA Screenshots (`/docs/FP14-Visual-QA/`)
- خطوط الأساس قبل التعديل: `01-before-showroom.png`, `01b-before-compare.png`, `01c-before-plain-natural.png`, `01d-before-plain-direct.png`
- بعد FP14: `02-after-showroom-5rolls.png`, `04-10rolls-ref-composition.png`, `05-closeup-roll-geometry.png`, `06-compare-3pane-probe.png`, `07-texture-detail.png`, `08-floor-carpet-modes.png`, `09-plain-carpet-natural.png`, `10-plain-natural-vs-direct.png`, `10b-plain-panel-controls.png`, `11-export-verification.png`, `12-template-light.png`, `12-template-premium.png`, `12-template-studio.png`.

---

## 7. Performance Notes & Known Limits
- **بيئة العرض البرمجي (SwiftShader Headless Chromium)**: يتم تلقائياً تعطيل الظلال المادية الثقيلة `castShadow`/`receiveShadow` وتحديد نسبة البكسل بـ `1` وتقليل مقاطع الأسطوانة إلى `56` عند اكتشاف Software GL لضمان عدم تعليق السياق في المتصفحات الافتراضية، بينما تعمل الظلال عالية الدقة و`MeshPhysicalMaterial` و`sheen` ودقة 4K بكامل قدرتها على الأجهزة المزودة بـ GPU حقيقي.
- **قيود التصدير القصوى**: تحد بعض كروت الشاشة أو المتصفحات الحد الأقصى لحجم `canvas`/`renderbuffer` (مثل `4096px` أو `8192px`)؛ يقوم محدد الأبعاد بحصر القيم تلقائياً ضمن الحد الآمن للـ GPU لتجنب فشل التصدير.
- **ملاحظة شكلية طفيفة**: في نافذة التصدير التجاري (`11-export-verification.png`)، يمكن مستقبلاً محاذاة مربعي الاختيار (`صورة نظيفة تماماً` و`تضمين كود SKU والمقاسات`) إلى اليمين بمحاذاة النصوص العربية بالكامل لتناسق شكلي إضافي.
- لم يتم تنفيذ أي نشر أو دفع (`git push`) للفرع الرئيسي التزاماً بنطاق المراجعة.
