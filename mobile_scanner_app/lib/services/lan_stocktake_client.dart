import 'dart:async';
import 'dart:convert';
import 'dart:io';

import '../models/stocktake_models.dart';

class LanHubException implements Exception {
  final String message;
  final bool revoked;
  final int statusCode;

  LanHubException(this.message, {this.revoked = false, this.statusCode = 0});

  @override
  String toString() => message;
}

class LanStocktakeClient {
  final ServerConfig config;
  late final HttpClient _http;

  LanStocktakeClient(this.config) {
    _http = HttpClient()
      ..connectionTimeout = const Duration(seconds: 3)
      ..idleTimeout = const Duration(seconds: 15);
  }

  void dispose() {
    _http.close(force: true);
  }

  Future<Map<String, dynamic>> _getJson(
    String path, [
    Map<String, String>? query,
    Duration timeout = const Duration(seconds: 4),
  ]) async {
    final uri = Uri.parse('${config.baseUrl}$path').replace(
      queryParameters: query == null || query.isEmpty ? null : query,
    );
    try {
      final req = await _http.getUrl(uri).timeout(timeout);
      req.headers.set(HttpHeaders.acceptHeader, 'application/json');
      final res = await req.close().timeout(timeout);
      final body = await res.transform(utf8.decoder).join().timeout(timeout);
      final decoded = jsonDecode(body) as Map<String, dynamic>;
      if (res.statusCode >= 400 || decoded['ok'] == false) {
        throw LanHubException(
          decoded['error']?.toString() ?? 'خطأ من السيرفر (${res.statusCode})',
          revoked: decoded['revoked'] == true || res.statusCode == 403,
          statusCode: res.statusCode,
        );
      }
      return decoded;
    } on LanHubException {
      rethrow;
    } on SocketException catch (e) {
      throw LanHubException('تعذر الوصول للسيرفر (${e.message})');
    } on TimeoutException {
      throw LanHubException('انتهت مهلة الاتصال بالواي فاي');
    } catch (e) {
      throw LanHubException('خطأ اتصال: $e');
    }
  }

  Future<Map<String, dynamic>> _postJson(
    String path,
    Map<String, dynamic> payload, [
    Duration timeout = const Duration(seconds: 4),
  ]) async {
    final uri = Uri.parse('${config.baseUrl}$path');
    try {
      final req = await _http.postUrl(uri).timeout(timeout);
      req.headers.contentType = ContentType.json;
      final bytes = utf8.encode(jsonEncode(payload));
      req.contentLength = bytes.length;
      req.add(bytes);
      final res = await req.close().timeout(timeout);
      final body = await res.transform(utf8.decoder).join().timeout(timeout);
      final decoded = jsonDecode(body) as Map<String, dynamic>;
      if (res.statusCode >= 400 || decoded['ok'] == false) {
        throw LanHubException(
          decoded['error']?.toString() ?? 'خطأ من السيرفر (${res.statusCode})',
          revoked: decoded['revoked'] == true || res.statusCode == 403,
          statusCode: res.statusCode,
        );
      }
      return decoded;
    } on LanHubException {
      rethrow;
    } on SocketException catch (e) {
      throw LanHubException('تعذر الوصول للسيرفر (${e.message})');
    } on TimeoutException {
      throw LanHubException('انتهت مهلة الاتصال بالواي فاي');
    } catch (e) {
      throw LanHubException('خطأ اتصال: $e');
    }
  }

  Future<Map<String, dynamic>> ping() {
    return _getJson('/api/stocktake/ping', null, const Duration(seconds: 3));
  }

  Future<StocktakeSessionBootstrap> bootstrap({
    String sectionId = '',
    String sectionName = '',
  }) async {
    final res = await _getJson(
      '/api/stocktake/bootstrap',
      {
        'token': config.token,
        'deviceId': config.deviceId,
        'deviceName': config.deviceName,
        if (sectionId.isNotEmpty) 'sectionId': sectionId,
        if (sectionName.isNotEmpty) 'sectionName': sectionName,
      },
      const Duration(seconds: 12),
    );

    final sections = (res['sections'] as List? ?? const [])
        .whereType<Map>()
        .map((m) => StocktakeSection.fromJson(Map<String, dynamic>.from(m)))
        .toList();

    final products = (res['products'] as List? ?? const [])
        .whereType<Map>()
        .map((m) => CatalogProduct.fromCompactJson(Map<String, dynamic>.from(m)))
        .toList();

    final records = <String, ProductRecord>{};
    final rawRecs = res['records'];
    if (rawRecs is Map) {
      rawRecs.forEach((k, v) {
        if (v is Map) {
          records[k.toString()] =
              ProductRecord.fromCompactJson(Map<String, dynamic>.from(v));
        }
      });
    }

    return StocktakeSessionBootstrap(
      sessionId: (res['sessionId'] ?? '').toString(),
      title: (res['title'] ?? 'PharPlus Stocktake').toString(),
      branchName: (res['branchName'] ?? '').toString(),
      currencyCode: (res['currencyCode'] ?? 'SAR').toString(),
      blindCount: res['blindCount'] == true,
      catalogVersion: (res['catalogVersion'] as num?)?.toInt() ?? 0,
      stateVersion: (res['stateVersion'] as num?)?.toInt() ?? 0,
      sections: sections,
      products: products,
      records: records,
    );
  }

  Future<Map<String, dynamic>> pollState({
    required int sinceVersion,
    required String sectionId,
    required String sectionName,
  }) {
    return _getJson(
      '/api/stocktake/state',
      {
        'token': config.token,
        'sinceVersion': sinceVersion.toString(),
        'deviceId': config.deviceId,
        'deviceName': config.deviceName,
        'sectionId': sectionId,
        'sectionName': sectionName,
      },
      const Duration(seconds: 3),
    );
  }

  Future<Map<String, dynamic>> commitCount(PendingCommit item) {
    return _postJson('/api/stocktake/commit', item.toJson(config));
  }

  Future<StocktakeSection> createSection(String name) async {
    final res = await _postJson('/api/stocktake/create-section', {
      'token': config.token,
      'deviceId': config.deviceId,
      'deviceName': config.deviceName,
      'name': name.trim(),
    });
    final secMap = Map<String, dynamic>.from(res['section'] as Map);
    return StocktakeSection.fromJson(secMap);
  }

  Future<Map<String, dynamic>?> requestJulebLookup({
    required String rawCode,
    required String parsedCode,
    required String sectionId,
  }) async {
    final reqId = 'lk_${DateTime.now().millisecondsSinceEpoch}';
    await _postJson('/api/stocktake/lookup-request', {
      'token': config.token,
      'requestId': reqId,
      'rawCode': rawCode,
      'parsedCode': parsedCode,
      'sectionId': sectionId,
    });

    for (var i = 0; i < 14; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 280));
      final r = await _getJson('/api/stocktake/lookup-result', {'requestId': reqId});
      if (r['ready'] == true && r['result'] is Map) {
        return Map<String, dynamic>.from(r['result'] as Map);
      }
    }
    return null;
  }
}
