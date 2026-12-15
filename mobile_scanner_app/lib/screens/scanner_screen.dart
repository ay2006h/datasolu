import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../l10n/app_strings.dart';
import '../models/stocktake_models.dart';
import '../services/lan_stocktake_client.dart';
import '../utils/gs1_parser.dart';
import '../widgets/quantity_sheet.dart';

class ScannerScreen extends StatefulWidget {
  final ServerConfig config;
  final LanStocktakeClient client;
  final StocktakeSessionBootstrap initialBootstrap;
  final AppLangController langController;

  const ScannerScreen({
    super.key,
    required this.config,
    required this.client,
    required this.initialBootstrap,
    required this.langController,
  });

  @override
  State<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends State<ScannerScreen> {
  late MobileScannerController _scannerCtrl;

  late String _title;
  late String _branchName;
  late String _currencyCode;
  late bool _blindCount;
  late int _catalogVersion;
  late int _stateVersion;
  late List<StocktakeSection> _sections;
  late List<CatalogProduct> _products;
  late Map<String, ProductRecord> _records;
  late Map<String, String> _barcodeIndex;
  late StocktakeSection _selectedSection;

  final List<PendingCommit> _pendingQueue = [];
  final List<ScanHistoryEntry> _history = [];
  final _searchCtrl = TextEditingController();

  String _searchQuery = '';
  double _zoomLevel = 0.0;
  bool _cameraPaused = false;
  bool _handlingScan = false;
  bool _lanOnline = true;
  bool _flushing = false;
  bool _refreshingCatalog = false;
  bool _sessionClosedDialogShown = false;
  Timer? _pollTimer;

  String get _queueKey => 'pharplus_queue_${widget.initialBootstrap.sessionId}';
  AppStrings get _s => AppStrings(widget.langController.value);

  @override
  void initState() {
    super.initState();
    _applyBootstrap(widget.initialBootstrap, preserveSelection: false);
    _scannerCtrl = MobileScannerController(
      detectionSpeed: DetectionSpeed.normal,
      detectionTimeoutMs: 400,
      autoZoom: true,
      cameraResolution: const Size(1280, 720),
    );
    _loadOfflineQueue();
    _pollTimer = Timer.periodic(
      const Duration(milliseconds: 2200),
      (_) => _pollAndFlush(),
    );
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _scannerCtrl.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  void _applyBootstrap(
    StocktakeSessionBootstrap b, {
    bool preserveSelection = true,
  }) {
    _title = b.title;
    _branchName = b.branchName;
    _currencyCode = b.currencyCode;
    _blindCount = b.blindCount;
    _catalogVersion = b.catalogVersion;
    _stateVersion = b.stateVersion;
    _sections = List<StocktakeSection>.from(b.sections);
    if (_sections.isEmpty) {
      _sections.add(StocktakeSection(id: 'sec_1', name: _s.defaultShelfName));
    }
    _products = List<CatalogProduct>.from(b.products);
    _records = Map<String, ProductRecord>.from(b.records);
    _barcodeIndex = buildCatalogBarcodeIndex(_products);

    if (preserveSelection) {
      final keep = _sections.where((sec) => sec.id == _selectedSection.id);
      _selectedSection = keep.isNotEmpty ? keep.first : _sections.first;
    } else {
      _selectedSection = _sections.first;
    }
  }

  Future<void> _loadOfflineQueue() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_queueKey);
    if (raw == null || raw.isEmpty) return;
    try {
      final decoded = jsonDecode(raw) as List;
      if (!mounted) return;
      setState(() {
        _pendingQueue
          ..clear()
          ..addAll(
            decoded
                .whereType<Map>()
                .map((m) => PendingCommit.fromStorageJson(Map<String, dynamic>.from(m))),
          );
      });
      _flushQueue();
    } catch (_) {}
  }

  Future<void> _saveOfflineQueue() async {
    final prefs = await SharedPreferences.getInstance();
    final encoded = jsonEncode(_pendingQueue.map((e) => e.toStorageJson()).toList());
    await prefs.setString(_queueKey, encoded);
  }

