import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/stocktake_models.dart';

class QuantityCommitOutput {
  final CatalogProduct? resolvedProduct;
  final String mode;
  final double qty;
  final bool lock;
  final bool unlockFirst;
  final String? customName;

  const QuantityCommitOutput({
    this.resolvedProduct,
    required this.mode,
    required this.qty,
    required this.lock,
    this.unlockFirst = false,
    this.customName,
  });
}

class QuantitySheet extends StatefulWidget {
  final CatalogProduct? product;
  final ProductRecord? record;
  final String rawCode;
  final String parsedCode;
  final bool isGs1;
  final StocktakeSection section;
  final List<StocktakeSection> allSections;
  final bool blindCount;
  final String currencyCode;
  final Future<CatalogProduct?> Function(String rawCode, String parsedCode)?
      onJulebLookup;

  const QuantitySheet({
    super.key,
    required this.product,
    required this.record,
    required this.rawCode,
    required this.parsedCode,
    required this.isGs1,
    required this.section,
    required this.allSections,
    required this.blindCount,
    required this.currencyCode,
    this.onJulebLookup,
  });

  @override
  State<QuantitySheet> createState() => _QuantitySheetState();
}

class _QuantitySheetState extends State<QuantitySheet> {
  CatalogProduct? _product;
  late String _mode;
  late TextEditingController _qtyCtrl;
  late TextEditingController _customNameCtrl;
  bool _lockOnSave = true;
  bool _allowUnlock = false;
  bool _lookingUpJuleb = false;
  String? _lookupMessage;

  @override
  void initState() {
    super.initState();
    _product = widget.product;
    final secQty = widget.record?.sectionQty(widget.section.id) ?? 0;
    _mode = secQty > 0 ? 'add' : 'set';
    _qtyCtrl = TextEditingController(text: '1')
      ..selection = const TextSelection(baseOffset: 0, extentOffset: 1);
    _customNameCtrl = TextEditingController(
      text: _product?.name ?? 'صنف غير معرّف (${widget.parsedCode})',
    );
  }

  @override
  void dispose() {
    _qtyCtrl.dispose();
    _customNameCtrl.dispose();
    super.dispose();
  }

  double get _numericQty {
    final v = double.tryParse(_qtyCtrl.text.trim()) ?? 0;
    return v < 0 ? 0 : roundQty(v);
  }

  double get _currentSectionQty =>
      widget.record?.sectionQty(widget.section.id) ?? 0;

  double get _otherShelvesQty {
    if (widget.record == null) return 0;
    double sum = 0;
    widget.record!.sectionCounts.forEach((sid, qty) {
      if (sid != widget.section.id) sum += qty;
    });
    return roundQty(sum);
  }

  String get _otherShelvesSummary {
    if (widget.record == null) return '';
    final secNames = {for (final s in widget.allSections) s.id: s.name};
    final parts = <String>[];
    widget.record!.sectionCounts.forEach((sid, qty) {
      if (sid != widget.section.id && qty > 0) {
        parts.add('${secNames[sid] ?? sid}: ${fmtQty(qty)}');
      }
    });
    return parts.join(' • ');
  }

  bool get _isLocked => widget.record?.isSectionLocked(widget.section.id) ?? false;

  void _adjust(double delta) {
    final next = (_numericQty + delta) < 0 ? 0.0 : roundQty(_numericQty + delta);
    setState(() {
      _qtyCtrl.text = fmtQty(next);
      _qtyCtrl.selection = TextSelection.collapsed(offset: _qtyCtrl.text.length);
    });
  }

