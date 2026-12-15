import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

enum AppLang { ar, en, bn }

extension AppLangExt on AppLang {
  String get code {
    switch (this) {
      case AppLang.ar:
        return 'ar';
      case AppLang.en:
        return 'en';
      case AppLang.bn:
        return 'bn';
    }
  }

  String get nativeName {
    switch (this) {
      case AppLang.ar:
        return 'العربية';
      case AppLang.en:
        return 'English';
      case AppLang.bn:
        return 'বাংলা';
    }
  }

  TextDirection get textDirection =>
      this == AppLang.ar ? TextDirection.rtl : TextDirection.ltr;

  static AppLang fromCode(String? code) {
    switch (code) {
      case 'en':
        return AppLang.en;
      case 'bn':
        return AppLang.bn;
      case 'ar':
      default:
        return AppLang.ar;
    }
  }
}

class AppLangController extends ValueNotifier<AppLang> {
  static const _prefKey = 'pharplus_app_lang';

  AppLangController([super.initial = AppLang.ar]);

  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString(_prefKey);
      if (saved != null) {
        value = AppLangExt.fromCode(saved);
      }
    } catch (_) {}
  }

  Future<void> setLang(AppLang lang) async {
    if (value == lang) return;
    value = lang;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefKey, lang.code);
    } catch (_) {}
  }
}

class AppStrings {
  final AppLang lang;
  const AppStrings(this.lang);

  String _pick(String ar, String en, String bn) {
    switch (lang) {
      case AppLang.ar:
        return ar;
      case AppLang.en:
        return en;
      case AppLang.bn:
        return bn;
    }
  }

  // Connect Screen
  String get appSubtitle => _pick(
        'ماسح الجرد الصيدلي السريع على الواي فاي (GS1 + ML Kit)',
        'Fast Wi-Fi Pharmacy Stocktake Scanner (GS1 + ML Kit)',
        'দ্রুত ওয়াই-ফাই ফার্মেসি স্টকটেক স্ক্যানার (GS1 + ML Kit)',
      );

  String get scanPairingQrBtn => _pick(
        'مسح QR الربط من شاشة الكمبيوتر',
        'Scan Pairing QR from PC Screen',
        'পিসি স্ক্রিন থেকে পেয়ারিং QR স্ক্যান করুন',
      );

  String get orDirectConnect => _pick(
        'أو بيانات الاتصال المباشر:',
        'Or direct connection details:',
        'অথবা সরাসরি সংযোগের তথ্য দিন:',
      );

  String get defaultDeviceName => _pick(
        'هاتف الصيدلي',
        'Pharmacist Phone',
        'ফার্মাসিস্টের ফোন',
      );

  String get fallbackDeviceName => _pick(
        'هاتف أندرويد',
        'Android Phone',
        'অ্যান্ড্রয়েড ফোন',
      );

  String get deviceNameLabel => _pick(
        'اسم الهاتف / الصيدلي',
        'Phone / Pharmacist Name',
        'ফোন / ফার্মাসিস্টের নাম',
      );

  String get pcIpLabel => _pick(
        'IP الكمبيوتر',
        'PC IP Address',
        'পিসি আইপি ঠিকানা',
      );

  String get portLabel => _pick('المنفذ', 'Port', 'পোর্ট');

  String get tokenLabel => _pick(
        'كود الجلسة (Token)',
        'Session Code (Token)',
        'সেশন কোড (টোকেন)',
      );

  String get connectNowBtn => _pick(
        'اتصال بالكمبيوتر الآن',
        'Connect to PC Now',
        'এখনই পিসিতে সংযুক্ত হন',
      );

  String get missingHostError => _pick(
        'أدخل عنوان IP أو امسح كود QR من الكمبيوتر.',
        'Enter PC IP address or scan the QR code from PC.',
        'পিসির আইপি লিখুন অথবা পিসি থেকে QR কোড স্ক্যান করুন।',
      );

  String get invalidQrError => _pick(
        'رمز QR غير صالح للربط. امسح رمز QR من تبويب «ربط الهاتف» على الكمبيوتر.',
        'Invalid pairing QR code. Scan the QR from the "Phones" tab on PC.',
        'অবৈধ পেয়ারিং QR কোড। পিসির "Phones" ট্যাব থেকে QR স্ক্যান করুন।',
      );

  String get pointCameraQr => _pick(
        'وجّه الكاميرا على QR الربط',
        'Point camera at the pairing QR code',
        'ক্যামেরাটি পেয়ারিং QR কোডের দিকে ধরুন',
      );

  // Scanner Screen
  String get defaultShelfName => _pick('رف 1', 'Shelf 1', 'তাক ১');

  String wifiOnlineStatus(String branchName, int count) => _pick(
        'متصل Wi-Fi • $branchName ($count صنف)',
        'Wi-Fi Connected • $branchName ($count SKUs)',
        'ওয়াই-ফাই যুক্ত • $branchName ($countটি পণ্য)',
      );

