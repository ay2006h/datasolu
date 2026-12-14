import { StocktakeCatalogProduct } from '../types';

const AR_TO_US: Record<string, string> = {
  ض: 'q', ص: 'w', ث: 'e', ق: 'r', ف: 't', غ: 'y', ع: 'u', ه: 'i',
  خ: 'o', ح: 'p', ج: '[', د: ']', ش: 'a', س: 's', ي: 'd', ب: 'f',
  ل: 'g', ا: 'h', ت: 'j', ن: 'k', م: 'l', ك: ';', ط: "'", ئ: 'z',
  ء: 'x', ؤ: 'c', ر: 'v', لا: 'b', ى: 'n', ة: 'm', و: ',', ز: '.',
  ظ: '/', ذ: '`',
  'َ': 'Q', 'ً': 'W', 'ُ': 'E', 'ٌ': 'R', 'لإ': 'T', 'إ': 'Y', '‘': 'U', '÷': 'I',
  '×': 'O', '؛': 'P', '<': '{', '>': '}', 'ِ': 'A', 'ٍ': 'S', ']': 'D', '[': 'F',
  'لأ': 'G', 'أ': 'H', 'ـ': 'J', '،': 'K', '/': 'L', '~': 'Z', 'ْ': 'X', '}': 'C',
  '{': 'V', 'لآ': 'B', 'آ': 'N', '’': 'M', '؟': '?', 'ّ': '~',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF؛،؟]/;

/**
 * Translates Windows Arabic-101 keyboard characters and Arabic-Indic digits back to ASCII
 * when a USB barcode scanner fires while the OS input language is Arabic.
 */
export function translateArabicBarcodeText(raw: string): string {
  const s = String(raw || '');
  if (!ARABIC_RE.test(s)) return s;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (AR_TO_US[two] !== undefined) {
      out += AR_TO_US[two];
      i += 1;
      continue;
    }
    const ch = s[i];
    out += AR_TO_US[ch] !== undefined ? AR_TO_US[ch] : ch;
  }
  return out;
}

export interface ParsedScanResult {
  raw: string;
  /** Extracted GTIN (if GS1) or cleaned barcode/SKU code */
  code: string;
  isGs1: boolean;
}

/**
 * Parses GS1 barcodes (DataMatrix, GS1-128, Digital Link URL, parenthesized or raw AI-01)
 * and extracts the GTIN only (ignoring expiry/batch/serial), or returns the cleaned regular barcode.
 */
export function extractGtinFromScan(rawInput: string): ParsedScanResult {
  const raw = String(rawInput || '').trim();
  if (!raw) return { raw: '', code: '', isGs1: false };

  let clean = translateArabicBarcodeText(raw).trim();
  // Strip AIM Symbology Identifiers (]d2, ]Q3, ]C1, ]e0, etc.)
  clean = clean.replace(/^\][A-Za-z][0-9A-Za-z]/, '');
  // Normalize FNC1 / GS control markers
  clean = clean.replace(/(\u001d|\x1d|\x1e|<GS>|\{GS\}|<FNC1>|\[FNC1\]|\^\])/gi, '\u001d');
  clean = clean.replace(/^\u001d+/, '').trim();

  // 1. GS1 Digital Link URL (e.g. https://id.gs1.org/01/06281086001234/... or ?gtin=...)
  if (/https?:\/\/|\?/i.test(clean)) {
    const urlPathMatch = clean.match(/\/01\/(\d{8,14})(?:[/?#]|$)/i);
    if (urlPathMatch) {
      return { raw, code: urlPathMatch[1], isGs1: true };
    }
    const urlQueryMatch = clean.match(/(?:[?&]|gtin[=/])(\d{8,14})/i);
    if (urlQueryMatch) {
      return { raw, code: urlQueryMatch[1], isGs1: true };
    }
  }

  // 2. Parenthesized GS1: (01)06281086001234(17)...(10)...
  if (clean.includes('(01)') || /\(\d{2,4}\)/.test(clean)) {
    const mGtin = clean.match(/\(01\)(\d{8,14})/);
    if (mGtin) {
      return { raw, code: mGtin[1], isGs1: true };
    }
  }

  // 3. Unparenthesized GS1 starting with AI 01 + 14-digit GTIN (typical pharmaceutical DataMatrix)
  const unparen = clean.replace(/[\u001d()"'\s]/g, '');
  if (/^01\d{14}/.test(unparen) && unparen.length >= 16) {
    const gtin = unparen.slice(2, 16);
    return { raw, code: gtin, isGs1: true };
  }

  // 4. Regular barcode / SKU code
  const normalizedRegular = clean.replace(/\u001d/g, '').trim();
  return {
    raw,
    code: normalizedRegular,
    isGs1: false,
  };
}

/**
 * Generates normalized lookup keys for fast O(1) barcode/GTIN/SKU matching
 * including EAN-13 <-> GTIN-14 leading zero equivalence.
 */
export function buildBarcodeLookupKeys(code: string | null | undefined): string[] {
  const raw = String(code || '').trim();
  if (!raw) return [];
  const translated = translateArabicBarcodeText(raw).trim();
  const keys = new Set<string>();

  const add = (val: string) => {
    const v = val.trim();
    if (!v) return;
    keys.add(v.toLowerCase());
  };

  add(translated);

  const digits = translated.replace(/\D/g, '');
  if (digits.length >= 6 && digits === translated.replace(/[\s-]/g, '')) {
    add(digits);
    if (digits.length === 13) add(`0${digits}`);
    if (digits.length === 14 && digits.startsWith('0')) add(digits.slice(1));
    if (digits.length === 12) {
      add(`0${digits}`);
      add(`00${digits}`);
    }
    const stripped = digits.replace(/^0+/, '');
    if (stripped.length >= 6) add(stripped);
  }

  return Array.from(keys);
}

/**
 * Builds an O(1) lookup index from all barcodes, GTINs, extraBarcodes, and internal SKU codes.
 */
export function buildCatalogBarcodeIndex(
  products: Pick<StocktakeCatalogProduct, 'key' | 'code' | 'barcode' | 'gtin' | 'extraBarcodes'>[]
): Map<string, string> {
  const map = new Map<string, string>();
  const register = (rawCode: string | undefined, productKey: string) => {
    if (!rawCode) return;
    const keys = buildBarcodeLookupKeys(rawCode);
    for (const k of keys) {
      if (!map.has(k)) {
        map.set(k, productKey);
      }
    }
  };

  for (const p of products) {
    register(p.gtin, p.key);
    register(p.barcode, p.key);
    if (Array.isArray(p.extraBarcodes)) {
      for (const ex of p.extraBarcodes) register(ex, p.key);
    }
    register(p.code, p.key);
  }
  return map;
}

export function matchCodeInBarcodeIndex(
  rawOrParsedCode: string,
  index: Map<string, string>
): { productKey: string | null; parsed: ParsedScanResult } {
  const parsed = extractGtinFromScan(rawOrParsedCode);
  const candidateKeys = [
    ...buildBarcodeLookupKeys(parsed.code),
    ...buildBarcodeLookupKeys(parsed.raw),
  ];
  for (const k of candidateKeys) {
    const hit = index.get(k);
    if (hit) return { productKey: hit, parsed };
  }
  return { productKey: null, parsed };
}
