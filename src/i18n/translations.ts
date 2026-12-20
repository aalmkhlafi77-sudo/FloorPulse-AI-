import { EXTENDED_EN_DICT, EXTENDED_TR_DICT } from './dictExtended';

export type AppLocale = 'ar' | 'en' | 'tr';

export interface LocaleMeta {
  code: AppLocale;
  dir: 'rtl' | 'ltr';
  nativeLabel: string;
  shortLabel: string;
  htmlLang: string;
  intlTag: string;
  appTitle: string;
}

export const SUPPORTED_LOCALES: LocaleMeta[] = [
  {
    code: 'ar',
    dir: 'rtl',
    nativeLabel: 'العربية',
    shortLabel: 'AR',
    htmlLang: 'ar',
    intlTag: 'ar-SA',
    appTitle: 'FloorPulse AI — استوديو السجاد والأرضيات والحساب الهندسي',
  },
  {
    code: 'en',
    dir: 'ltr',
    nativeLabel: 'English',
    shortLabel: 'EN',
    htmlLang: 'en',
    intlTag: 'en-US',
    appTitle: 'FloorPulse AI — Carpet, Flooring Studio & Cut Planner',
  },
  {
    code: 'tr',
    dir: 'ltr',
    nativeLabel: 'Türkçe',
    shortLabel: 'TR',
    htmlLang: 'tr',
    intlTag: 'tr-TR',
    appTitle: 'FloorPulse AI — Halı, Zemin Stüdyosu ve Kesim Hesaplayıcı',
  },
];

export function normalizeLocale(value: unknown): AppLocale {
  if (value === 'en' || value === 'tr' || value === 'ar') return value;
  return 'ar';
}

export function getLocaleMeta(locale: AppLocale): LocaleMeta {
  return SUPPORTED_LOCALES.find((l) => l.code === locale) ?? SUPPORTED_LOCALES[0];
}

export function getLocaleDir(locale: AppLocale): 'rtl' | 'ltr' {
  return getLocaleMeta(locale).dir;
}

export type TranslationDict = Record<string, string>;