  String get wifiReconnecting => _pick(
        'إعادة الاتصال بالواي فاي...',
        'Reconnecting Wi-Fi...',
        'ওয়াই-ফাই পুনরায় সংযোগ হচ্ছে...',
      );

  String pendingCountLabel(int n) => _pick(
        '$n معلق',
        '$n pending',
        '$n অপেক্ষমাণ',
      );

  String get refreshCatalogTooltip => _pick(
        'تحديث الكتالوج',
        'Refresh Catalog',
        'ক্যাটালগ রিফ্রেশ করুন',
      );

  String get changeLanguageTooltip => _pick(
        'تغيير اللغة',
        'Change Language',
        'ভাষা পরিবর্তন করুন',
      );

  String get shelfLabel => _pick('الرف:', 'Shelf:', 'তাক:');

  String get newShelfBtn => _pick('رف جديد', 'New Shelf', 'নতুন তাক');

  String get addShelfDialogTitle => _pick(
        'إضافة رف / قسم جديد',
        'Add New Shelf / Section',
        'নতুন তাক / সেকশন যোগ করুন',
      );

  String get shelfNameHint => _pick(
        'اسم الرف (مثال: رف 5 - أطفال)',
        'Shelf name (e.g. Shelf 5 - Pediatrics)',
        'তাকের নাম (যেমন: তাক ৫ - শিশু)',
      );

  String get cancelBtn => _pick('إلغاء', 'Cancel', 'বাতিল');
  String get addBtn => _pick('إضافة', 'Add', 'যোগ করুন');
  String get okBtn => _pick('حسناً', 'OK', 'ঠিক আছে');

  String addShelfError(Object e) => _pick(
        'تعذر إضافة الرف: $e',
        'Failed to add shelf: $e',
        'তাক যোগ করা যায়নি: $e',
      );

  String get disconnectedTitle => _pick(
        'تم فصل الهاتف',
        'Phone Disconnected',
        'ফোন বিচ্ছিন্ন হয়েছে',
      );

  String get disconnectedBody => _pick(
        'تم فصل هذا الجهاز من الكمبيوتر.',
        'This device was disconnected by the PC.',
        'পিসি থেকে এই ডিভাইসটি বিচ্ছিন্ন করা হয়েছে।',
      );

  String get sessionEndedTitle => _pick(
        'انتهى الجرد',
        'Stocktake Ended',
        'স্টকটেক শেষ হয়েছে',
      );

  String get sessionEndedBody => _pick(
        'تم إنهاء أو أرشفة جلسة الجرد على الكمبيوتر.',
        'This stocktake session was ended or archived on the PC.',
        'পিসিতে এই স্টকটেক সেশনটি শেষ বা আর্কাইভ করা হয়েছে।',
      );

  String get searchHint => _pick(
        'ابحث باسم الصنف أو الباركود...',
        'Search item name or barcode...',
        'পণ্যের নাম বা বারকোড দিয়ে খুঁজুন...',
      );

  String searchItemSubtitle(String code, String secQty, String totQty) => _pick(
        '$code • بالرف: $secQty • الكل: $totQty',
        '$code • Shelf: $secQty • Total: $totQty',
        '$code • তাকে: $secQty • মোট: $totQty',
      );

  String get emptyHistoryPrompt => _pick(
        'امسح باركود الدواء بالكاميرا لفتح نافذة العدد فوراً',
        'Scan medicine barcode with camera to enter quantity',
        'পরিমাণ লিখতে ক্যামেরা দিয়ে ওষুধের বারকোড স্ক্যান করুন',
      );

  String historySubtitle(String secName, String secQty, String totQty) => _pick(
        '$secName • بالرف: $secQty • الكل: $totQty',
        '$secName • Shelf: $secQty • Total: $totQty',
        '$secName • তাকে: $secQty • মোট: $totQty',
      );

  String unknownItemLabel(String parsedCode) => _pick(
        'صنف غير معرّف ($parsedCode)',
        'Unknown Item ($parsedCode)',
        'অজানা পণ্য ($parsedCode)',
      );

  // Quantity Sheet
  String shelfTag(String name) => _pick('الرف: $name', 'Shelf: $name', 'তাক: $name');

  String get notInCatalogBadge => _pick(
        'غير موجود بالكتالوج',
        'Not in Catalog',
        'ক্যাটালগে নেই',
      );

  String get newUnknownItemTitle => _pick(
        'صنف جديد غير معرّف',
        'New Unknown Item',
        'নতুন অজানা পণ্য',
      );

  String barcodeCategorySubtitle(String code, String? cat) => _pick(
        'الباركود: $code${cat != null ? ' • $cat' : ''}',
        'Barcode: $code${cat != null ? ' • $cat' : ''}',
        'বারকোড: $code${cat != null ? ' • $cat' : ''}',
      );

