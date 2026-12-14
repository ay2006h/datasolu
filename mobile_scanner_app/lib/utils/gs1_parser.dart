import '../models/stocktake_models.dart';

class ParsedScanResult {
  final String raw;
  final String code;
  final bool isGs1;

  const ParsedScanResult({
    required this.raw,
    required this.code,
    required this.isGs1,
  });
}

class BarcodeMatchResult {
  final String? productKey;
  final ParsedScanResult parsed;

  const BarcodeMatchResult({
    required this.productKey,
    required this.parsed,
  });
}

/// Extracts GTIN from GS1 strings (DataMatrix, GS1-128, Digital Link URL,
/// parenthesized (01)... or raw AI-01 + 14 digits) or cleans regular barcodes.
ParsedScanResult extractGtinFromScan(String rawInput) {
  final raw = rawInput.trim();
  if (raw.isEmpty) {
    return const ParsedScanResult(raw: '', code: '', isGs1: false);
  }

  var clean = raw;
  // Strip AIM Symbology Identifiers (]d2, ]Q3, ]C1, ]e0, etc.)
  clean = clean.replaceFirst(RegExp(r'^\][A-Za-z][0-9A-Za-z]'), '');
  // Normalize FNC1 / GS markers to ASCII GS (\u001d)
  clean = clean.replaceAll(
    RegExp(r'(\x1d|\x1e|<GS>|\{GS\}|<FNC1>|\[FNC1\]|\^\])', caseSensitive: false),
    '\u001d',
  );
  clean = clean.replaceFirst(RegExp(r'^\u001d+'), '').trim();

  // 1. GS1 Digital Link URL
  if (RegExp(r'https?://|\?', caseSensitive: false).hasMatch(clean)) {
    final pathMatch = RegExp(r'/01/(\d{8,14})(?:[/?#]|$)').firstMatch(clean);
    if (pathMatch != null) {
      return ParsedScanResult(raw: raw, code: pathMatch.group(1)!, isGs1: true);
    }
    final queryMatch =
        RegExp(r'(?:[?&]|gtin[=/])(\d{8,14})', caseSensitive: false).firstMatch(clean);
    if (queryMatch != null) {
      return ParsedScanResult(raw: raw, code: queryMatch.group(1)!, isGs1: true);
    }
  }

  // 2. Parenthesized GS1: (01)06281086001234(17)...
  if (clean.contains('(01)') || RegExp(r'\(\d{2,4}\)').hasMatch(clean)) {
    final m = RegExp(r'\(01\)(\d{8,14})').firstMatch(clean);
    if (m != null) {
      return ParsedScanResult(raw: raw, code: m.group(1)!, isGs1: true);
    }
  }

  // 3. Unparenthesized GS1 starting with AI 01 + 14-digit GTIN
  final unparen = clean.replaceAll(RegExp(r'[\u001d()"' "'" r'\s]'), '');
  if (RegExp(r'^01\d{14}').hasMatch(unparen) && unparen.length >= 16) {
    final gtin = unparen.substring(2, 16);
    return ParsedScanResult(raw: raw, code: gtin, isGs1: true);
  }

  // 4. Regular barcode / SKU code
  final regular = clean.replaceAll('\u001d', '').trim();
  return ParsedScanResult(raw: raw, code: regular, isGs1: false);
}

List<String> buildBarcodeLookupKeys(String? code) {
  final raw = (code ?? '').trim();
  if (raw.isEmpty) return const [];
  final keys = <String>{};

  void add(String val) {
    final v = val.trim();
    if (v.isNotEmpty) keys.add(v.toLowerCase());
  }

  add(raw);
  final compact = raw.replaceAll(RegExp(r'[\s-]'), '');
  final digits = raw.replaceAll(RegExp(r'\D'), '');
  if (digits.length >= 6 && digits == compact) {
    add(digits);
    if (digits.length == 13) add('0$digits');
    if (digits.length == 14 && digits.startsWith('0')) add(digits.substring(1));
    if (digits.length == 12) {
      add('0$digits');
      add('00$digits');
    }
    final stripped = digits.replaceFirst(RegExp(r'^0+'), '');
    if (stripped.length >= 6) add(stripped);
  }
  return keys.toList();
}

Map<String, String> buildCatalogBarcodeIndex(List<CatalogProduct> products) {
  final map = <String, String>{};
  void register(String? rawCode, String productKey) {
    if (rawCode == null || rawCode.trim().isEmpty) return;
    for (final k in buildBarcodeLookupKeys(rawCode)) {
      map.putIfAbsent(k, () => productKey);
    }
  }

  for (final p in products) {
    register(p.gtin, p.key);
    register(p.barcode, p.key);
    for (final ex in p.extraBarcodes) {
      register(ex, p.key);
    }
    register(p.code, p.key);
  }
  return map;
}

BarcodeMatchResult matchCodeInBarcodeIndex(
  String rawOrParsedCode,
  Map<String, String> index,
) {
  final parsed = extractGtinFromScan(rawOrParsedCode);
  final candidates = <String>[
    ...buildBarcodeLookupKeys(parsed.code),
    ...buildBarcodeLookupKeys(parsed.raw),
  ];
  for (final k in candidates) {
    final hit = index[k];
    if (hit != null) {
      return BarcodeMatchResult(productKey: hit, parsed: parsed);
    }
  }
  return BarcodeMatchResult(productKey: null, parsed: parsed);
}
