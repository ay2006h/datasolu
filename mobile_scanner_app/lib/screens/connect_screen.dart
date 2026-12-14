import 'dart:convert';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/stocktake_models.dart';
import '../services/lan_stocktake_client.dart';
import '../widgets/pharplus_logo.dart';
import 'scanner_screen.dart';

class ConnectScreen extends StatefulWidget {
  const ConnectScreen({super.key});

  @override
  State<ConnectScreen> createState() => _ConnectScreenState();
}

class _ConnectScreenState extends State<ConnectScreen> {
  final _hostCtrl = TextEditingController();
  final _portCtrl = TextEditingController(text: '8085');
  final _tokenCtrl = TextEditingController();
  final _nameCtrl = TextEditingController(text: 'هاتف الصيدلي');

  String _deviceId = '';
  bool _connecting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadSavedPrefs();
  }

  @override
  void dispose() {
    _hostCtrl.dispose();
    _portCtrl.dispose();
    _tokenCtrl.dispose();
    _nameCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadSavedPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    var id = prefs.getString('pharplus_device_id') ?? '';
    if (id.isEmpty) {
      id = 'apk_${DateTime.now().millisecondsSinceEpoch}_${Random().nextInt(9999)}';
      await prefs.setString('pharplus_device_id', id);
    }
    if (!mounted) return;
    setState(() {
      _deviceId = id;
      _hostCtrl.text = prefs.getString('pharplus_host') ?? '';
      _portCtrl.text = (prefs.getInt('pharplus_port') ?? 8085).toString();
      _tokenCtrl.text = prefs.getString('pharplus_token') ?? '';
      _nameCtrl.text = prefs.getString('pharplus_device_name') ?? 'هاتف الصيدلي';
    });
  }

  Future<void> _connectWithCurrentFields() async {
    final host = _hostCtrl.text.trim();
    final port = int.tryParse(_portCtrl.text.trim()) ?? 8085;
    final token = _tokenCtrl.text.trim();
    final deviceName =
        _nameCtrl.text.trim().isEmpty ? 'هاتف أندرويد' : _nameCtrl.text.trim();

    if (host.isEmpty) {
      setState(() => _error = 'أدخل عنوان IP أو امسح كود QR من الكمبيوتر.');
      return;
    }

    setState(() {
      _connecting = true;
      _error = null;
    });

    final cfg = ServerConfig(
      host: host,
      port: port,
      token: token,
      deviceId: _deviceId.isEmpty
          ? 'apk_${DateTime.now().millisecondsSinceEpoch}'
          : _deviceId,
      deviceName: deviceName,
    );

    final client = LanStocktakeClient(cfg);
    try {
      await client.ping();
      final bootstrap = await client.bootstrap();

      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('pharplus_host', host);
      await prefs.setInt('pharplus_port', port);
      await prefs.setString('pharplus_token', token);
      await prefs.setString('pharplus_device_name', deviceName);

      if (!mounted) {
        client.dispose();
        return;
      }
      setState(() => _connecting = false);
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => ScannerScreen(
            config: cfg,
            client: client,
            initialBootstrap: bootstrap,
          ),
        ),
      );
      client.dispose();
    } catch (e) {
      client.dispose();
      if (!mounted) return;
      setState(() {
        _connecting = false;
        _error = e.toString();
      });
    }
  }

  Future<void> _scanPairingQr() async {
    final raw = await showDialog<String>(
      context: context,
      builder: (_) => const _QrPairingDialog(),
    );
    if (raw == null || raw.trim().isEmpty) return;

    try {
      final data = jsonDecode(raw.trim());
      if (data is Map && (data['app'] == 'pharplus' || data['host'] != null)) {
        _hostCtrl.text = (data['host'] ?? '').toString();
        _portCtrl.text = (data['port'] ?? 8085).toString();
        _tokenCtrl.text = (data['token'] ?? '').toString();
        await _connectWithCurrentFields();
        return;
      }
    } catch (_) {
      // Fallback: treat raw text as host:port
    }
    setState(() {
      _error = 'رمز QR غير صالح للربط. امسح رمز QR من تبويب «ربط الهاتف» على الكمبيوتر.';
    });
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: const Color(0xFFF1F5F9),
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Column(
                        children: [
                          const PharPlusLogo(size: 72),
                          const SizedBox(height: 12),
                          const Text(
                            'PharPlus Scanner',
                            style: TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFF0F172A),
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'ماسح الجرد الصيدلي السريع على الواي فاي (GS1 + ML Kit)',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.bold,
                              color: Colors.grey.shade700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 24),

                    FilledButton.icon(
                      onPressed: _connecting ? null : _scanPairingQr,
                      style: FilledButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 16),
                        backgroundColor: const Color(0xFF1D4ED8),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                      ),
                      icon: const Icon(Icons.qr_code_scanner, size: 26),
                      label: const Text(
                        'مسح QR الربط من شاشة الكمبيوتر',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),

                    Card(
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                        side: BorderSide(color: Colors.grey.shade300),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            const Text(
                              'أو بيانات الاتصال المباشر:',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                            const SizedBox(height: 12),
                            TextField(
                              controller: _nameCtrl,
                              decoration: const InputDecoration(
                                labelText: 'اسم الهاتف / الصيدلي',
                                prefixIcon: Icon(Icons.badge_outlined),
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                            ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  flex: 3,
                                  child: TextField(
                                    controller: _hostCtrl,
                                    textDirection: TextDirection.ltr,
                                    keyboardType: TextInputType.url,
                                    decoration: const InputDecoration(
                                      labelText: 'IP الكمبيوتر',
                                      hintText: '192.168.1.10',
                                      border: OutlineInputBorder(),
                                      isDense: true,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  flex: 1,
                                  child: TextField(
                                    controller: _portCtrl,
                                    textDirection: TextDirection.ltr,
                                    keyboardType: TextInputType.number,
                                    decoration: const InputDecoration(
                                      labelText: 'المنفذ',
                                      border: OutlineInputBorder(),
                                      isDense: true,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            TextField(
                              controller: _tokenCtrl,
                              textDirection: TextDirection.ltr,
                              decoration: const InputDecoration(
                                labelText: 'كود الجلسة (Token)',
                                prefixIcon: Icon(Icons.key_outlined),
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                            ),
                            const SizedBox(height: 14),
                            FilledButton(
                              onPressed:
                                  _connecting ? null : _connectWithCurrentFields,
                              style: FilledButton.styleFrom(
                                padding: const EdgeInsets.symmetric(vertical: 14),
                                backgroundColor: const Color(0xFF0F172A),
                              ),
                              child: _connecting
                                  ? const SizedBox(
                                      height: 20,
                                      width: 20,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2.5,
                                        color: Colors.white,
                                      ),
                                    )
                                  : const Text(
                                      'اتصال بالكمبيوتر الآن',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w900,
                                        fontSize: 15,
                                      ),
                                    ),
                            ),
                          ],
                        ),
                      ),
                    ),

                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.red.shade50,
                          border: Border.all(color: Colors.red.shade300),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          _error!,
                          style: TextStyle(
                            color: Colors.red.shade800,
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _QrPairingDialog extends StatefulWidget {
  const _QrPairingDialog();

  @override
  State<_QrPairingDialog> createState() => _QrPairingDialogState();
}

class _QrPairingDialogState extends State<_QrPairingDialog> {
  final _ctrl = MobileScannerController(
    formats: const [BarcodeFormat.qrCode],
    detectionSpeed: DetectionSpeed.noDuplicates,
  );
  bool _picked = false;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      child: SizedBox(
        height: 360,
        child: Stack(
          children: [
            MobileScanner(
              controller: _ctrl,
              onDetect: (capture) {
                if (_picked) return;
                for (final bc in capture.barcodes) {
                  final raw = bc.rawValue;
                  if (raw != null && raw.trim().isNotEmpty) {
                    _picked = true;
                    Navigator.of(context).pop(raw);
                    return;
                  }
                }
              },
            ),
            Positioned(
              top: 8,
              left: 8,
              right: 8,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: Colors.black54,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: const Text(
                      'وجّه الكاميرا على QR الربط',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  IconButton.filled(
                    style: IconButton.styleFrom(backgroundColor: Colors.black54),
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close, color: Colors.white),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