export const EN_DICT: TranslationDict = {
  ...EXTENDED_EN_DICT,
  // Navigation & AppShell
  'FloorPulse AI': 'FloorPulse AI',
  'لوحة التحكم': 'Dashboard',
  'استوديو المعاينة': 'Preview Studio',
  'معرض الرولات': 'Roll Gallery',
  'حاسبة القص': 'Cut Calculator',
  'الكتالوج والخامات': 'Catalog & Materials',
  'المشاريع والعروض': 'Projects & Quotes',
  'تتبع القطع QR': 'QR Piece Tracking',
  'التركيب والضمان': 'Installation & Warranty',
  'الإعدادات والنسخ': 'Settings & Backup',
  'بدء جديد': 'New Start',
  'نهاري': 'Light',
  'داكن': 'Dark',
  'التبديل إلى الوضع النهاري': 'Switch to light mode',
  'التبديل إلى الوضع الداكن': 'Switch to dark mode',
  'توسيع القائمة الجانبية': 'Expand sidebar',
  'طي القائمة الجانبية': 'Collapse sidebar',
  'توسيع القائمة': 'Expand menu',
  'طي القائمة': 'Collapse menu',
  'فتح قائمة الأقسام': 'Open navigation menu',
  'إغلاق القائمة': 'Close menu',
  'التنقل الرئيسي': 'Main navigation',
  'تعذر الحفظ المحلي': 'Local save failed',
  'تطبيق محلي مستقل': 'Standalone local app',
  'عبدالله المخلافي': 'Abdullah Al-Mekhlafi',
  'تصميم وتطوير عبدالله المخلافي': 'Designed & built by Abdullah Al-Mekhlafi',
  'FloorPulse AI — تصميم وتطوير عبدالله المخلافي · يعمل محلياً داخل المتصفح عبر IndexedDB':
    'FloorPulse AI — Designed & built by Abdullah Al-Mekhlafi · Runs locally via IndexedDB',
  'جاري تحميل FloorPulse AI...': 'Loading FloorPulse AI...',
  'بدء جديد / مشروع جديد': 'New Start / New Project',
  'إغلاق النافذة': 'Close dialog',
  'اسم المشروع الجديد': 'New project name',
  'مثال: جامع حي الياسمين / فيلا الشاطئ': 'e.g. Jasmine Mosque / Beach Villa',
  'اسم العميل (اختياري)': 'Client name (optional)',
  'الاسم الكامل': 'Full name',
  'نظام الأرضية': 'Flooring system',
  'إنشاء المشروع وفتح الحاسبة': 'Create Project & Open Calculator',
  'تصفير الاستوديو': 'Reset Studio',
  'كل المشاريع': 'All Projects',
  'اختر اللغة': 'Language',

  // Flooring systems
  'موكيت رول': 'Broadloom Roll',
  'موكيت سادة': 'Plain Carpet',
  'كاربت تايلز / بلاط': 'Carpet Tiles',
  'صفوف مساجد': 'Mosque Rows',
  'سجاد قطع وسطي': 'Area Rug',
  'بدون خامة': 'No Material',

  // Studio toolbar & canvas
  'تحريك': 'Pan',
  'حدود الأرضية': 'Floor Bounds',
  'المنظور': 'Perspective',
  'الأثاث': 'Furniture',
  'المقارنة': 'Compare',
  'تحريك السجادة': 'Move Rug',
  'تعديل السجاد': 'Edit Rugs',
  'إظهار لوحة التخصيص': 'Show Controls',
  'إخفاء لوحة التخصيص': 'Hide Controls',
  'إخفاء لوحة الأدوات': 'Hide controls panel',
  'إظهار لوحة الأدوات': 'Show controls panel',
  'تراجع (Ctrl+Z)': 'Undo (Ctrl+Z)',
  'إعادة (Ctrl+Y)': 'Redo (Ctrl+Y)',
  'ملء الشاشة': 'Fullscreen',
  'إنهاء ملء الشاشة': 'Exit fullscreen',
  'تصدير صورة المعاينة PNG': 'Export preview PNG',
  'تصدير صورة المعاينة JPG': 'Export preview JPG',
  'معاينة منفردة': 'Single View',
  'مقارنة قبل / بعد': 'Before / After',
  'مقارنة خامتين A/B': 'Compare A / B',
  'عرض جانبي A / B': 'Side-by-Side A / B',
  'عرض المقارنة': 'Comparison View',
  'قبل / بعد (فاصل)': 'Before / After (Split)',
  'مقارنة موديلين (A / B)': 'Compare Models (A / B)',
  'عرض جنباً إلى جنب': 'Side by Side',
  'عرض المعاينة': 'Preview Width',
  'السجادة': 'Rug',
  'إخفاء لوحة التحكم': 'Hide Controls Panel',
  'إظهار لوحة التحكم': 'Show Controls Panel',
  'خروج (Esc)': 'Exit (Esc)',
  'خروج من ملء الشاشة': 'Exit fullscreen',
  'وضع المقارنة': 'Compare mode',
  'نسبة عرض شاشة المعاينة': 'Preview panel width ratio',
  'تصغير المشهد': 'Zoom out',
  'تكبير المشهد': 'Zoom in',
  'إعادة تعيين التكبير والموضع': 'Reset zoom and pan',
  'إعادة تعيين التكبير': 'Reset zoom',
  'تصدير PNG نظيف': 'Export clean PNG',
  'تصدير JPEG نظيف': 'Export clean JPEG',
  'تراجع': 'Undo',
  'إعادة': 'Redo',
  'مكتبة الخامات السريعة': 'Quick Material Library',
  'بحث عن خامة أو SKU...': 'Search material or SKU...',
  'أدوات تخصيص الاستوديو': 'Studio customization controls',
  'الجانب A': 'Side A',
  'الجانب B': 'Side B',
  'الجانب': 'Side',
  'إعادة ضبط العرض': 'Reset zoom',
  'تكبير': 'Zoom in',
  'تصغير': 'Zoom out',
  'إرسال إلى الحاسبة': 'Send to Calculator',
  'إرسال إلى معرض الرولات': 'Send to Roll Gallery',
  'إرسال للكتالوج': 'Save to Catalog',
  'الانتقال إلى معرض الرولات': 'Open Roll Gallery',
  'المشهد / الغرفة': 'Scene / Room',
  'المشاهد والغرف': 'Scenes & Rooms',
  'الخامات والكتالوج': 'Materials & Catalog',
  'حدود الأرضية والحجب': 'Floor Bounds & Mask',
  'الأثاث والطبقات': 'Furniture & Layers',
  'المنظور والمقياس': 'Perspective & Scale',
  'الإضاءة والظلال': 'Lighting & Shadows',
  'التدوير والموضع': 'Rotation & Position',
  'جدار إلى جدار': 'Wall to Wall',
  'دمج الظلال': 'Shadow Multiply',
  'إضاءة ناعمة': 'Soft Light',
  'تغطية مباشرة': 'Direct Cover',
  'العودة للواقعي': 'Back to Realistic',
  'مخصصة': 'Custom',
  'الأبعاد وشكل الغرفة': 'Room Size & Shape',
  'نظام الفرش': 'Flooring System',
  'الملمس والتكرار والاتجاه': 'Texture, Repeat & Direction',
  'الإضاءة والمزج الواقعي': 'Lighting & Blending',
  'لوحة ألوان السجادة': 'Carpet Color Palette',
  'التقاط الألوان': 'Extract Colors',
  'إعادة التقاط': 'Re-extract',
  'استعادة الألوان الأصلية': 'Reset All Colors',
  'نسخ وصفة الألوان': 'Copy Color Recipe',
  'حفظ نسخة في الكتالوج': 'Save Variant to Catalog',
  'عدد الألوان الأقصى': 'Max Colors',
  'حفظ الظلال': 'Shadow Preserve',
  'شدة الاستبدال': 'Blend Strength',
  'رفع صورة غرفة': 'Upload Room Photo',
  'رفع خامة / تصميم': 'Upload Texture / Design',
  'رفع قناع Mask': 'Upload Mask',
  'إزالة القناع': 'Clear Mask',
  'مستطيل': 'Rectangle',
  'حرف L': 'L-Shape',
  'الطول (م)': 'Length (m)',
  'العرض (م)': 'Width (m)',
  'طول القطع (م)': 'Cutout L (m)',
  'عرض القطع (م)': 'Cutout W (m)',
  'تكرار العرض (سم)': 'Repeat W (cm)',
  'تكرار الطول (سم)': 'Repeat L (cm)',
  'زاوية الدوران': 'Rotation',
  'شدة الظلال': 'Shadow Intensity',
  'شفافية الانعكاس': 'Reflection',
  'السطوع': 'Brightness',
  'التباين': 'Contrast',
  'التشبع': 'Saturation',
  'حرارة اللون': 'Color Temp',
  'إضافة قطعة أثاث': 'Add Furniture',
  'حذف': 'Delete',
  'نسخ': 'Duplicate',
  'حفظ': 'Save',
  'إلغاء': 'Cancel',
  'تطبيق': 'Apply',
  'تأكيد': 'Confirm',
  'تعديل': 'Edit',
  'بحث...': 'Search...',

  // Roll Gallery
  'إعدادات المعرض والمنصة': 'Gallery & Plinth Settings',
  'استعادة الافتراضي': 'Reset Defaults',
  'عنوان لوحة المعرض': 'Collection Title',
  'قالب العرض المعماري (4 قوالب)': 'Showroom Template (4)',
  'معرض فاخر داكن': 'Luxury Dark Showroom',
  'معرض عصري فاتح': 'Modern Bright Gallery',
  'صالة عرض فاخرة': 'Premium Wood Lounge',
  'استوديو الكتالوج': 'Catalog Studio',
  'سقف سبوتات ومنصة سوداء وأرضية رخام بيج مطابقة للمرجع': 'Spotlit ceiling, dark plinth & beige marble floor',
  'جدران محايدة فاتحة وأرضية حجرية وإضاءة نهارية متوازنة': 'Neutral bright walls, stone floor & balanced daylight',
  'ألواح خشبية فاخرة وإضاءة معمارية مخفية وحواف برونزية': 'Luxury timber slats, cove LED & bronze trim',
  'خلفية محايدة نظيفة للكتالوج والعروض التجارية': 'Clean neutral cyclorama for catalogs',
  'عدد الرولات (1-16)': 'Roll Count (1–16)',
  'التباعد (cm)': 'Spacing (cm)',
  'أرضية المعرض': 'Showroom Floor',
  'رخام المعرض': 'Marble Floor',
  'فرش كامل': 'Full Carpet',
  'مساحة أمامية': 'Front Area Rug',
  'ممر وسطى': 'Center Runner',
  'ممر وسطي': 'Center Runner',
  'مفروش من الرول': 'Unrolled Strip',
  'إرجاع للرخام': 'Back to Marble',
  'تغطية كاملة': 'Cover Floor',
  'وضع التسميات': 'Label Mode',
  'الأسماء': 'Names',
  'أرقام + دليل': 'Numbers + Key',
  'العنوان فقط': 'Title Only',
  'صورة نظيفة': 'Clean Image',
  'دقة وجودة العرض': 'Render Quality',
  'تلقائي': 'Auto',
  'أداء سريع': 'Fast',
  'متوازن': 'Balanced',
  'جودة عالية': 'High',
  'فائقة / تصدير': 'Ultra / Export',
  'عدسة FOV': 'Camera FOV',
  'الرولات الجانبية الديكورية': 'Side Decor Rolls',
  'الإضاءة ودقة الألوان': 'Lighting & Color Accuracy',
  'استعادة': 'Reset',
  'افتراضي': 'Reset',
  'مطابقة لونية': 'Color Accurate',
  'معرض واقعي': 'Realistic',
  'تصوير تجاري': 'Commercial',
  'مقارنة ثلاثية': 'Triple Compare',
  'عرض 10 رولات مرجعي': 'Load 10 Showcase Rolls',
  'تخصيص الإضاءة': 'Lighting Controls',
  'تصدير احترافي': 'Pro Export',
  'معرض مائل': 'Hero Angle',
  'أمامي': 'Front',
  'يمين': 'Right',
  'يسار': 'Left',
  'زاوية 3/4': '3/4 Angle',
  'رول مقرب': 'Close-up Roll',
  'مجموعة مقربة': 'Tight Group',
  'تفصيل النسيج': 'Weave Detail',
  'المعرض كامل': 'Full Room',
  'الأرضية': 'Floor View',
  'أعلى 90°': 'Top 90°',
  'حفظ الزاوية': 'Save Angle',
  'زاوية محفوظة': 'Saved Angle',
  'توسيط': 'Center',
  'حفظ اللون الأصلي للخامة': 'Preserve original dye color',
  'المحيطية': 'Ambient',
  'السبوت': 'Spotlights',
  'التعريض (Exposure)': 'Exposure',
  'المحيطية (Ambient)': 'Ambient',
  'المباشرة (Direct)': 'Direct Light',
  'البيئة (Env)': 'Environment',
  'التباين (Contrast)': 'Contrast',
  'حرارة الضوء (Kelvin)': 'Color Temp (K)',
  'حرارة الضوء': 'Temp (K)',
  'ترتيب الرولات على المنصة': 'Roll Rack Lineup',
  'تحديد الكل': 'Select All',
  'إلغاء تحديد الكل': 'Deselect All',
  'رفع تصاميم متعددة': 'Upload Multiple',
  'إضافة من الكتالوج': 'Add from Catalog',
  'إضافة رول': 'Add Roll',
  'محدد:': 'Selected:',
  'الارتفاع (m)': 'Height (m)',
  'القطر (cm)': 'Diameter (cm)',
  'التكرارات رأسياً': 'Vertical Repeats',
  'تطبيق على المحدد': 'Apply to Selected',
  'خصائص الرول المحدد': 'Selected Roll Properties',
  'معاينة 3×3 / قص': '3×3 Preview / Crop',
  'استبدال الصورة': 'Replace Image',
  'استبدال من الكتالوج': 'Replace from Catalog',
  'ترك أي خانة فارغة لعدم تغييرها': 'Leave any field empty to keep it unchanged',
  'تخصيص المحدد': 'Bulk Edit',
  'اترك أي خانة فارغة لعدم تغييرها': 'Leave any field blank to keep unchanged',
  'نسخ الأبعاد والتكرار للمحدد': 'Copy dims & repeat to selected',

  // Common sections in other pages
  'المشاريع': 'Projects',
  'الخامات': 'Materials',
  'إجمالي المساحة': 'Total Area',
  'الهدر': 'Waste',
  'التكلفة التقديرية': 'Estimated Cost',
  'مشروع جديد': 'New Project',
  'حفظ المشروع': 'Save Project',
  'إضافة غرفة': 'Add Room',
  'إضافة خامة': 'Add Material',
  'تصدير نسخة احتياطية': 'Export Backup',
  'استيراد نسخة احتياطية': 'Import Backup',
  'إضافة موعد': 'Add Schedule',
  'عرض السعر': 'Quote',
  'طباعة': 'Print',
};