  String get customItemNameLabel => _pick(
        'اسم الصنف غير المعرّف',
        'Unknown Item Name',
        'অজানা পণ্যের নাম',
      );

  String get searchingJuleb => _pick(
        'جاري البحث في جوليب...',
        'Searching Juleb...',
        'জুলেবে খোঁজা হচ্ছে...',
      );

  String get searchJulebViaPc => _pick(
        'بحث في جوليب عبر الكمبيوتر',
        'Search Juleb via PC',
        'পিসির মাধ্যমে জুলেবে খুঁজুন',
      );

  String get julebFoundSuccess => _pick(
        'تم جلب بيانات الصنف من جوليب بنجاح',
        'Product loaded from Juleb successfully',
        'জুলেব থেকে পণ্যের তথ্য সফলভাবে পাওয়া গেছে',
      );

  String get julebNotFound => _pick(
        'غير موجود في جوليب — يمكنك تسجيله كصنف غير معرّف',
        'Not found in Juleb — you can register it as unknown',
        'জুলেবে পাওয়া যায়নি — অজানা পণ্য হিসেবে যোগ করতে পারেন',
      );

  String julebLookupFailed(Object e) => _pick(
        'تعذر البحث في جوليب ($e)',
        'Juleb lookup failed ($e)',
        'জুলেবে খোঁজা ব্যর্থ হয়েছে ($e)',
      );

  String get shelfCountedStat => _pick('المعدود بالرف', 'In Shelf', 'তাকে গণনা');
  String get otherShelvesStat => _pick('باقي الأرفف', 'Other Shelves', 'অন্য তাক');
  String get systemStockStat => _pick('رصيد جوليب', 'System Stock', 'সিস্টেম স্টক');

  String otherShelvesDetail(String summary) => _pick(
        'تفصيل الأرفف الأخرى: $summary',
        'Other shelves: $summary',
        'অন্য তাকের বিবরণ: $summary',
      );

  String get lockedInShelfWarning => _pick(
        'الصنف مثبّت في هذا الرف',
        'Item is locked in this shelf',
        'এই তাকে পণ্যটি লক করা আছে',
      );

  String get unlockSwitchLabel => _pick('فك التثبيت', 'Unlock', 'আনলক');

  String get modeSetLabel => _pick('تعيين العدد (=)', 'Set Qty (=)', 'পরিমাণ নির্ধারণ (=)');
  String get modeAddLabel => _pick('إضافة للكمية (+)', 'Add Qty (+)', 'যোগ করুন (+)');

  String get addedQtyFieldLabel => _pick(
        'الكمية المضافة (+)',
        'Quantity to Add (+)',
        'যোগ করার পরিমাণ (+)',
      );

  String get totalShelfQtyFieldLabel => _pick(
        'العدد الإجمالي بالرف',
        'Total Quantity in Shelf',
        'তাকে মোট পরিমাণ',
      );

  String projectedGrandTotal(String qty) => _pick(
        'الإجمالي بكل الأرفف بعد الحفظ: $qty',
        'Total across all shelves: $qty',
        'সব তাকে মোট পরিমাণ: $qty',
      );

  String get diffExact => _pick('مطابق', 'Exact', 'সঠিক');
  String diffSurplus(String q) => _pick('+$q زيادة', '+$q Surplus', '+$q অতিরিক্ত');
  String diffShortage(String q) => _pick('$q نقص', '$q Shortage', '$q ঘাটতি');

  String get autoLockSwitch => _pick(
        'تثبيت الكمية في هذا الرف تلقائياً',
        'Auto-lock quantity in this shelf',
        'এই তাকে পরিমাণ স্বয়ংক্রিয়ভাবে লক করুন',
      );

  String get saveAndLockBtn => _pick('حفظ وتثبيت الكمية', 'Save & Lock', 'সংরক্ষণ ও লক');
  String get saveBtn => _pick('حفظ الكمية', 'Save Quantity', 'পরিমাণ সংরক্ষণ');

  // Network error localization
  String serverErrorStatus(int code) => _pick(
        'خطأ من السيرفر ($code)',
        'Server error ($code)',
        'সার্ভার ত্রুটি ($code)',
      );

  String unreachableServer(String msg) => _pick(
        'تعذر الوصول للسيرفر ($msg)',
        'Cannot reach server ($msg)',
        'সার্ভারে পৌঁছানো যায়নি ($msg)',
      );

  String get wifiTimeout => _pick(
        'انتهت مهلة الاتصال بالواي فاي',
        'Wi-Fi connection timed out',
        'ওয়াই-ফাই সংযোগের সময় শেষ',
      );

  String connectionError(Object e) => _pick(
        'خطأ اتصال: $e',
        'Connection error: $e',
        'সংযোগ ত্রুটি: $e',
      );
}