  Future<void> _handleSessionEnded() async {
    if (_sessionClosedDialogShown || !mounted) return;
    _sessionClosedDialogShown = true;
    _pollTimer?.cancel();
    final s = _s;
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => Directionality(
        textDirection: widget.langController.value.textDirection,
        child: AlertDialog(
          title: Text(s.sessionEndedTitle),
          content: Text(s.sessionEndedBody),
          actions: [
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: Text(s.okBtn),
            ),
          ],
        ),
      ),
    );
    if (mounted) Navigator.of(context).pop();
  }

  Future<void> _pollAndFlush() async {
    await _flushQueue();
    try {
      final st = await widget.client.pollState(
        sinceVersion: _stateVersion,
        sectionId: _selectedSection.id,
        sectionName: _selectedSection.name,
      );
      if (!mounted) return;

      if (st['sessionEnded'] == true) {
        await _handleSessionEnded();
        return;
      }

      final serverCatVer = (st['catalogVersion'] as num?)?.toInt() ?? _catalogVersion;
      if (serverCatVer != _catalogVersion && !_refreshingCatalog) {
        await _reloadBootstrap();
        return;
      }

      if (st['unchanged'] != true) {
        final newSecs = (st['sections'] as List? ?? const [])
            .whereType<Map>()
            .map((m) => StocktakeSection.fromJson(Map<String, dynamic>.from(m)))
            .toList();
        final newRecs = <String, ProductRecord>{};
        final rawRecs = st['records'];
        if (rawRecs is Map) {
          rawRecs.forEach((k, v) {
            if (v is Map) {
              newRecs[k.toString()] =
                  ProductRecord.fromCompactJson(Map<String, dynamic>.from(v));
            }
          });
        }
        setState(() {
          _lanOnline = true;
          _blindCount = st['blindCount'] == true;
          _stateVersion = (st['stateVersion'] as num?)?.toInt() ?? _stateVersion;
          if (newSecs.isNotEmpty) {
            _sections = newSecs;
            final keep = _sections.where((s) => s.id == _selectedSection.id);
            _selectedSection = keep.isNotEmpty ? keep.first : _sections.first;
          }
          for (final q in _pendingQueue) {
            if (q.productKey != null) {
              newRecs.putIfAbsent(
                q.productKey!,
                () => _records[q.productKey!] ?? ProductRecord.empty(),
              );
            }
          }
          _records = newRecs;
        });
      } else if (!_lanOnline) {
        setState(() => _lanOnline = true);
      }
    } on LanHubException catch (e) {
      if (!mounted) return;
      if (e.revoked) {
        _pollTimer?.cancel();
        final s = _s;
        await showDialog<void>(
          context: context,
          barrierDismissible: false,
          builder: (ctx) => Directionality(
            textDirection: widget.langController.value.textDirection,
            child: AlertDialog(
              title: Text(s.disconnectedTitle),
              content: Text(s.disconnectedBody),
              actions: [
                FilledButton(
                  onPressed: () => Navigator.of(ctx).pop(),
                  child: Text(s.okBtn),
                ),
              ],
            ),
          ),
        );
        if (mounted) Navigator.of(context).pop();
        return;
      }
      setState(() => _lanOnline = false);
    } catch (_) {
      if (mounted) setState(() => _lanOnline = false);
    }
  }

  Future<void> _reloadBootstrap() async {
    if (_refreshingCatalog) return;
    setState(() => _refreshingCatalog = true);
    try {
      final fresh = await widget.client.bootstrap(
        sectionId: _selectedSection.id,
        sectionName: _selectedSection.name,
      );
      if (!mounted) return;
      setState(() {
        _lanOnline = true;
        _applyBootstrap(fresh);
      });
    } on LanHubException catch (e) {
      if (e.statusCode == 404) {
        await _handleSessionEnded();
      } else if (mounted) {
        setState(() => _lanOnline = false);
      }
    } catch (_) {
      if (mounted) setState(() => _lanOnline = false);
    } finally {
      if (mounted) setState(() => _refreshingCatalog = false);
    }
  }

  Future<void> _flushQueue() async {
    if (_flushing || _pendingQueue.isEmpty) return;
    _flushing = true;
    try {
      while (_pendingQueue.isNotEmpty) {
        final item = _pendingQueue.first;
        await widget.client.commitCount(item);
        if (!mounted) break;
        setState(() {
          _lanOnline = true;
          _pendingQueue.removeAt(0);
          final idx = _history.indexWhere((h) => h.id == item.eventId);
          if (idx >= 0) {
            final old = _history[idx];
            _history[idx] = ScanHistoryEntry(
              id: old.id,
              productName: old.productName,
              parsedCode: old.parsedCode,
              sectionName: old.sectionName,
              sectionQty: old.sectionQty,
              totalQty: old.totalQty,
              locked: old.locked,
              synced: true,
              timestamp: old.timestamp,
            );
          }
        });
        await _saveOfflineQueue();
      }
    } on LanHubException catch (e) {
      if (!e.revoked && mounted) {
        setState(() => _lanOnline = false);
      }
    } catch (_) {
      if (mounted) setState(() => _lanOnline = false);
    } finally {
      _flushing = false;
    }
  }

  Future<void> _openQuantityForCode(String rawInput, {CatalogProduct? directProduct}) async {
    if (_handlingScan) return;
    _handlingScan = true;
    HapticFeedback.mediumImpact();

    if (!_cameraPaused) {
      try {
        await _scannerCtrl.stop();
      } catch (_) {}
    }

    try {
      CatalogProduct? prod = directProduct;
      String parsedCode = rawInput.trim();
      var isGs1 = false;

      if (prod == null) {
        final match = matchCodeInBarcodeIndex(rawInput, _barcodeIndex);
        parsedCode = match.parsed.code.isEmpty ? rawInput.trim() : match.parsed.code;
        isGs1 = match.parsed.isGs1;
        if (match.productKey != null) {
          final found = _products.where((p) => p.key == match.productKey);
          if (found.isNotEmpty) prod = found.first;
        }
      } else {
        parsedCode = prod.gtin.isNotEmpty
            ? prod.gtin
            : (prod.barcode.isNotEmpty ? prod.barcode : prod.code);
      }

      if (!mounted) return;
      final rec = prod != null ? _records[prod.key] : null;
      final activeStrings = _s;
      final activeDir = widget.langController.value.textDirection;

      final result = await showModalBottomSheet<QuantityCommitOutput>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
        ),
        builder: (_) => QuantitySheet(
          product: prod,
          record: rec,
          rawCode: rawInput,
          parsedCode: parsedCode,
          isGs1: isGs1,
          section: _selectedSection,
          allSections: _sections,
          blindCount: _blindCount,
          currencyCode: _currencyCode,
          strings: activeStrings,
          textDirection: activeDir,
          onJulebLookup: (raw, parsed) async {
            final res = await widget.client.requestJulebLookup(
              rawCode: raw,
              parsedCode: parsed,
              sectionId: _selectedSection.id,
            );
            if (res == null || res['found'] != true) return null;
            final newProd = CatalogProduct(
              key: (res['productKey'] ?? 'p_$parsed').toString(),
              name: (res['productName'] ?? parsed).toString(),
              code: '',
              barcode: parsed,
              category: (res['category'] ?? 'General').toString(),
              salePrice: (res['salePrice'] as num?)?.toDouble() ?? 0,
              costPrice: (res['costPrice'] as num?)?.toDouble() ?? 0,
              systemStock: (res['systemStock'] as num?)?.toDouble() ?? 0,
            );
            if (mounted && !_products.any((p) => p.key == newProd.key)) {
              setState(() {
                _products.insert(0, newProd);
                _barcodeIndex = buildCatalogBarcodeIndex(_products);
              });
            }
            return newProd;
          },
        ),
      );

      if (result != null && mounted) {
        final effectiveProd = result.resolvedProduct ?? prod;
        final eventId =
            'ev_${DateTime.now().millisecondsSinceEpoch}_${_history.length}';
        final pending = PendingCommit(
          eventId: eventId,
          productKey: effectiveProd?.key,
          rawCode: rawInput,
          parsedCode: parsedCode,
          sectionId: _selectedSection.id,
          sectionName: _selectedSection.name,
          mode: result.mode,
          qty: result.qty,
          lock: result.lock,
          unlockFirst: result.unlockFirst,
          customName: result.customName,
          createdAt: DateTime.now().millisecondsSinceEpoch,
        );

        double newSecQty = result.qty;
        double newTotalQty = result.qty;
        if (effectiveProd != null) {
          final curRec = _records[effectiveProd.key] ?? ProductRecord.empty();
          final prev = curRec.sectionQty(_selectedSection.id);
          newSecQty =
              result.mode == 'add' ? roundQty(prev + result.qty) : roundQty(result.qty);
          final nextSc = Map<String, double>.from(curRec.sectionCounts)
            ..[_selectedSection.id] = newSecQty;
          final nextLs = Map<String, bool>.from(curRec.lockedSections);
          if (result.lock) {
            nextLs[_selectedSection.id] = true;
          } else if (result.unlockFirst) {
            nextLs[_selectedSection.id] = false;
          }
          final updatedRec = ProductRecord(
            sectionCounts: nextSc,
            lockedSections: nextLs,
            locked: curRec.locked,
          );
          _records[effectiveProd.key] = updatedRec;
          newTotalQty = updatedRec.totalCountedQty;
        }

        setState(() {
          _pendingQueue.add(pending);
          _history.insert(
            0,
            ScanHistoryEntry(
              id: eventId,
              productName: effectiveProd?.name ??
                  (result.customName?.isNotEmpty == true
                      ? result.customName!
                      : _s.unknownItemLabel(parsedCode)),
              parsedCode: parsedCode,
              sectionName: _selectedSection.name,
              sectionQty: newSecQty,
              totalQty: newTotalQty,
              locked: result.lock,
              synced: false,
              timestamp: DateTime.now(),
            ),
          );
        });
        await _saveOfflineQueue();
        unawaited(_flushQueue());
      }
    } finally {
      _handlingScan = false;
      if (mounted && !_cameraPaused) {
        try {
          await _scannerCtrl.start();
        } catch (_) {}
      }
    }
  }

  Future<void> _showNewSectionDialog() async {
    final ctrl = TextEditingController();
    final s = _s;
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => Directionality(
        textDirection: widget.langController.value.textDirection,
        child: AlertDialog(
          title: Text(s.addShelfDialogTitle),
          content: TextField(
            controller: ctrl,
            autofocus: true,
            decoration: InputDecoration(
              labelText: s.shelfNameHint,
              border: const OutlineInputBorder(),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: Text(s.cancelBtn),
            ),
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(ctrl.text.trim()),
              child: Text(s.addBtn),
            ),
          ],
        ),
      ),
    );
    ctrl.dispose();
    if (name == null || name.isEmpty) return;

    try {
      final created = await widget.client.createSection(name);
      if (!mounted) return;
      setState(() {
        if (!_sections.any((sec) => sec.id == created.id)) {
          _sections.add(created);
        }
        _selectedSection = created;
      });
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(s.addShelfError(e))),
      );
    }
  }

  void _cycleZoom() {
    final next = _zoomLevel == 0.0
        ? 0.4
        : _zoomLevel == 0.4
            ? 0.75
            : 0.0;
    setState(() => _zoomLevel = next);
    _scannerCtrl.setZoomScale(next);
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<AppLang>(
      valueListenable: widget.langController,
      builder: (_, lang, _) {
        final s = AppStrings(lang);
        final q = _searchQuery.trim().toLowerCase();
        final searchResults = q.isEmpty
            ? const <CatalogProduct>[]
            : _products
                .where((p) =>
                    p.name.toLowerCase().contains(q) ||
                    p.barcode.toLowerCase().contains(q) ||
                    p.gtin.toLowerCase().contains(q) ||
                    p.code.toLowerCase().contains(q))
                .take(15)
                .toList();

        return Directionality(
          textDirection: lang.textDirection,
          child: Scaffold(
            backgroundColor: const Color(0xFFF1F5F9),
            appBar: AppBar(
              backgroundColor: const Color(0xFF0F172A),
              foregroundColor: Colors.white,
              titleSpacing: 8,
              title: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _title,
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900),
                    overflow: TextOverflow.ellipsis,
                  ),
                  Row(
                    children: [
                      Container(
                        width: 8,
                        height: 8,
                        decoration: BoxDecoration(
                          color: _lanOnline
                              ? const Color(0xFF10B981)
                              : Colors.amber,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 5),
                      Flexible(
                        child: Text(
                          _lanOnline
                              ? s.wifiOnlineStatus(_branchName, _products.length)
                              : s.wifiReconnecting,
                          style: const TextStyle(fontSize: 11, color: Colors.white70),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              actions: [
                if (_pendingQueue.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: Chip(
                      label: Text(s.pendingCountLabel(_pendingQueue.length)),
                      backgroundColor: Colors.amber,
                      labelStyle: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w900,
                        color: Colors.black,
                      ),
                    ),
                  ),
                PopupMenuButton<AppLang>(
                  tooltip: s.changeLanguageTooltip,
                  icon: const Icon(Icons.translate),
                  onSelected: (next) => widget.langController.setLang(next),
                  itemBuilder: (_) => AppLang.values
                      .map(
                        (item) => PopupMenuItem<AppLang>(
                          value: item,
                          child: Row(
                            children: [
                              if (item == lang)
                                const Icon(Icons.check,
                                    size: 16, color: Color(0xFF1D4ED8))
                              else
                                const SizedBox(width: 16),
                              const SizedBox(width: 8),
                              Text(
                                item.nativeName,
                                style: const TextStyle(fontWeight: FontWeight.bold),
                              ),
                            ],
                          ),
                        ),
                      )
                      .toList(),
                ),
                IconButton(
                  tooltip: s.refreshCatalogTooltip,
                  onPressed: _refreshingCatalog ? null : _reloadBootstrap,
                  icon: _refreshingCatalog
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.sync),
                ),
              ],
            ),
            body: Column(
              children: [
                // Shelf Selector Bar
                Container(
                  color: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  child: Row(
                    children: [
                      Text(
                        s.shelfLabel,
                        style: const TextStyle(
                            fontWeight: FontWeight.w900, fontSize: 13),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          key: ValueKey(_selectedSection.id),
                          initialValue: _selectedSection.id,
                          isDense: true,
                          decoration: const InputDecoration(
                            border: OutlineInputBorder(),
                            contentPadding:
                                EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                          ),
                          items: _sections
                              .map(
                                (sec) => DropdownMenuItem(
                                  value: sec.id,
                                  child: Text(
                                    sec.name,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ),
                              )
                              .toList(),
                          onChanged: (val) {
                            if (val == null) return;
                            final found = _sections.firstWhere(
                              (sec) => sec.id == val,
                              orElse: () => _selectedSection,
                            );
                            setState(() => _selectedSection = found);
                          },
                        ),
                      ),
                      const SizedBox(width: 8),
                      OutlinedButton.icon(
                        onPressed: _showNewSectionDialog,
                        icon: const Icon(Icons.create_new_folder_outlined,
                            size: 18),
                        label: Text(s.newShelfBtn),
                      ),
                    ],
                  ),
                ),

                // Native ML Kit Camera Scanner Box
                SizedBox(
                  height: 240,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      MobileScanner(
                        controller: _scannerCtrl,
                        onDetect: (capture) {
                          if (_handlingScan || _cameraPaused) return;
                          for (final bc in capture.barcodes) {
                            final raw = bc.rawValue;
                            if (raw != null && raw.trim().isNotEmpty) {
                              _openQuantityForCode(raw);
                              return;
                            }
                          }
                        },
                      ),
                      IgnorePointer(
                        child: Center(
                          child: Container(
                            width: 240,
                            height: 120,
                            decoration: BoxDecoration(
                              border: Border.all(
                                color: const Color(0xFF38BDF8),
                                width: 2.5,
                              ),
                              borderRadius: BorderRadius.circular(14),
                            ),
                          ),
                        ),
                      ),
                      Positioned(
                        bottom: 10,
                        left: 12,
                        right: 12,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Row(
                              children: [
                                ValueListenableBuilder<MobileScannerState>(
                                  valueListenable: _scannerCtrl,
                                  builder: (_, st, _) {
                                    final torchOn =
                                        st.torchState == TorchState.on;
                                    return IconButton.filled(
                                      style: IconButton.styleFrom(
                                        backgroundColor: torchOn
                                            ? Colors.amber
                                            : Colors.black54,
                                      ),
                                      onPressed: () =>
                                          _scannerCtrl.toggleTorch(),
                                      icon: Icon(
                                        torchOn
                                            ? Icons.flash_on
                                            : Icons.flash_off,
                                        color: torchOn
                                            ? Colors.black
                                            : Colors.white,
                                      ),
                                    );
                                  },
                                ),
                                const SizedBox(width: 6),
                                ActionChip(
                                  backgroundColor: Colors.black54,
                                  label: Text(
                                    _zoomLevel == 0.0
                                        ? '1x'
                                        : _zoomLevel == 0.4
                                            ? '2x'
                                            : '3x',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                  onPressed: _cycleZoom,
                                ),
                              ],
                            ),
                            IconButton.filled(
                              style: IconButton.styleFrom(
                                backgroundColor:
                                    _cameraPaused ? Colors.green : Colors.black54,
                              ),
                              onPressed: () async {
                                if (_cameraPaused) {
                                  setState(() => _cameraPaused = false);
                                  await _scannerCtrl.start();
                                } else {
                                  setState(() => _cameraPaused = true);
                                  await _scannerCtrl.stop();
                                }
                              },
                              icon: Icon(
                                _cameraPaused ? Icons.play_arrow : Icons.pause,
                                color: Colors.white,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),

                // Search / Manual Input Bar
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
                  child: TextField(
                    controller: _searchCtrl,
                    decoration: InputDecoration(
                      hintText: s.searchHint,
                      prefixIcon: const Icon(Icons.search),
                      suffixIcon: _searchQuery.isNotEmpty
                          ? IconButton(
                              icon: const Icon(Icons.clear),
                              onPressed: () {
                                _searchCtrl.clear();
                                setState(() => _searchQuery = '');
                              },
                            )
                          : null,
                      filled: true,
                      fillColor: Colors.white,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                      isDense: true,
                    ),
                    onChanged: (v) => setState(() => _searchQuery = v),
                    onSubmitted: (v) {
                      if (v.trim().isNotEmpty) {
                        _openQuantityForCode(v.trim());
                      }
                    },
                  ),
                ),

                // Search Results OR Recent Scans List
                Expanded(
                  child: _searchQuery.trim().isNotEmpty
                      ? ListView.separated(
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          itemCount: searchResults.length,
                          separatorBuilder: (_, _) => const Divider(height: 1),
                          itemBuilder: (_, i) {
                            final p = searchResults[i];
                            final rec = _records[p.key];
                            final secQty =
                                rec?.sectionQty(_selectedSection.id) ?? 0;
                            final totQty = rec?.totalCountedQty ?? 0;
                            return ListTile(
                              tileColor: Colors.white,
                              title: Text(
                                p.name,
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13,
                                ),
                              ),
                              subtitle: Text(
                                s.searchItemSubtitle(
                                  p.barcode.isNotEmpty ? p.barcode : p.code,
                                  fmtQty(secQty),
                                  fmtQty(totQty),
                                ),
                                style: const TextStyle(fontSize: 11),
                              ),
                              trailing:
                                  const Icon(Icons.arrow_forward_ios, size: 14),
                              onTap: () => _openQuantityForCode(
                                p.gtin.isNotEmpty ? p.gtin : p.barcode,
                                directProduct: p,
                              ),
                            );
                          },
                        )
                      : _history.isEmpty
                          ? Center(
                              child: Padding(
                                padding: const EdgeInsets.all(16),
                                child: Text(
                                  s.emptyHistoryPrompt,
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    color: Colors.grey.shade600,
                                    fontSize: 13,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                            )
                          : ListView.separated(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 4,
                              ),
                              itemCount: _history.length,
                              separatorBuilder: (_, _) =>
                                  const SizedBox(height: 6),
                              itemBuilder: (_, i) {
                                final h = _history[i];
                                return Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 10,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Colors.white,
                                    borderRadius: BorderRadius.circular(12),
                                    border:
                                        Border.all(color: Colors.grey.shade200),
                                  ),
                                  child: Row(
                                    children: [
                                      Icon(
                                        h.locked
                                            ? Icons.lock
                                            : Icons.inventory_2_outlined,
                                        size: 18,
                                        color: h.locked
                                            ? Colors.amber.shade700
                                            : const Color(0xFF1D4ED8),
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              h.productName,
                                              style: const TextStyle(
                                                fontWeight: FontWeight.w900,
                                                fontSize: 13,
                                              ),
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                            Text(
                                              s.historySubtitle(
                                                h.sectionName,
                                                fmtQty(h.sectionQty),
                                                fmtQty(h.totalQty),
                                              ),
                                              style: TextStyle(
                                                fontSize: 11,
                                                color: Colors.grey.shade700,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      Icon(
                                        h.synced
                                            ? Icons.cloud_done
                                            : Icons.cloud_upload_outlined,
                                        size: 18,
                                        color: h.synced
                                            ? const Color(0xFF10B981)
                                            : Colors.amber.shade700,
                                      ),
                                    ],
                                  ),
                                );
                              },
                            ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