export const TR_DICT: TranslationDict = {
  ...EXTENDED_TR_DICT,
  // Navigation & AppShell
  'FloorPulse AI': 'FloorPulse AI',
  'لوحة التحكم': 'Kontrol Paneli',
  'استوديو المعاينة': 'Önizleme Stüdyosu',
  'معرض الرولات': 'Rulo Galerisi',
  'حاسبة القص': 'Kesim Hesaplayıcı',
  'الكتالوج والخامات': 'Katalog ve Malzemeler',
  'المشاريع والعروض': 'Projeler ve Teklifler',
  'تتبع القطع QR': 'QR Parça Takibi',
  'التركيب والضمان': 'Kurulum ve Garanti',
  'الإعدادات والنسخ': 'Ayarlar ve Yedekleme',
  'بدء جديد': 'Yeni Başlat',
  'نهاري': 'Açık',
  'داكن': 'Koyu',
  'التبديل إلى الوضع النهاري': 'Açık temaya geç',
  'التبديل إلى الوضع الداكن': 'Koyu temaya geç',
  'توسيع القائمة الجانبية': 'Kenar çubuğunu genişlet',
  'طي القائمة الجانبية': 'Kenar çubuğunu daralt',
  'توسيع القائمة': 'Menüyü genişlet',
  'طي القائمة': 'Menüyü daralt',
  'فتح قائمة الأقسام': 'Menüyü aç',
  'إغلاق القائمة': 'Menüyü kapat',
  'التنقل الرئيسي': 'Ana gezinme',
  'تعذر الحفظ المحلي': 'Yerel kayıt başarısız',
  'تطبيق محلي مستقل': 'Bağımsız yerel uygulama',
  'عبدالله المخلافي': 'Abdullah Al-Mekhlafi',
  'تصميم وتطوير عبدالله المخلافي': 'Tasarım ve geliştirme: Abdullah Al-Mekhlafi',
  'FloorPulse AI — تصميم وتطوير عبدالله المخلافي · يعمل محلياً داخل المتصفح عبر IndexedDB':
    'FloorPulse AI — Tasarım ve geliştirme: Abdullah Al-Mekhlafi · IndexedDB ile yerel çalışır',
  'جاري تحميل FloorPulse AI...': 'FloorPulse AI yükleniyor...',
  'بدء جديد / مشروع جديد': 'Yeni Başlat / Yeni Proje',
  'إغلاق النافذة': 'Pencereyi kapat',
  'اسم المشروع الجديد': 'Yeni proje adı',
  'مثال: جامع حي الياسمين / فيلا الشاطئ': 'Örn: Yasemin Camii / Sahil Villası',
  'اسم العميل (اختياري)': 'Müşteri adı (isteğe bağlı)',
  'الاسم الكامل': 'Ad Soyad',
  'نظام الأرضية': 'Zemin sistemi',
  'إنشاء المشروع وفتح الحاسبة': 'Proje Oluştur ve Hesaplayıcıyı Aç',
  'تصفير الاستوديو': 'Stüdyoyu Sıfırla',
  'كل المشاريع': 'Tüm Projeler',
  'اختر اللغة': 'Dil',

  // Flooring systems
  'موكيت رول': 'Rulo Halıfleks',
  'موكيت سادة': 'Düz Halıfleks',
  'كاربت تايلز / بلاط': 'Karo Halı',
  'صفوف مساجد': 'Cami Safları',
  'سجاد قطع وسطي': 'Parça Halı',
  'بدون خامة': 'Malzeme Yok',

  // Studio toolbar & canvas
  'تحريك': 'Kaydır',
  'حدود الأرضية': 'Zemin Sınırları',
  'المنظور': 'Perspektif',
  'الأثاث': 'Mobilya',
  'المقارنة': 'Karşılaştır',
  'تحريك السجادة': 'Halıyı Taşı',
  'تعديل السجاد': 'Halıları Düzenle',
  'إظهار لوحة التخصيص': 'Ayarları Göster',
  'إخفاء لوحة التخصيص': 'Ayarları Gizle',
  'إخفاء لوحة الأدوات': 'Araç panelini gizle',
  'إظهار لوحة الأدوات': 'Araç panelini göster',
  'تراجع (Ctrl+Z)': 'Geri Al (Ctrl+Z)',
  'إعادة (Ctrl+Y)': 'Yinele (Ctrl+Y)',
  'ملء الشاشة': 'Tam Ekran',
  'إنهاء ملء الشاشة': 'Tam ekrandan çık',
  'تصدير صورة المعاينة PNG': 'Önizlemeyi PNG dışa aktar',
  'تصدير صورة المعاينة JPG': 'Önizlemeyi JPG dışa aktar',
  'معاينة منفردة': 'Tek Görünüm',
  'مقارنة قبل / بعد': 'Önce / Sonra',
  'مقارنة خامتين A/B': 'A / B Karşılaştırma',
  'عرض جانبي A / B': 'Yan Yana A / B',
  'عرض المقارنة': 'Karşılaştırma Modu',
  'قبل / بعد (فاصل)': 'Önce / Sonra (Kaydırmalı)',
  'مقارنة موديلين (A / B)': 'İki Model Karşılaştır (A / B)',
  'عرض جنباً إلى جنب': 'Yan Yana Görünüm',
  'عرض المعاينة': 'Önizleme Genişliği',
  'السجادة': 'Halı',
  'إخفاء لوحة التحكم': 'Kontrol Panelini Gizle',
  'إظهار لوحة التحكم': 'Kontrol Panelini Göster',
  'خروج (Esc)': 'Çıkış (Esc)',
  'خروج من ملء الشاشة': 'Tam ekrandan çık',
  'وضع المقارنة': 'Karşılaştırma modu',
  'نسبة عرض شاشة المعاينة': 'Önizleme genişlik oranı',
  'تصغير المشهد': 'Uzaklaştır',
  'تكبير المشهد': 'Yakınlaştır',
  'إعادة تعيين التكبير والموضع': 'Yakınlaştırmayı ve konumu sıfırla',
  'إعادة تعيين التكبير': 'Yakınlaştırmayı sıfırla',
  'تصدير PNG نظيف': 'Temiz PNG dışa aktar',
  'تصدير JPEG نظيف': 'Temiz JPEG dışa aktar',
  'تراجع': 'Geri al',
  'إعادة': 'Yinele',
  'مكتبة الخامات السريعة': 'Hızlı Malzeme Kütüphanesi',
  'بحث عن خامة أو SKU...': 'Malzeme veya SKU ara...',
  'أدوات تخصيص الاستوديو': 'Stüdyo özelleştirme araçları',
  'الجانب A': 'Taraf A',
  'الجانب B': 'Taraf B',
  'الجانب': 'Taraf',
  'إعادة ضبط العرض': 'Yakınlaştırmayı sıfırla',
  'تكبير': 'Yakınlaştır',
  'تصغير': 'Uzaklaştır',
  'إرسال إلى الحاسبة': 'Hesaplayıcıya Gönder',
  'إرسال إلى معرض الرولات': 'Rulo Galerisine Gönder',
  'إرسال للكتالوج': 'Kataloğa Kaydet',
  'الانتقال إلى معرض الرولات': 'Rulo Galerisini Aç',
  'المشهد / الغرفة': 'Sahne / Oda',
  'المشاهد والغرف': 'Sahneler ve Odalar',
  'الخامات والكتالوج': 'Malzemeler ve Katalog',
  'حدود الأرضية والحجب': 'Zemin Sınırları ve Maske',
  'الأثاث والطبقات': 'Mobilya ve Katmanlar',
  'المنظور والمقياس': 'Perspektif ve Ölçek',
  'الإضاءة والظلال': 'Işık ve Gölgeler',
  'التدوير والموضع': 'Döndürme ve Konum',
  'جدار إلى جدار': 'Duvardan Duvara',
  'دمج الظلال': 'Gölge Çarpımı',
  'إضاءة ناعمة': 'Yumuşak Işık',
  'تغطية مباشرة': 'Doğrudan Kaplama',
  'العودة للواقعي': 'Gerçekçiye Dön',
  'مخصصة': 'Özel',
  'الأبعاد وشكل الغرفة': 'Oda Boyutu ve Şekli',
  'نظام الفرش': 'Zemin Sistemi',
  'الملمس والتكرار والاتجاه': 'Doku, Tekrar ve Yön',
  'الإضاءة والمزج الواقعي': 'Işık ve Gerçekçi Karışım',
  'لوحة ألوان السجادة': 'Halı Renk Paleti',
  'التقاط الألوان': 'Renkleri Yakala',
  'إعادة التقاط': 'Yeniden Yakala',
  'استعادة الألوان الأصلية': 'Orijinal Renkleri Geri Yükle',
  'نسخ وصفة الألوان': 'Renk Reçetesini Kopyala',
  'حفظ نسخة في الكتالوج': 'Kataloğa Varyant Kaydet',
  'عدد الألوان الأقصى': 'Maks. Renk',
  'حفظ الظلال': 'Gölge Koruması',
  'شدة الاستبدال': 'Karışım Gücü',
  'رفع صورة غرفة': 'Oda Fotoğrafı Yükle',
  'رفع خامة / تصميم': 'Doku / Tasarım Yükle',
  'رفع قناع Mask': 'Maske Yükle',
  'إزالة القناع': 'Maskeyi Kaldır',
  'مستطيل': 'Dikdörtgen',
  'حرف L': 'L Şekli',
  'الطول (م)': 'Uzunluk (m)',
  'العرض (م)': 'Genişlik (m)',
  'طول القطع (م)': 'Kesinti U (m)',
  'عرض القطع (م)': 'Kesinti G (m)',
  'تكرار العرض (سم)': 'Tekrar G (cm)',
  'تكرار الطول (سم)': 'Tekrar U (cm)',
  'زاوية الدوران': 'Döndürme Açısı',
  'شدة الظلال': 'Gölge Yoğunluğu',
  'شفافية الانعكاس': 'Yansıma',
  'السطوع': 'Parlaklık',
  'التباين': 'Kontrast',
  'التشبع': 'Doygunluk',
  'حرارة اللون': 'Renk Sıcaklığı',
  'إضافة قطعة أثاث': 'Mobilya Ekle',
  'حذف': 'Sil',
  'نسخ': 'Kopyala',
  'حفظ': 'Kaydet',
  'إلغاء': 'İptal',
  'تطبيق': 'Uygula',
  'تأكيد': 'Onayla',
  'تعديل': 'Düzenle',
  'بحث...': 'Ara...',

  // Roll Gallery
  'إعدادات المعرض والمنصة': 'Galeri ve Platform Ayarları',
  'استعادة الافتراضي': 'Varsayılana Dön',
  'عنوان لوحة المعرض': 'Koleksiyon Başlığı',
  'قالب العرض المعماري (4 قوالب)': 'Galeri Şablonu (4)',
  'معرض فاخر داكن': 'Lüks Koyu Galeri',
  'معرض عصري فاتح': 'Modern Aydınlık Galeri',
  'صالة عرض فاخرة': 'Premium Ahşap Salon',
  'استوديو الكتالوج': 'Katalog Stüdyosu',
  'سقف سبوتات ومنصة سوداء وأرضية رخام بيج مطابقة للمرجع': 'Spot tavan, koyu platform ve bej mermer zemin',
  'جدران محايدة فاتحة وأرضية حجرية وإضاءة نهارية متوازنة': 'Açık duvarlar, taş zemin ve dengeli gün ışığı',
  'ألواح خشبية فاخرة وإضاءة معمارية مخفية وحواف برونزية': 'Lüks ahşap paneller, gizli LED ve bronz kenar',
  'خلفية محايدة نظيفة للكتالوج والعروض التجارية': 'Katalog için temiz nötr arka plan',
  'عدد الرولات (1-16)': 'Rulo Sayısı (1–16)',
  'التباعد (cm)': 'Aralık (cm)',
  'أرضية المعرض': 'Galeri Zemini',
  'رخام المعرض': 'Mermer Zemin',
  'فرش كامل': 'Tam Kaplama',
  'مساحة أمامية': 'Ön Alan Halısı',
  'ممر وسطى': 'Orta Yolluk',
  'ممر وسطي': 'Orta Yolluk',
  'مفروش من الرول': 'Açılmış Rulo',
  'إرجاع للرخام': 'Mermere Dön',
  'تغطية كاملة': 'Zemini Kapla',
  'وضع التسميات': 'Etiket Modu',
  'الأسماء': 'İsimler',
  'أرقام + دليل': 'Numara + Liste',
  'العنوان فقط': 'Sadece Başlık',
  'صورة نظيفة': 'Temiz Görsel',
  'دقة وجودة العرض': 'Görüntü Kalitesi',
  'تلقائي': 'Otomatik',
  'أداء سريع': 'Hızlı',
  'متوازن': 'Dengeli',
  'جودة عالية': 'Yüksek',
  'فائقة / تصدير': 'Ultra / Dışa Aktar',
  'عدسة FOV': 'Kamera FOV',
  'الرولات الجانبية الديكورية': 'Yan Dekor Ruloları',
  'الإضاءة ودقة الألوان': 'Işık ve Renk Doğruluğu',
  'استعادة': 'Sıfırla',
  'افتراضي': 'Sıfırla',
  'مطابقة لونية': 'Doğru Renk',
  'معرض واقعي': 'Gerçekçi',
  'تصوير تجاري': 'Ticari Çekim',
  'مقارنة ثلاثية': 'Üçlü Karşılaştırma',
  'عرض 10 رولات مرجعي': '10 Örnek Rulo Yükle',
  'تخصيص الإضاءة': 'Işık Ayarları',
  'تصدير احترافي': 'Pro Dışa Aktar',
  'معرض مائل': 'Vitrin Açısı',
  'أمامي': 'Ön',
  'يمين': 'Sağ',
  'يسار': 'Sol',
  'زاوية 3/4': '3/4 Açı',
  'رول مقرب': 'Yakın Rulo',
  'مجموعة مقربة': 'Yakın Grup',
  'تفصيل النسيج': 'Doku Detayı',
  'المعرض كامل': 'Tüm Salon',
  'الأرضية': 'Zemin',
  'أعلى 90°': 'Üstten 90°',
  'حفظ الزاوية': 'Açıyı Kaydet',
  'زاوية محفوظة': 'Kayıtlı Açı',
  'توسيط': 'Ortala',
  'حفظ اللون الأصلي للخامة': 'Orijinal rengi koru',
  'المحيطية': 'Ortam Işığı',
  'السبوت': 'Spotlar',
  'التعريض (Exposure)': 'Pozlama (Exposure)',
  'المحيطية (Ambient)': 'Ortam (Ambient)',
  'المباشرة (Direct)': 'Doğrudan Işık',
  'البيئة (Env)': 'Çevre (Env)',
  'التباين (Contrast)': 'Kontrast',
  'حرارة الضوء (Kelvin)': 'Işık Sıcaklığı (K)',
  'حرارة الضوء': 'Sıcaklık (K)',
  'ترتيب الرولات على المنصة': 'Platformdaki Rulo Sırası',
  'تحديد الكل': 'Tümünü Seç',
  'إلغاء تحديد الكل': 'Seçimi Kaldır',
  'رفع تصاميم متعددة': 'Çoklu Tasarım Yükle',
  'إضافة من الكتالوج': 'Katalogdan Ekle',
  'إضافة رول': 'Rulo Ekle',
  'محدد:': 'Seçili:',
  'الارتفاع (m)': 'Yükseklik (m)',
  'القطر (cm)': 'Çap (cm)',
  'التكرارات رأسياً': 'Dikey Tekrar',
  'تطبيق على المحدد': 'Seçilenlere Uygula',
  'خصائص الرول المحدد': 'Seçili Rulo Özellikleri',
  'معاينة 3×3 / قص': '3×3 Önizleme / Kırp',
  'استبدال الصورة': 'Görseli Değiştir',
  'استبدال من الكتالوج': 'Katalogdan Değiştir',
  'ترك أي خانة فارغة لعدم تغييرها': 'Değiştirmemek için alanı boş bırakın',
  'تخصيص المحدد': 'Toplu Düzenle',
  'اترك أي خانة فارغة لعدم تغييرها': 'Değiştirmemek için boş bırakın',
  'نسخ الأبعاد والتكرار للمحدد': 'Boyutları seçilenlere kopyala',

  // Common sections in other pages
  'المشاريع': 'Projeler',
  'الخامات': 'Malzemeler',
  'إجمالي المساحة': 'Toplam Alan',
  'الهدر': 'Fire',
  'التكلفة التقديرية': 'Tahmini Maliyet',
  'مشروع جديد': 'Yeni Proje',
  'حفظ المشروع': 'Projeyi Kaydet',
  'إضافة غرفة': 'Oda Ekle',
  'إضافة خامة': 'Malzeme Ekle',
  'تصدير نسخة احتياطية': 'Yedeği Dışa Aktar',
  'استيراد نسخة احتياطية': 'Yedeği İçe Aktar',
  'إضافة موعد': 'Randevu Ekle',
  'عرض السعر': 'Teklif',
  'طباعة': 'Yazdır',
};