  Future<void> _triggerJulebLookup() async {
    if (widget.onJulebLookup == null || _lookingUpJuleb) return;
    setState(() {
      _lookingUpJuleb = true;
      _lookupMessage = null;
    });
    try {
      final found = await widget.onJulebLookup!(widget.rawCode, widget.parsedCode);
      if (!mounted) return;
      if (found != null) {
        setState(() {
          _product = found;
          _customNameCtrl.text = found.name;
          _lookupMessage = 'تم جلب بيانات الصنف من جوليب بنجاح';
        });
      } else {
        setState(() {
          _lookupMessage = 'غير موجود في جوليب — يمكنك تسجيله كصنف غير معرّف';
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _lookupMessage = 'تعذر البحث في جوليب ($e)';
      });
    } finally {
      if (mounted) setState(() => _lookingUpJuleb = false);
    }
  }

  void _submit() {
    if (_isLocked && !_allowUnlock) return;
    Navigator.of(context).pop(
      QuantityCommitOutput(
        resolvedProduct: _product,
        mode: _mode,
        qty: _numericQty,
        lock: _lockOnSave,
        unlockFirst: _isLocked && _allowUnlock,
        customName: _product == null ? _customNameCtrl.text.trim() : null,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    final projectedShelf = _mode == 'add'
        ? roundQty(_currentSectionQty + _numericQty)
        : roundQty(_numericQty);
    final projectedTotal = roundQty(_otherShelvesQty + projectedShelf);
    final sysStock = _product?.systemStock ?? 0;
    final projectedDiff = roundQty(projectedTotal - sysStock);
    final blocked = _isLocked && !_allowUnlock;

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        padding: EdgeInsets.only(bottom: bottomInset),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 44,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.grey.shade400,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: [
                            _tagBadge(
                              'الرف: ${widget.section.name}',
                              const Color(0xFFDBEAFE),
                              const Color(0xFF1D4ED8),
                            ),
                            if (widget.isGs1)
                              _tagBadge(
                                'GS1 GTIN',
                                const Color(0xFFD1FAE5),
                                const Color(0xFF065F46),
                              ),
                            if (_product == null)
                              _tagBadge(
                                'غير موجود بالكتالوج',
                                const Color(0xFFF3E8FF),
                                const Color(0xFF6B21A8),
                              ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          _product?.name ?? 'صنف جديد غير معرّف',
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'الباركود: ${widget.parsedCode}${_product != null ? ' • ${_product!.category}' : ''}',
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.grey.shade600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              if (_product == null) ...[
                TextField(
                  controller: _customNameCtrl,
                  decoration: const InputDecoration(
                    labelText: 'اسم الصنف غير المعرّف',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 8),
                if (widget.onJulebLookup != null)
                  OutlinedButton.icon(
                    onPressed: _lookingUpJuleb ? null : _triggerJulebLookup,
                    icon: _lookingUpJuleb
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.search),
                    label: Text(
                      _lookingUpJuleb
                          ? 'جاري البحث في جوليب...'
                          : 'بحث في جوليب عبر الكمبيوتر',
                    ),
                  ),
                if (_lookupMessage != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      _lookupMessage!,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                        color: _product != null
                            ? Colors.green.shade700
                            : Colors.amber.shade800,
                      ),
                    ),
                  ),
                const SizedBox(height: 10),
              ],

              // Quantities Summary Strip
              Row(
                children: [
                  Expanded(
                    child: _statBox(
                      'المعدود بالرف',
                      fmtQty(_currentSectionQty),
                      Colors.blue.shade50,
                      Colors.blue.shade800,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _statBox(
                      'باقي الأرفف',
                      fmtQty(_otherShelvesQty),
                      Colors.grey.shade100,
                      Colors.grey.shade900,
                    ),
                  ),
                  if (!widget.blindCount) ...[
                    const SizedBox(width: 8),
                    Expanded(
                      child: _statBox(
                        'رصيد جوليب',
                        fmtQty(sysStock),
                        Colors.indigo.shade50,
                        Colors.indigo.shade800,
                      ),
                    ),
                  ],
                ],
              ),

              if (_otherShelvesSummary.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  'تفصيل الأرفف الأخرى: $_otherShelvesSummary',
                  style: TextStyle(fontSize: 11, color: Colors.grey.shade700),
                ),
              ],
              const SizedBox(height: 10),

              // Lock warning
              if (_isLocked)
                Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Colors.amber.shade50,
                    border: Border.all(color: Colors.amber.shade400),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.lock, color: Colors.amber.shade800, size: 18),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text(
                          'الصنف مثبّت في هذا الرف',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      Switch(
                        value: _allowUnlock,
                        onChanged: (v) => setState(() => _allowUnlock = v),
                      ),
                      const Text('فك التثبيت', style: TextStyle(fontSize: 11)),
                    ],
                  ),
                ),

              // Mode Toggle: Set vs Add
              SegmentedButton<String>(
                segments: const [
                  ButtonSegment(
                    value: 'set',
                    label: Text('تعيين العدد (=)'),
                    icon: Icon(Icons.edit, size: 16),
                  ),
                  ButtonSegment(
                    value: 'add',
                    label: Text('إضافة للكمية (+)'),
                    icon: Icon(Icons.add_circle_outline, size: 16),
                  ),
                ],
                selected: {_mode},
                onSelectionChanged: (s) => setState(() => _mode = s.first),
              ),
              const SizedBox(height: 12),

              // Numeric Entry + Quick Adjusters
              Row(
                children: [
                  _stepBtn('-1', () => _adjust(-1)),
                  const SizedBox(width: 6),
                  Expanded(
                    child: TextField(
                      controller: _qtyCtrl,
                      autofocus: true,
                      enabled: !blocked,
                      keyboardType:
                          const TextInputType.numberWithOptions(decimal: true),
                      inputFormatters: [
                        FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')),
                      ],
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 26,
                        fontWeight: FontWeight.w900,
                      ),
                      decoration: InputDecoration(
                        labelText: _mode == 'add'
                            ? 'الكمية المضافة (+)'
                            : 'العدد الإجمالي بالرف',
                        border: const OutlineInputBorder(),
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 12,
                        ),
                      ),
                      onChanged: (_) => setState(() {}),
                      onSubmitted: (_) => _submit(),
                    ),
                  ),
                  const SizedBox(width: 6),
                  _stepBtn('+1', () => _adjust(1)),
                  const SizedBox(width: 6),
                  _stepBtn('+5', () => _adjust(5)),
                ],
              ),
              const SizedBox(height: 10),

              // Projected grand total preview
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: const Color(0xFFF1F5F9),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'الإجمالي بكل الأرفف بعد الحفظ: ${fmtQty(projectedTotal)}',
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    if (!widget.blindCount)
                      Text(
                        projectedDiff == 0
                            ? 'مطابق'
                            : projectedDiff > 0
                                ? '+${fmtQty(projectedDiff)} زيادة'
                                : '${fmtQty(projectedDiff)} نقص',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w900,
                          color: projectedDiff == 0
                              ? Colors.green.shade700
                              : projectedDiff > 0
                                  ? Colors.blue.shade700
                                  : Colors.red.shade700,
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 8),

              // Lock on save toggle
              SwitchListTile.adaptive(
                value: _lockOnSave,
                onChanged: (v) => setState(() => _lockOnSave = v),
                contentPadding: EdgeInsets.zero,
                title: const Text(
                  'تثبيت الكمية في هذا الرف تلقائياً',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                ),
              ),
              const SizedBox(height: 8),

              FilledButton.icon(
                onPressed: blocked ? null : _submit,
                style: FilledButton.styleFrom(
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  backgroundColor: const Color(0xFF1D4ED8),
                ),
                icon: Icon(_lockOnSave ? Icons.lock : Icons.check_circle),
                label: Text(
                  _lockOnSave ? 'حفظ وتثبيت الكمية' : 'حفظ الكمية',
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w900,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tagBadge(String text, Color bg, Color fg) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        text,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: fg),
      ),
    );
  }

  Widget _statBox(String label, String value, Color bg, Color fg) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(
        children: [
          Text(label, style: TextStyle(fontSize: 10, color: fg)),
          const SizedBox(height: 2),
          Text(
            value,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w900,
              color: fg,
            ),
          ),
        ],
      ),
    );
  }

  Widget _stepBtn(String label, VoidCallback onTap) {
    return InkWell(
      onTap: _isLocked && !_allowUnlock ? null : onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
        decoration: BoxDecoration(
          color: const Color(0xFFE2E8F0),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Text(
          label,
          style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 14),
        ),
      ),
    );
  }
}
