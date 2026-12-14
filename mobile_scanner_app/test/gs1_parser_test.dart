import 'package:flutter_test/flutter_test.dart';
import 'package:pharplus_scanner/models/stocktake_models.dart';
import 'package:pharplus_scanner/utils/gs1_parser.dart';

void main() {
  test('extracts GTIN only from GS1 formats', () {
    final g1 = extractGtinFromScan('(01)06281086001234(17)270500(10)B123');
    expect(g1.isGs1, isTrue);
    expect(g1.code, '06281086001234');

    final g2 = extractGtinFromScan(']d2010628108600123417270500\u001d10LOT9');
    expect(g2.isGs1, isTrue);
    expect(g2.code, '06281086001234');

    final g3 = extractGtinFromScan('https://id.gs1.org/01/06281086001234/10/ABC');
    expect(g3.isGs1, isTrue);
    expect(g3.code, '06281086001234');

    final regular = extractGtinFromScan('6281086001234');
    expect(regular.isGs1, isFalse);
    expect(regular.code, '6281086001234');
  });

  test('matches GTIN-14 GS1 against EAN-13 catalog barcode', () {
    const products = [
      CatalogProduct(
        key: 'p_1',
        name: 'Panadol Advance',
        code: 'PAN-1',
        barcode: '6281086001234',
        systemStock: 10,
      ),
    ];
    final idx = buildCatalogBarcodeIndex(products);
    final hit = matchCodeInBarcodeIndex('010628108600123417280101', idx);
    expect(hit.productKey, 'p_1');
  });
}