interface DynamicRule {
  pattern: RegExp;
  en: (m: RegExpMatchArray) => string;
  tr: (m: RegExpMatchArray) => string;
}

const DYNAMIC_RULES: DynamicRule[] = [
  // Selected count & bulk edit buttons
  {
    pattern: /^محدد:\s*(\d+)$/,
    en: (m) => `Selected: ${m[1]}`,
    tr: (m) => `Seçili: ${m[1]}`,
  },
  {
    pattern: /^تخصيص المحدد\s*\((\d+)\)$/,
    en: (m) => `Bulk Edit (${m[1]})`,
    tr: (m) => `Toplu Düzenle (${m[1]})`,
  },
  {
    pattern: /^تطبيق على المحدد\s*\((\d+)\)$/,
    en: (m) => `Apply to Selected (${m[1]})`,
    tr: (m) => `Seçilenlere Uygula (${m[1]})`,
  },
  {
    pattern: /^نسخ الأبعاد والتكرار للمحدد\s*\((\d+)\)$/,
    en: (m) => `Copy dims & repeat to selected (${m[1]})`,
    tr: (m) => `Boyutları seçilenlere kopyala (${m[1]})`,
  },
  {
    pattern: /^ترتيب الرولات على المنصة\s*\((\d+)\s*\/\s*(\d+)\)$/,
    en: (m) => `Roll Rack Lineup (${m[1]} / ${m[2]})`,
    tr: (m) => `Platformdaki Rulo Sırası (${m[1]} / ${m[2]})`,
  },
  {
    pattern: /^تم تجهيز\s*(\d+)\s*من\s*(\d+)\s*رولات$/,
    en: (m) => `Prepared ${m[1]} of ${m[2]} rolls`,
    tr: (m) => `${m[2]} rulodan ${m[1]} hazırlandı`,
  },
  // Studio side A/B labels
  {
    pattern: /^التعديل على الجانب\s*([AB])$/,
    en: (m) => `Editing Side ${m[1]}`,
    tr: (m) => `Düzenlenen: Taraf ${m[1]}`,
  },
  {
    pattern: /^الجانب\s*([AB])$/,
    en: (m) => `Side ${m[1]}`,
    tr: (m) => `Taraf ${m[1]}`,
  },
  // Metric / badge strings
  {
    pattern: /^متر\s*([\d.,]+)$/,
    en: (m) => `${m[1]} m`,
    tr: (m) => `${m[1]} m`,
  },
  {
    pattern: /^([\d.,]+)\s*متر$/,
    en: (m) => `${m[1]} m`,
    tr: (m) => `${m[1]} m`,
  },
  {
    pattern: /^تباين:?\s*([\d.,]+)$/,
    en: (m) => `Contrast: ${m[1]}`,
    tr: (m) => `Kontrast: ${m[1]}`,
  },
  {
    pattern: /^المحيط\s*([\d.,]+)\s*m$/,
    en: (m) => `Perimeter ${m[1]} m`,
    tr: (m) => `Çevre ${m[1]} m`,
  },
  {
    pattern: /^الصلاحية:\s*(\d+)\s*يوماً?$/,
    en: (m) => `Validity: ${m[1]} days`,
    tr: (m) => `Geçerlilik: ${m[1]} gün`,
  },
  {
    pattern: /^الحد الأقصى:\s*(\d+)$/,
    en: (m) => `Max colors: ${m[1]}`,
    tr: (m) => `Maks. renk: ${m[1]}`,
  },
  {
    pattern: /^إرسال\s*\((.+)\)\s*للحاسبة$/,
    en: (m) => {
      const inner = m[1]
        .replace(/مستطيلة/g, 'Rectangle')
        .replace(/حرف L/g, 'L-Shape')
        .replace(/قطعة سجاد/g, 'Area Rug');
      return `Send (${inner}) to Calculator`;
    },
    tr: (m) => {
      const inner = m[1]
        .replace(/مستطيلة/g, 'Dikdörtgen')
        .replace(/حرف L/g, 'L Şekli')
        .replace(/قطعة سجاد/g, 'Parça Halı');
      return `(${inner}) Hesaplayıcıya Gönder`;
    },
  },
  {
    pattern: /^Send\s*\((.+)\)\s*to Calculator$/,
    en: (m) => {
      const inner = m[1]
        .replace(/مستطيلة/g, 'Rectangle')
        .replace(/حرف L/g, 'L-Shape')
        .replace(/قطعة سجاد/g, 'Area Rug');
      return `Send (${inner}) to Calculator`;
    },
    tr: (m) => {
      const inner = m[1]
        .replace(/مستطيلة/g, 'Dikdörtgen')
        .replace(/حرف L/g, 'L Şekli')
        .replace(/قطعة سجاد/g, 'Parça Halı');
      return `(${inner}) Hesaplayıcıya Gönder`;
    },
  },
  {
    pattern: /^(\d+)\s*خامة\s*·\s*(\d+)\s*مشهد$/,
    en: (m) => `${m[1]} materials · ${m[2]} scenes`,
    tr: (m) => `${m[1]} malzeme · ${m[2]} sahne`,
  },
  {
    pattern: /^بعد\s*·\s*(.+)$/,
    en: (m) => `After · ${m[1]}`,
    tr: (m) => `Sonra · ${m[1]}`,
  },
  {
    pattern: /^عرض سعر ومخطط\s+(.+)$/,
    en: (m) => {
      const kind = m[1]
        .replace('رول (جدار إلى جدار)', 'Roll (Wall-to-Wall)')
        .replace('صفوف مساجد', 'Mosque Rows')
        .replace('كاربت تايلز / بلاط', 'Carpet Tiles')
        .replace('سجاد قطع وسطي', 'Area Rugs');
      return `Quote & Plan · ${kind}`;
    },
    tr: (m) => {
      const kind = m[1]
        .replace('رول (جدار إلى جدار)', 'Rulo (Duvardan Duvara)')
        .replace('صفوف مساجد', 'Cami Safları')
        .replace('كاربت تايلز / بلاط', 'Karo Halı')
        .replace('سجاد قطع وسطي', 'Parça Halı');
      return `Teklif ve Plan · ${kind}`;
    },
  },
  {
    pattern: /^رول\s*#(\d+)$/,
    en: (m) => `Roll #${m[1]}`,
    tr: (m) => `Rulo #${m[1]}`,
  },
  {
    pattern: /^(.+)\s*—\s*شريحة\s*(\d+\/\d+)$/,
    en: (m) => `${m[1]} — Strip ${m[2]}`,
    tr: (m) => `${m[1]} — Şerit ${m[2]}`,
  },
  {
    pattern: /^تم الحفظ محلياً\s*\((.+)\)$/,
    en: (m) => `Saved locally (${m[1]})`,
    tr: (m) => `Yerel olarak kaydedildi (${m[1]})`,
  },
  {
    pattern: /^معاينة\s*-\s*(.+)$/,
    en: (m) => `Preview - ${m[1]}`,
    tr: (m) => `Önizleme - ${m[1]}`,
  },
  {
    pattern: /^بعد:\s*(.+)$/,
    en: (m) => `After: ${m[1]}`,
    tr: (m) => `Sonra: ${m[1]}`,
  },
  {
    pattern: /^مفروش بـ\s*(.+)$/,
    en: (m) => `Covered with ${m[1]}`,
    tr: (m) => `Kaplama: ${m[1]}`,
  },
  {
    pattern: /^تسوية منظور السجادة وقص الحواف\s*—\s*(.+)$/,
    en: (m) => `Rectify rug perspective & crop — ${m[1]}`,
    tr: (m) => `Halı perspektifini düzelt ve kırp — ${m[1]}`,
  },
  {
    pattern: /^الأصل:\s*(.+)$/,
    en: (m) => `Original: ${m[1]}`,
    tr: (m) => `Orijinal: ${m[1]}`,
  },
  {
    pattern: /^المقاس على الرول:\s*(.+)$/,
    en: (m) => `Roll size: ${m[1]}`,
    tr: (m) => `Rulodaki ölçü: ${m[1]}`,
  },
  {
    pattern: /^(\d+)\s*مشهد$/,
    en: (m) => `${m[1]} scenes`,
    tr: (m) => `${m[1]} sahne`,
  },
  {
    pattern: /^(\d+)\s*نقطة$/,
    en: (m) => `${m[1]} pts`,
    tr: (m) => `${m[1]} nokta`,
  },
  {
    pattern: /^(\d+)\s*عنصر$/,
    en: (m) => `${m[1]} items`,
    tr: (m) => `${m[1]} öğe`,
  },
  {
    pattern: /^(\d+)\s*رول(?:ات)?$/,
    en: (m) => `${m[1]} roll${m[1] === '1' ? '' : 's'}`,
    tr: (m) => `${m[1]} rulo`,
  },
  {
    pattern: /^(\d+)\s*غرف(?:ة)?$/,
    en: (m) => `${m[1]} room${m[1] === '1' ? '' : 's'}`,
    tr: (m) => `${m[1]} oda`,
  },
  {
    pattern: /^(\d+)\s*قطع(?:ة)?$/,
    en: (m) => `${m[1]} pc${m[1] === '1' ? '' : 's'}`,
    tr: (m) => `${m[1]} parça`,
  },
  {
    pattern: /^(\d+)\s*صف(?:وف)?$/,
    en: (m) => `${m[1]} row${m[1] === '1' ? '' : 's'}`,
    tr: (m) => `${m[1]} saf`,
  },
  {
    pattern: /^(\d+)\s*سنوات?$/,
    en: (m) => `${m[1]} yrs`,
    tr: (m) => `${m[1]} yıl`,
  },
  {
    pattern: /^(\d+)\s*سنة$/,
    en: (m) => `${m[1]} yr`,
    tr: (m) => `${m[1]} yıl`,
  },
  {
    pattern: /^(\d+)\s*يوماً?$/,
    en: (m) => `${m[1]} days`,
    tr: (m) => `${m[1]} gün`,
  },
  {
    pattern: /^اللون\s*(\d+)$/,
    en: (m) => `Color ${m[1]}`,
    tr: (m) => `Renk ${m[1]}`,
  },
  {
    pattern: /^تم التقاط\s*(\d+)\s*لون(?:اً)?$/,
    en: (m) => `Extracted ${m[1]} colors`,
    tr: (m) => `${m[1]} renk yakalandı`,
  },
];

/**
 * Translates an Arabic UI label into the active locale.
 * Preserves unknown/dynamic user strings verbatim so project and material names are never altered.
 */
export function trText(locale: AppLocale, arabicText: string): string {
  if (locale === 'ar') return arabicText;
  const trimmed = arabicText.trim();
  const dict = locale === 'en' ? EN_DICT : TR_DICT;
  if (trimmed in dict) return dict[trimmed];
  for (const rule of DYNAMIC_RULES) {
    const match = trimmed.match(rule.pattern);
    if (match) {
      return locale === 'en' ? rule.en(match) : rule.tr(match);
    }
  }
  return arabicText;
}

/** Formats a locale-specific label for side A / side B. */
export function formatSideLabel(locale: AppLocale, side: 'A' | 'B'): string {
  if (locale === 'en') return `Side ${side}`;
  if (locale === 'tr') return `Taraf ${side}`;
  return `الجانب ${side}`;
}
