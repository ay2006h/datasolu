export const APP_VERSION = 'v4.1.0';
export const APP_VERSION_NUMBER = '4.1.0';
export const APP_LAST_UPDATED = '2026-12-15';

export interface VersionChangelogItem {
  version: string;
  date: string;
  titleAr: string;
  titleEn: string;
  highlightsAr: string[];
  highlightsEn: string[];
}

export const VERSION_CHANGELOG: VersionChangelogItem[] = [
  {
    version: 'v4.1.0',
    date: '2026-12-15',
    titleAr: 'مزامنة الجرد بين كل المتصفحات + بداية/نهاية وحذف الجرد + دعم العربية والإنجليزية والبنغالية في الأندرويد',
    titleEn: 'Cross-Browser Stocktake Sync, Explicit Start/End/Delete Lifecycle & AR/EN/BN Android Scanner',
    highlightsAr: [
      'إصلاح حفظ واسترجاع جميع جلسات الجرد عبر السيرفر المحلي الموحّد (v3.7.0) ليظهر الجرد لحظياً في أي متصفح آخر وإصلاح حد الـ 2MB في PowerShell.',
      'منع عودة الجرد المؤرشف أو المنتهي للعمل مرة أخرى، وإضافة تاريخ ووقت بداية ونهاية الجرد مع أزرار «إنهاء الجرد» و«أرشفة» و«حذف نهائي» لأي جلسة.',
      'إضافة اختيار اللغة (العربية / English / বাংলা البنغالية) في تطبيق الأندرويد PharPlus Scanner v1.1.0 مع إشعار فوري عند انتهاء الجرد.',
      'تحديث إعدادات Vercel (منع كاش index.html وإعادة توجيه المسارات) وإضافة ErrorBoundary لثبات التحميل على مختلف المتصفحات.',
    ],
    highlightsEn: [
      'Fixed cross-browser stocktake persistence via Unified Local Server v3.7.0 (/api/stocktake/sessions) and bypassed PowerShell 2MB ConvertFrom-Json limit.',
      'Enforced one-way stocktake lifecycle (Active -> Ended -> Archived) with explicit start/end timestamps, read-only archive mode, and permanent deletion across browsers.',
      'Added Arabic, English, and Bengali (বাংলা) language switching to PharPlus Scanner Android app v1.1.0.',
      'Hardened Vercel headers/rewrites and Vite ES2020 target + root ErrorBoundary for reliable loading across browsers.',
    ],
  },
  {
    version: 'v4.0.0',
    date: '2026-12-14',
    titleAr: 'إطلاق PharPlus لأدوات الصيدلي والصيدلية + نظام الجرد الذكي بالأرفف و GS1 وربط الهواتف',
    titleEn: 'PharPlus Pharmacy Toolkit Rebrand + Smart Shelf Stocktaking (GS1 & Multi-Phone)',
    highlightsAr: [
      'إعادة إطلاق المنصة باسم PharPlus لتكون مخصصة بالكامل لأدوات الصيدلي والصيدلية وإزالة قسم الأسهم والبورصة.',
      'إضافة قسم «جرد الصيدلية الذكي» المتكامل مع جوليب: الجرد بالأرفف والأقسام، تثبيت الأصناف المعدودة، وحساب الزيادة والنقص بالشراء والبيع.',
      'استبعاد الأصناف ذات الرصيد 0 تلقائياً من غير المعدود، مع احتسابها كزيادة إذا تم مسحها فعلياً، وإظهار الرصيد السالب لمراجعته.',
      'قراءة باركود GS1 (استخراج GTIN) مع تصحيح لغة لوحة المفاتيح العربية، ودعم سكانر الباركود أو ربط أكثر من هاتف في نفس الوقت عبر QR Code، مع تصدير Excel متعدد الأوراق.',
      'تحديث إضافة جوليب (v2.7.0) لسحب كافة حقول GTIN والباركودات الإضافية والأصناف ذات الرصيد السالب مع بحث لحظي في كامل كتالوج جوليب.',
    ],
    highlightsEn: [
      'Rebranded to PharPlus dedicated to pharmacist & pharmacy tools; removed stock market module.',
      'Added Smart Pharmacy Stocktaking module synced with Juleb: shelf/section counting, item locking, and dual Cost/Sale variance tracking.',
      'Automatically excludes 0-balance SKUs from uncounted items while logging scanned 0-balance items as surplus and retaining negative balances.',
      'Full GS1 GTIN extraction with Arabic keyboard auto-fix, USB/BT scanner support, concurrent multi-phone WebRTC camera scanning, sortable paginated tables, and 6-sheet Excel export.',
      'Updated Juleb Extension to v2.7.0 to extract GTIN/extra barcodes, negative stock SKUs, and live catalog lookup.',
    ],
  },
  {
    version: 'v3.3.2',
    date: '2026-12-10',
    titleAr: 'إضافة جوليب v2.6.0: عمل سلبي بدون أي اعتراض + قوائم مصغرة + 3 أشرطة مستقلة قابلة للطي والتثبيت',
    titleEn: 'Juleb Extension v2.6.0: Zero Juleb Interception + Compact Menus + 3 Collapsible/Pinnable Mini-Bars',
    highlightsAr: [
      'إلغاء أي اعتراض لأزرار جوليب (مثل زر غلق الجلسة) أو سجل التنقل أو النوافذ والمزامنة الخلفية التلقائية.',
      'تقليص حجم القوائم والنافذة المنبثقة والأشرطة العائمة.',
      'تقسيم الشريط العائم إلى 3 أشرطة مستقلة (الملصقات والشيفت / المبيعات وحركة الأصناف والإكسيل / التحكم)، مع إمكانية طي وسحب وتثبيت كل شريط في مكانه بشكل مستقل.',
    ],
    highlightsEn: [
      'Removed all Juleb click capture, History API hooks, and unprompted background POS/RPC triggers.',
      'Tightened floating bar, modal, table, and popup dimensions for a compact layout.',
      'Split the floating bar into 3 independent draggable, collapsible, and position-pinnable groups.',
    ],
  },
  {
    version: 'v3.3.1',
    date: '2026-12-10',
    titleAr: 'دعم أصيل لقاعدة بيانات E-Stock (Modern-Soft) + استعادة النسخة الاحتياطية (.bak) بضغطة واحدة',
    titleEn: 'Native Modern-Soft E-Stock SQL Engine + 1-Click .bak Backup Restore',
    highlightsAr: [
      'قراءة مباشرة ودقيقة لجداول Modern-Soft E-Stock الحقيقية: الأصناف والأرصدة، فواتير المبيعات والكاشير وطرق الدفع، فواتير الشراء وتواريخ التوريد، سجل تغيّرات الأسعار (Product_Changes)، وكارت حركة الصنف التفصيلي (Product_amount_Change).',
      'إضافة ميزة استعادة النسخة الاحتياطية (.bak) بضغطة واحدة داخل أداة EStock_DataSolu_Bridge.bat وصفحة دليل السيرفر دون الحاجة لكلمة سر SQL السيرفر الأصلي.',
    ],
    highlightsEn: [
      'Native queries for Modern-Soft E-Stock tables including Product_Changes price history and Product_amount_Change full ledger.',
      '1-click .bak backup restore endpoint & Setup Guide UI allowing instant local SQL Express analysis without needing production SQL credentials.',
    ],
  },
  {
    version: 'v3.3.0',
    date: '2026-12-09',
    titleAr: 'ربط برنامج E-Stock (SQL Server) بأداة محمولة بدون تثبيت + صفحة تحليل الأسعار والهوامش وتغيّراتها',
    titleEn: 'Portable Zero-Dependency E-Stock SQL Bridge + Price, Margin & Price-Change Analysis Suite',
    highlightsAr: [
      'إطلاق أداة EStock_DataSolu_Bridge.bat المحمولة للتشغيل على جهاز E-Stock بالصيدلية للقراءة الآمنة (Read-Only) من SQL Server دون أي برامج إضافية.',
      'اكتشاف تلقائي لسيرفرات SQL وقواعد البيانات والجداول والأعمدة، مع إمكانية التعديل اليدوي ومزامنة تلقائية مع السيرفر الموحّد على المنفذ 8080.',
      'إضافة تبويب «تحليل الأسعار والهوامش» لكشف الأصناف المباعة بخسارة أو بهامش ضعيف ومحاكاة السعر المستهدف وعرض سجل تغيّرات أسعار الشراء والبيع.',
      'دعم كارت حركة صنف معين مباشرة من قاعدة بيانات E-Stock (فواتير الشراء والمبيعات والتحويلات والرصيد).',
    ],
    highlightsEn: [
      'Added portable zero-dependency EStock_DataSolu_Bridge.bat (Read-Only SQL Server client via built-in Windows .NET SqlClient).',
      'Automatic SQL instance discovery, database scoring, schema table/column auto-mapping, customizable mapping UI, and 8080/8081 unified bridge integration.',
      'New Price & Margin Analysis tab detecting below-cost and low-margin SKUs, target margin pricing simulator, and historical purchase/sale price change log.',
      'Live single-item movement card queries directly against E-Stock SQL ledger.',
    ],
  },
  {
    version: 'v3.2.1',
    date: '2026-12-07',
    titleAr: 'إصلاح ظهور تاريخ التوريد في جداول الرواكد والأصناف وفصل وتمييز حركات التحويل عن المبيعات',
    titleEn: 'Fix Supply/Receipt Dates in Dead Stock & Inventory + Separate Color-Coded Warehouse Transfers',
    highlightsAr: [
      'إصلاح استعلام تواريخ التوريد والدخول في إضافة جوليب v2.4.3 ليشمل تاريخ أول وآخر توريد حتى للأصناف القديمة ويظهر مباشرة في صفحتي الرواكد والمخزون.',
      'فصل «التحويلات الصادرة لمخازن أخرى» بلون بنفسجي مميز و«التحويلات الواردة» باللون السماوي عن «مبيعات العملاء» (البرتقالي) في كارت حركة الصنف والرسوم وفلاتر الجدول.',
    ],
    highlightsEn: [
      'Fixed Juleb extension v2.4.3 receipt/supply date query using valid location IDs and full-history backfill so dates appear across Inventory and Dead Stock tables.',
      'Separated Outgoing Warehouse Transfers (Purple) and Incoming Transfers (Sky Blue) from Customer Sales (Amber) across summary cards, charts, and ledger filter pills.',
    ],
  },
  {
    version: 'v3.2.0',
    date: '2026-12-06',
    titleAr: 'إصلاح استخراج الأصناف الفعلية، مبيعات الكاشير وطرق الدفع، وإعادة تنظيم قسم المبيعات',
    titleEn: 'Real Product Filtering, Live Cashier & Payment Extraction, and Reorganized Sales Workspace',
    highlightsAr: [
      'استبعاد أصناف النظام غير الفعلية والخدمات والأصناف بدون رقم صنف (مثل Tips وDiscount وLoyalty Benefit) تلقائياً في الإضافة v2.4.2 وفي استيراد DataSolu.',
      'سحب أداء الكاشير والصيادلة (المبيعات، النسبة %، الفواتير، متوسط السلة، أعلى وأدنى يوم) وتوزيع طرق الدفع (الكاش مقابل الشبكة) مباشرة من جوليب.',
      'إصلاح حسابات مؤشرات المبيعات (إزالة النسب الثابتة، عدم خلط الكمية بالعملة في الرسوم ومقارنة الفترات، وترتيب البيانات زمنياً قبل المقارنة).',
      'إعادة ترتيب صفحات قسم المبيعات لتظهر اللوحة التنفيذية وأداء الكاشير والمقارنات بوضوح دون تكديس.',
    ],
    highlightsEn: [
      'Filters out POS system/service entries and items missing real SKU codes in Extension v2.4.2 and DataSolu snapshots.',
      'Extracts per-cashier revenue, share %, orders, avg basket, daily peak/low, and payment method mix directly from Juleb.',
      'Fixes KPI growth calculations, defaults charts/period comparisons to Monetary Sales instead of Qty, and sorts rows chronologically before splitting periods.',
      'Reorganizes Sales workspace sub-tabs for clearer layout and focus.',
    ],
  },
  {
    version: 'v3.1.0',
    date: '2026-12-06',
    titleAr: 'صفحة الرواكد وتفاصيلها حسب عدد أيام عدم البيع بناءً على بيانات جوليب الفعلية',
    titleEn: 'Dedicated Dead Stock Page by Exact Unsold Days from Live Juleb Data',
    highlightsAr: [
      'إضافة تبويب مخصص «صفحة الرواكد وتفاصيلها» داخل قسم المخزون مع تحديد حد أيام عدم البيع (15، 30، 45، 60، 90، 120، 180، 365 يوم أو مخصص).',
      'سحب تاريخ آخر بيعة فعلي لكل صنف متوفر بالمخزن من جوليب (الإضافة v2.4.1) لحساب أيام التوقف بدقة.',
      'بطاقات ورسوم بيانية لتوزيع السيولة المجمدة حسب فترات التوقف والأقسام، وجدول تفصيلي مع كارت الحركة وتصدير Excel.',
    ],
    highlightsEn: [
      'Dedicated Dead Stock Details page under Inventory with preset and custom unsold-days thresholds.',
      'Exact lastSaleDate extraction for all stocked items from Juleb via Extension v2.4.1.',
      'Aging bucket breakdown, locked-capital charts, per-item movement cards, and full Excel export.',
    ],
  },
  {
    version: 'v3.0.0',
    date: '2026-12-06',
    titleAr: 'الربط المباشر مع السيرفر الموحّد (deposit + الملصقات)، سحب بيانات الفرع وحركة الأصناف اليومية تلقائياً، كارت حركة صنف معين، وقواعد حماية الرواكد الذكية',
    titleEn: 'Unified Server Integration, Auto Juleb Branch & Daily SKU Sync, Item Movement Card & Smart Dead-Stock Rules',
    highlightsAr: [
      'الربط الكامل مع السيرفر الموحّد (8080 + 9123) المشترك مع برنامجي الحسابات (deposit) والملصقات مع صفحة تعليمات التشغيل والتحميل.',
      'تطبيق بيانات الفرع الفعلية (المبيعات والتوجيهات + المخزون وحركة الأصناف اليومية) تلقائياً بمجرد فتح الموقع على الجهاز.',
      'إشعار تلقائي عند رفع أي تحديث للسيرفر أو الإضافة على أي من المواقع الثلاثة.',
      'سحب حركة الأصناف باليوم في إضافة جوليب لتمييز الأصناف المنتظمة عن الأصناف التي تخرج بكمية كبيرة دفعة واحدة.',
      'كارت حركة صنف معين تفصيلي (وارد شراء، تحويلات، مبيعات يومية، ورصيد متدرج).',
      'حماية الأصناف الجديدة والواصلة حديثاً من الظهور في الرواكد، مع خيارات استبعاد وفلترة الأصناف التي لم تدخل منذ فترة أو اُشتريت مرة واحدة فقط.',
    ],
    highlightsEn: [
      'Integrated with the Unified Pharmacy Server (8080 + 9123) shared with deposit & label printer, plus a dedicated Setup Guide page.',
      'Automatic branch sales, guidance, stock & daily SKU movement loading on open via Chrome extension + local server.',
      'Cross-site server and extension update notifications.',
      'Daily SKU movement classification separating steady demand from single-day bulk spikes.',
      'Single-item movement ledger card with incoming receipts, transfers, daily sales, and running balance.',
      'Smart protection keeping new/recently arrived items out of dead stock, plus exclusion & dedicated filters for stale/one-time items.',
    ],
  },
  {
    version: 'v2.6.0',
    date: '2026-11-12',
    titleAr: 'توحيد الهوية البصرية، اختيار الثيمات، تقسيم الصفحات (Paging) في كافة الجداول، وتطوير تجربة الموبايل والكمبيوتر',
    titleEn: 'Unified Visual Identity, Theme Picker, Full Table Pagination & Mobile/Desktop UX Overhaul',
    highlightsAr: [
      'هوية منصة التحليلات البيانية: تصميم معياري موحد يسمح بإضافة وحدات تحليلية جديدة مع الحفاظ على الهوية البصرية.',
      'مُبدّل الهوية البصرية (Theme Picker): إمكانية الاختيار الفوري بين 4 هويات لونية متناسقة (أزرق محيطي، نيلي ملكي، فيروزي تنفيذي، بنفسجي) مع حفظ التفضيل.',
      'نظام تقسيم الصفحات (Paging) وتحديد عدد العناصر: إضافة ترقيم صفحات واختيار عدد العناصر بالصفحة في جميع الجداول والقوائم الكبيرة عبر المبيعات والمخزون والبورصة.',
      'شريط تنقل سفلي للموبايل (Mobile Bottom Bar): سهولة التنقل بين الأقسام بلمسة واحدة على الهواتف مع تثبيت العمود الأول للجداول العريضة.',
      'تقليل النصوص والشروحات الزائدة وتجربة البيانات الجاهزة بضغطة واحدة من الصفحة الرئيسية.',
    ],
    highlightsEn: [
      'Modular Data Analytics Platform identity ready for adding new analytical workspaces.',
      'Visual Identity Theme Picker with 4 cohesive palettes (Ocean Blue, Royal Indigo, Executive Teal, Violet).',
      'Client-side Pagination & Page-Size selector across all large tables and lists in Sales, Inventory, and Stocks.',
      'Fixed Mobile Bottom Navigation Bar and sticky first columns on wide tables.',
      'Streamlined microcopy and 1-click Demo Data preview directly from the Home page.',
    ],
  },
  {
    version: 'v2.5.0',
    date: '2026-11-12',
    titleAr: 'منبه الأهداف السعرية، سجل التوزيعات، محاكي تعديل المتوسط، ميزانية أوامر الشراء، كاشف الرواكد، وأهداف ومقارنة المبيعات',
    titleEn: 'Price Alerts, Dividends Tracker, Avg Cost Simulator, PO Budget Estimator, Dead Stock Advisor & Sales Targets/Comparison',
    highlightsAr: [
      'قسم البورصة (1): منبه ذكي للأهداف السعرية ووقف الخسارة وتنبيهات التشبع البيعي/الشرائي (RSI).',
      'قسم البورصة (2): سجل توزيعات الأرباح النقدية للأسهم وإضافتها للسيولة وحساب العائد الكلي للسهم (ربح السعر + التوزيعات).',
      'قسم البورصة (3): حاسبة محاكاة تعديل متوسط سعر الشراء (التعزيز قبل التنفيذ) داخل كل سهم مشترى.',
      'قسم المخزون (4): محاكاة ميزانية أمر الشراء للأصناف المطلوب طلبها وترتيب الأولويات تلقائياً ضمن سقف الميزانية.',
      'قسم المخزون (5): كاشف الأصناف الراكدة والسيولة المجمدة مع اقتراح نسبة خصم ترويجي لتحرير الكاش بدون خسارة.',
      'قسم المبيعات (6): تحديد هدف المبيعات والأرباح الشهري ومؤشر نسبة الإنجاز والمعدل اليومي المطلوب.',
      'قسم المبيعات (7): مقارنة فترتين (رفع ملف الشهر السابق أو مقارنة شطري الفترة الحالية) لكشف الأصناف والفروع النامية والمتراجعة.',
    ],
    highlightsEn: [
      'Stocks (1): Smart Price, Target, Stop-Loss & RSI Oversold/Overbought Alert Radar.',
      'Stocks (2): Cash Dividends Tracker with optional auto-credit to portfolio cash and Total Return calculation.',
      'Stocks (3): Interactive Average Cost Down/Up Simulator inside each purchased stock card.',
      'Inventory (4): Purchase Order Budget Simulator & Priority Optimizer for reorder items.',
      'Inventory (5): Dead Stock Capital Lock Detector & Promotional Discount Liquidation Advisor.',
      'Sales (6): Monthly Revenue & Net Profit Target Gauge with Required Daily Run-Rate.',
      'Sales (7): Period-over-Period File & Snapshot Comparison for growing/declining products and branches.',
    ],
  },
  {
    version: 'v2.4.0',
    date: '2026-11-12',
    titleAr: 'توحيد العملات الحية للمحفظة، استكشاف البورصات، وتوصيات الأسهم المشتراة حسب المؤشرات',
    titleEn: 'Live FX Portfolio Unification, Exchange Explorer & Purchased Stock Indicator Decisions',
    highlightsAr: [
      'تثبيت وتوحيد عملة المحفظة تلقائياً عند الشراء من أكثر من بورصة بعملات مختلفة مع تحديث يومي لسعر الصرف.',
      'تخصيص العملة لكل قسم بشكل مستقل، مع قصر العملة الموحدة في قسم البورصة على (إجمالي قيمة المحفظة، القيمة السوقية للأسهم، والسيولة النقدية المتاحة).',
      'نافذة منبثقة ذكية لإدخال السيولة النقدية بأي عملة (أو عدة عملات) وتحويلها فورياً لعملة المحفظة المختارة.',
      'محرك بحث واستكشاف شامل للبورصة المحددة لعرض كافة أسهم السوق المختار وفحصها.',
      'قسم توصيات خاص للأسهم المشتراة يحفظ أسعار الشراء ويعطي القرار المرشح آلياً بناءً على المؤشرات الفنية والمالية.',
    ],
    highlightsEn: [
      'Automatic multi-currency portfolio unification with daily live exchange rate updates.',
      'Independent currency selector per workspace section; in Stock Market applied strictly to Total Portfolio Equity, Holdings Market Value, and Available Cash.',
      'Multi-currency Cash Balance modal with instant conversion to the selected portfolio currency.',
      'Exchange Explorer search to list and scan all stocks in the selected market.',
      'Dedicated Purchased Stocks Recommendations engine saving buy prices and generating indicator-based candidate decisions.',
    ],
  },
  {
    version: 'v2.3.0',
    date: '2026-11-12',
    titleAr: 'تطوير فاحص الأسعار الفعلي وجدول بيانات الأيام السابقة للأسهم (OHLCV)',
    titleEn: 'Live Market Proxy Scanner & Previous Days Historical OHLCV Table',
    highlightsAr: [
      'ربط مباشر لفحص أسعار الأسهم الفعلية في السوق السعودي والمصري والأمريكي والإماراتي.',
      'جلب وعرض جدول كامل لبيانات وأسعار الأيام السابقة (الافتتاح، الأعلى، الأدنى، الإغلاق، التغير، وحجم التداول).',
    ],
    highlightsEn: [
      'Direct edge proxy for live stock prices across Tadawul, EGX, US, and UAE markets.',
      'Full historical daily OHLCV table and chart dates for previous trading sessions.',
    ],
  },
  {
    version: 'v2.2.0',
    date: '2026-11-11',
    titleAr: 'إطلاق قسم تحليل البورصة المتكامل والحفظ الداخلي الكامل 100%',
    titleEn: 'Integrated Stock Market Hub & 100% Local Privacy Architecture',
    highlightsAr: [
      'بداية المنصة فارغة تماماً بدون بيانات محاكاة مع حفظ داخلي كامل على جهاز المستخدم.',
      'إدارة المحفظة والخطط المحتملة والرأي الشخصي وإخلاء المسؤولية القانوني.',
    ],
    highlightsEn: [
      'Zero mock data on startup with 100% client-side local storage privacy.',
      'Portfolio tracker, trade plan builder, personal opinions, and legal disclaimer.',
    ],
  },
];
