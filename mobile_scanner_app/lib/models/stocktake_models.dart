double roundQty(num val) {
  return (val.toDouble() * 1000).roundToDouble() / 1000.0;
}

String fmtQty(num val) {
  final r = roundQty(val);
  if (r == r.roundToDouble()) return r.toInt().toString();
  return r.toStringAsFixed(2).replaceFirst(RegExp(r'\.?0+$'), '');
}

class CatalogProduct {
  final String key;
  final String name;
  final String code;
  final String barcode;
  final String gtin;
  final List<String> extraBarcodes;
  final String category;
  final double salePrice;
  final double costPrice;
  final double systemStock;
  final bool isUnknown;

  const CatalogProduct({
    required this.key,
    required this.name,
    required this.code,
    required this.barcode,
    this.gtin = '',
    this.extraBarcodes = const [],
    this.category = 'عام',
    this.salePrice = 0,
    this.costPrice = 0,
    this.systemStock = 0,
    this.isUnknown = false,
  });

  factory CatalogProduct.fromCompactJson(Map<String, dynamic> j) {
    final rawExtras = j['e'];
    final extras = rawExtras is List
        ? rawExtras.map((x) => x.toString()).where((x) => x.isNotEmpty).toList()
        : <String>[];
    return CatalogProduct(
      key: (j['k'] ?? '').toString(),
      name: (j['n'] ?? '').toString(),
      code: (j['c'] ?? '').toString(),
      barcode: (j['b'] ?? '').toString(),
      gtin: (j['g'] ?? '').toString(),
      extraBarcodes: extras,
      category: (j['cat'] ?? 'عام').toString(),
      salePrice: (j['sp'] as num?)?.toDouble() ?? 0,
      costPrice: (j['cp'] as num?)?.toDouble() ?? 0,
      systemStock: (j['st'] as num?)?.toDouble() ?? 0,
      isUnknown: j['u'] == true,
    );
  }
}

class StocktakeSection {
  final String id;
  final String name;

  const StocktakeSection({required this.id, required this.name});

  factory StocktakeSection.fromJson(Map<String, dynamic> j) {
    return StocktakeSection(
      id: (j['id'] ?? '').toString(),
      name: (j['name'] ?? '').toString(),
    );
  }
}

class ProductRecord {
  final Map<String, double> sectionCounts;
  final Map<String, bool> lockedSections;
  final bool locked;

  ProductRecord({
    required this.sectionCounts,
    required this.lockedSections,
    this.locked = false,
  });

  factory ProductRecord.empty() => ProductRecord(
        sectionCounts: <String, double>{},
        lockedSections: <String, bool>{},
        locked: false,
      );

  factory ProductRecord.fromCompactJson(Map<String, dynamic> j) {
    final sc = <String, double>{};
    final rawSc = j['sc'];
    if (rawSc is Map) {
      rawSc.forEach((k, v) {
        if (v is num) sc[k.toString()] = roundQty(v);
      });
    }
    final ls = <String, bool>{};
    final rawLs = j['ls'];
    if (rawLs is Map) {
      rawLs.forEach((k, v) {
        if (v == true) ls[k.toString()] = true;
      });
    }
    return ProductRecord(
      sectionCounts: sc,
      lockedSections: ls,
      locked: j['lk'] == true,
    );
  }

  double sectionQty(String sectionId) => roundQty(sectionCounts[sectionId] ?? 0);

  double get totalCountedQty {
    double sum = 0;
    for (final v in sectionCounts.values) {
      sum += v;
    }
    return roundQty(sum);
  }

  bool isSectionLocked(String sectionId) =>
      locked || lockedSections[sectionId] == true;
}

class ServerConfig {
  final String host;
  final int port;
  final String token;
  final String deviceId;
  final String deviceName;

  const ServerConfig({
    required this.host,
    required this.port,
    required this.token,
    required this.deviceId,
    required this.deviceName,
  });

  String get baseUrl => 'http://$host:$port';
}

class StocktakeSessionBootstrap {
  final String sessionId;
  final String title;
  final String branchName;
  final String currencyCode;
  final bool blindCount;
  final int catalogVersion;
  final int stateVersion;
  final List<StocktakeSection> sections;
  final List<CatalogProduct> products;
  final Map<String, ProductRecord> records;

  const StocktakeSessionBootstrap({
    required this.sessionId,
    required this.title,
    required this.branchName,
    required this.currencyCode,
    required this.blindCount,
    required this.catalogVersion,
    required this.stateVersion,
    required this.sections,
    required this.products,
    required this.records,
  });
}

class PendingCommit {
  final String eventId;
  final String? productKey;
  final String rawCode;
  final String parsedCode;
  final String sectionId;
  final String sectionName;
  final String mode;
  final double qty;
  final bool lock;
  final bool unlockFirst;
  final String? customName;
  final int createdAt;

  const PendingCommit({
    required this.eventId,
    this.productKey,
    required this.rawCode,
    required this.parsedCode,
    required this.sectionId,
    required this.sectionName,
    required this.mode,
    required this.qty,
    required this.lock,
    this.unlockFirst = false,
    this.customName,
    required this.createdAt,
  });

  Map<String, dynamic> toJson(ServerConfig cfg) => {
        'token': cfg.token,
        'deviceId': cfg.deviceId,
        'deviceName': cfg.deviceName,
        'eventId': eventId,
        if (productKey != null) 'productKey': productKey,
        'rawCode': rawCode,
        'parsedCode': parsedCode,
        'sectionId': sectionId,
        'sectionName': sectionName,
        'mode': mode,
        'qty': qty,
        'lock': lock,
        'unlockFirst': unlockFirst,
        if (customName != null) 'customName': customName,
      };

  Map<String, dynamic> toStorageJson() => {
        'eventId': eventId,
        'productKey': productKey,
        'rawCode': rawCode,
        'parsedCode': parsedCode,
        'sectionId': sectionId,
        'sectionName': sectionName,
        'mode': mode,
        'qty': qty,
        'lock': lock,
        'unlockFirst': unlockFirst,
        'customName': customName,
        'createdAt': createdAt,
      };

  factory PendingCommit.fromStorageJson(Map<String, dynamic> j) => PendingCommit(
        eventId: (j['eventId'] ?? '').toString(),
        productKey: j['productKey']?.toString(),
        rawCode: (j['rawCode'] ?? '').toString(),
        parsedCode: (j['parsedCode'] ?? '').toString(),
        sectionId: (j['sectionId'] ?? '').toString(),
        sectionName: (j['sectionName'] ?? '').toString(),
        mode: (j['mode'] ?? 'set').toString(),
        qty: (j['qty'] as num?)?.toDouble() ?? 0,
        lock: j['lock'] == true,
        unlockFirst: j['unlockFirst'] == true,
        customName: j['customName']?.toString(),
        createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
      );
}

class ScanHistoryEntry {
  final String id;
  final String productName;
  final String parsedCode;
  final String sectionName;
  final double sectionQty;
  final double totalQty;
  final bool locked;
  final bool synced;
  final DateTime timestamp;

  ScanHistoryEntry({
    required this.id,
    required this.productName,
    required this.parsedCode,
    required this.sectionName,
    required this.sectionQty,
    required this.totalQty,
    required this.locked,
    required this.synced,
    required this.timestamp,
  });
}
