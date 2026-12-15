import {
  BranchAnalyticsSnapshot,
  StocktakeCatalogProduct,
  StocktakeComputedItem,
  StocktakeItemRecord,
  StocktakeScanEvent,
  StocktakeSection,
  StocktakeSectionStats,
  StocktakeSession,
  StocktakeStatus,
  StocktakeSummary,
  WorkbookData,
} from '../types';
import { isRealSnapshotProduct } from './localServerBridge';
import { buildCatalogBarcodeIndex, matchCodeInBarcodeIndex } from './gs1Parser';

export function roundQty(val: number): number {
  const n = Number(val) || 0;
  return Math.round(n * 1000) / 1000;
}

export function roundMoney(val: number): number {
  const n = Number(val) || 0;
  return Math.round(n * 100) / 100;
}

export function createDefaultSections(isAr = true): StocktakeSection[] {
  return [
    {
      id: 'sec_1',
      name: isAr ? 'رف 1 - عام' : 'Shelf 1 - General',
      createdAt: Date.now(),
      order: 1,
    },
  ];
}

export function buildCatalogFromSnapshot(
  snapshot: BranchAnalyticsSnapshot
): StocktakeCatalogProduct[] {
  const realProducts = (snapshot.products || []).filter((p) => isRealSnapshotProduct(p));
  return realProducts.map((p) => ({
    key: `p_${p.id}`,
    productId: p.id,
    name: p.name || `#${p.id}`,
    code: String(p.code || '').trim(),
    barcode: String(p.barcode || '').trim(),
    gtin: String(p.gtin || '').trim() || undefined,
    extraBarcodes: Array.isArray(p.extraBarcodes)
      ? p.extraBarcodes.map((b) => String(b || '').trim()).filter(Boolean)
      : undefined,
    category: String(p.category || 'عام').trim() || 'عام',
    salePrice: roundMoney(Number(p.salePrice) || 0),
    costPrice: roundMoney(Number(p.costPrice) || 0),
    systemStock: roundQty(Number(p.onHand) || 0),
    isUnknown: false,
  }));
}

export function getStocktakeSessionStatus(
  session: StocktakeSession
): 'active' | 'ended' | 'archived' {
  if (session.status === 'archived' || Boolean(session.archivedAt)) return 'archived';
  if (session.status === 'ended' || Boolean(session.endedAt)) return 'ended';
  return 'active';
}

export function isSessionActive(session: StocktakeSession): boolean {
  return getStocktakeSessionStatus(session) === 'active';
}

export function isSessionReadOnly(session: StocktakeSession): boolean {
  return !isSessionActive(session);
}

export function createStocktakeSessionFromSnapshot(
  snapshot: BranchAnalyticsSnapshot,
  options: {
    title?: string;
    currencyCode?: string;
    isAr?: boolean;
  } = {}
): StocktakeSession {
  const now = Date.now();
  const isAr = options.isAr !== false;
  const branchName =
    snapshot.branchName || snapshot.branch?.name || (isAr ? 'الفرع الرئيسي' : 'Main Branch');
  const sections = createDefaultSections(isAr);
  const products = buildCatalogFromSnapshot(snapshot);
  const sym = String(snapshot.currencySymbol || '');
  const detectedCurrency = /ج\.م|EGP/i.test(sym) ? 'EGP' : options.currencyCode || 'SAR';

  const dateLabel = new Date(now).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  return {
    id: `st_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: options.title || (isAr ? `جرد ${branchName} — ${dateLabel}` : `Stocktake ${branchName} — ${dateLabel}`),
    branchName,
    sourceSystem: snapshot.sourceSystem === 'estock' ? 'estock' : 'juleb',
    currencyCode: detectedCurrency,
    status: 'active',
    startedAt: now,
    endedAt: null,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    blindCountForPhones: false,
    sections,
    activeSectionId: sections[0].id,
    products,
    records: {},
    scanLogs: [],
  };
}

/**
 * Refreshes system stock / prices / barcodes from a newer Juleb snapshot
 * WITHOUT wiping any counted quantities, locks, sections, or unknown scanned items.
 */
export function refreshSessionCatalogFromSnapshot(
  session: StocktakeSession,
  snapshot: BranchAnalyticsSnapshot
): StocktakeSession {
  const incoming = buildCatalogFromSnapshot(snapshot);
  const incomingByKey = new Map(incoming.map((p) => [p.key, p]));
  const unknownItems = session.products.filter((p) => p.isUnknown);
  // Keep previously existing catalog products that have user records even if dropped from snapshot
  const preservedMissing = session.products.filter(
    (p) => !p.isUnknown && !incomingByKey.has(p.key) && Boolean(session.records[p.key])
  );

  return {
    ...session,
    branchName: snapshot.branchName || snapshot.branch?.name || session.branchName,
    updatedAt: Date.now(),
    products: [...incoming, ...preservedMissing, ...unknownItems],
  };
}

/**
 * Builds a StocktakeSession from an uploaded Excel workbook (fallback when Juleb snapshot isn't used).
 */
export function createStocktakeSessionFromWorkbook(
  workbook: WorkbookData,
  options: { currencyCode?: string; isAr?: boolean } = {}
): StocktakeSession | null {
  const sheet = workbook.sheets[workbook.activeSheet];
  if (!sheet || !sheet.rows.length) return null;
  const isAr = options.isAr !== false;
  const headers = sheet.headers;

  const findHeader = (patterns: RegExp[]) =>
    headers.find((h) => patterns.some((re) => re.test(h))) || '';

  const nameCol = findHeader([/اسم\s*الصنف|الصنف|المنتج|item\s*name|product\s*name|name/i]) || headers[0];
  const codeCol = findHeader([/رقم\s*الصنف|الكود|كود|default_code|sku|code/i]);
  const barcodeCol = findHeader([/باركود|barcode|gtin|ean/i]);
  const catCol = findHeader([/القسم|الفئة|category|group/i]);
  const stockCol = findHeader([/المخزون|الرصيد|الكمية\s*الحالية|onhand|stock|qty_available|balance/i]);
  const saleCol = findHeader([/سعر\s*البيع|سعر\s*الوحدة|sale\s*price|lst_price|unit\s*price|price/i]);
  const costCol = findHeader([/التكلفة|سعر\s*الشراء|cost|standard_price|purchase/i]);

  const byKey = new Map<string, StocktakeCatalogProduct>();
  sheet.rows.forEach((row, idx) => {
    const name = String(row[nameCol] ?? '').trim();
    if (!name) return;
    const code = codeCol ? String(row[codeCol] ?? '').trim() : '';
    const barcode = barcodeCol ? String(row[barcodeCol] ?? '').trim() : '';
    const cat = catCol ? String(row[catCol] ?? '').trim() || 'عام' : 'عام';
    const stock = stockCol ? roundQty(Number(row[stockCol]) || 0) : 0;
    const salePrice = saleCol ? roundMoney(Number(row[saleCol]) || 0) : 0;
    const costPrice = costCol ? roundMoney(Number(row[costCol]) || 0) : 0;
    const key = code ? `p_code_${code}` : barcode ? `p_bc_${barcode}` : `p_row_${idx}`;
    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        name,
        code,
        barcode,
        category: cat,
        salePrice,
        costPrice,
        systemStock: stock,
        isUnknown: false,
      });
    }
  });

  const now = Date.now();
  const sections = createDefaultSections(isAr);
  return {
    id: `st_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: isAr ? `جرد ملف ${workbook.fileName}` : `Stocktake ${workbook.fileName}`,
    branchName: workbook.fileName,
    sourceSystem: 'excel',
    currencyCode: options.currencyCode || 'SAR',
    status: 'active',
    startedAt: now,
    endedAt: null,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    blindCountForPhones: false,
    sections,
    activeSectionId: sections[0].id,
    products: Array.from(byKey.values()),
    records: {},
    scanLogs: [],
  };
}

export function computeStocktakeItem(
  product: StocktakeCatalogProduct,
  record: StocktakeItemRecord | undefined,
  sectionNameMap: Map<string, string>
): StocktakeComputedItem {
  const sectionCounts = record?.sectionCounts || {};
  let countedQty = 0;
  const parts: string[] = [];

  for (const [secId, qty] of Object.entries(sectionCounts)) {
    const q = roundQty(Number(qty) || 0);
    if (q > 0) {
      countedQty = roundQty(countedQty + q);
      parts.push(`${sectionNameMap.get(secId) || secId}: ${q}`);
    }
  }

  const hasBeenCounted = Boolean(record && (record.explicitlyCounted || countedQty > 0));
  const systemStock = roundQty(product.systemStock);

  let status: StocktakeStatus;
  let diffQty = 0;

  if (!hasBeenCounted) {
    if (systemStock === 0 && !product.isUnknown) {
      status = 'zero_ignored';
      diffQty = 0;
    } else {
      status = 'uncounted';
      diffQty = 0;
    }
  } else {
    diffQty = roundQty(countedQty - systemStock);
    if (diffQty === 0) status = 'exact';
    else if (diffQty > 0) status = 'surplus';
    else status = 'shortage';
  }

  const systemCostValue = roundMoney(systemStock * product.costPrice);
  const systemSaleValue = roundMoney(systemStock * product.salePrice);
  const countedCostValue = roundMoney(countedQty * product.costPrice);
  const countedSaleValue = roundMoney(countedQty * product.salePrice);
  const diffCostValue = hasBeenCounted ? roundMoney(diffQty * product.costPrice) : 0;
  const diffSaleValue = hasBeenCounted ? roundMoney(diffQty * product.salePrice) : 0;

  return {
    key: product.key,
    productId: product.productId,
    name: product.name,
    code: product.code,
    barcode: product.barcode,
    gtin: product.gtin,
    extraBarcodes: product.extraBarcodes,
    category: product.category,
    salePrice: product.salePrice,
    costPrice: product.costPrice,
    systemStock,
    countedQty,
    diffQty,
    systemCostValue,
    systemSaleValue,
    countedCostValue,
    countedSaleValue,
    diffCostValue,
    diffSaleValue,
    status,
    hasBeenCounted,
    locked: Boolean(record?.locked),
    lockedSections: record?.lockedSections || {},
    isUnknown: Boolean(product.isUnknown),
    sectionCounts,
    sectionSummaryText: parts.join(' • '),
    lastCountedAt: record?.lastCountedAt,
    lastDevice: record?.lastDevice,
  };
}

export function computeAllStocktakeItems(session: StocktakeSession): StocktakeComputedItem[] {
  const sectionNameMap = new Map(session.sections.map((s) => [s.id, s.name]));
  return session.products.map((p) =>
    computeStocktakeItem(p, session.records[p.key], sectionNameMap)
  );
}

export function computeStocktakeSummary(
  items: StocktakeComputedItem[],
  sections: StocktakeSection[]
): StocktakeSummary {
  let totalRequiredCount = 0;
  let zeroIgnoredCount = 0;
  let negativeStockCount = 0;
  let countedCount = 0;
  let uncountedCount = 0;
  let lockedCount = 0;
  let exactCount = 0;
  let surplusCount = 0;
  let shortageCount = 0;
  let unknownCount = 0;

  let totalSystemCost = 0;
  let totalSystemSale = 0;
  let totalCountedCost = 0;
  let totalCountedSale = 0;

  let surplusUnits = 0;
  let surplusCostValue = 0;
  let surplusSaleValue = 0;
  let shortageUnits = 0;
  let shortageCostValue = 0;
  let shortageSaleValue = 0;

  const secAccumulator = new Map<
    string,
    { itemsCount: number; lockedItemsCount: number; totalUnits: number; costVal: number; saleVal: number }
  >();
  sections.forEach((s) => {
    secAccumulator.set(s.id, {
      itemsCount: 0,
      lockedItemsCount: 0,
      totalUnits: 0,
      costVal: 0,
      saleVal: 0,
    });
  });

  const shortages: StocktakeComputedItem[] = [];
  const surpluses: StocktakeComputedItem[] = [];

  for (const it of items) {
    if (it.systemStock < 0) negativeStockCount++;
    if (it.isUnknown) unknownCount++;

    if (it.status === 'zero_ignored') {
      zeroIgnoredCount++;
      continue;
    }

    totalRequiredCount++;
    totalSystemCost += it.systemCostValue;
    totalSystemSale += it.systemSaleValue;

    if (it.locked) lockedCount++;

    if (!it.hasBeenCounted) {
      uncountedCount++;
    } else {
      countedCount++;
      totalCountedCost += it.countedCostValue;
      totalCountedSale += it.countedSaleValue;

      if (it.status === 'exact') {
        exactCount++;
      } else if (it.status === 'surplus') {
        surplusCount++;
        surplusUnits += it.diffQty;
        surplusCostValue += it.diffCostValue;
        surplusSaleValue += it.diffSaleValue;
        surpluses.push(it);
      } else if (it.status === 'shortage') {
        shortageCount++;
        shortageUnits += Math.abs(it.diffQty);
        shortageCostValue += Math.abs(it.diffCostValue);
        shortageSaleValue += Math.abs(it.diffSaleValue);
        shortages.push(it);
      }
    }

    for (const [secId, qty] of Object.entries(it.sectionCounts)) {
      const q = roundQty(qty);
      if (q <= 0) continue;
      const bucket = secAccumulator.get(secId) || {
        itemsCount: 0,
        lockedItemsCount: 0,
        totalUnits: 0,
        costVal: 0,
        saleVal: 0,
      };
      bucket.itemsCount++;
      if (it.locked) bucket.lockedItemsCount++;
      bucket.totalUnits = roundQty(bucket.totalUnits + q);
      bucket.costVal = roundMoney(bucket.costVal + q * it.costPrice);
      bucket.saleVal = roundMoney(bucket.saleVal + q * it.salePrice);
      secAccumulator.set(secId, bucket);
    }
  }

  const sectionStats: StocktakeSectionStats[] = sections.map((s) => {
    const b = secAccumulator.get(s.id) || {
      itemsCount: 0,
      lockedItemsCount: 0,
      totalUnits: 0,
      costVal: 0,
      saleVal: 0,
    };
    return {
      sectionId: s.id,
      sectionName: s.name,
      itemsCount: b.itemsCount,
      lockedItemsCount: b.lockedItemsCount,
      totalUnits: b.totalUnits,
      countedCostValue: b.costVal,
      countedSaleValue: b.saleVal,
    };
  });

  shortages.sort((a, b) => Math.abs(b.diffCostValue) - Math.abs(a.diffCostValue));
  surpluses.sort((a, b) => b.diffCostValue - a.diffCostValue);

  const netDiffCostValue = roundMoney(surplusCostValue - shortageCostValue);
  const netDiffSaleValue = roundMoney(surplusSaleValue - shortageSaleValue);
  const completionPercent =
    totalRequiredCount > 0 ? Math.round((countedCount / totalRequiredCount) * 1000) / 10 : 0;

  return {
    totalCatalogCount: items.length,
    totalRequiredCount,
    zeroIgnoredCount,
    negativeStockCount,
    countedCount,
    uncountedCount,
    lockedCount,
    exactCount,
    surplusCount,
    shortageCount,
    unknownCount,
    completionPercent,
    totalSystemCost: roundMoney(totalSystemCost),
    totalSystemSale: roundMoney(totalSystemSale),
    totalCountedCost: roundMoney(totalCountedCost),
    totalCountedSale: roundMoney(totalCountedSale),
    surplusUnits: roundQty(surplusUnits),
    surplusCostValue: roundMoney(surplusCostValue),
    surplusSaleValue: roundMoney(surplusSaleValue),
    shortageUnits: roundQty(shortageUnits),
    shortageCostValue: roundMoney(shortageCostValue),
    shortageSaleValue: roundMoney(shortageSaleValue),
    netDiffCostValue,
    netDiffSaleValue,
    sectionStats,
    topShortages: shortages.slice(0, 10),
    topSurpluses: surpluses.slice(0, 10),
  };
}

// ============================================================================
// SESSION MUTATION HELPERS (PURE FUNCTIONS)
// ============================================================================

export function isSectionLocked(
  rec: StocktakeItemRecord | undefined,
  sectionId: string
): boolean {
  if (!rec) return false;
  if (rec.lockedSections && Object.keys(rec.lockedSections).length > 0) {
    return Boolean(rec.lockedSections[sectionId]);
  }
  if (rec.locked) {
    return (
      (Number(rec.sectionCounts[sectionId]) || 0) > 0 ||
      Object.keys(rec.sectionCounts).length === 0
    );
  }
  return false;
}

export function commitProductSectionCount(
  session: StocktakeSession,
  params: {
    productKey: string;
    sectionId: string;
    mode: 'set' | 'add';
    qty: number;
    lock: boolean;
    unlockFirst?: boolean;
    rawCode: string;
    parsedCode: string;
    deviceName: string;
    source: StocktakeScanEvent['source'];
  }
): {
  session: StocktakeSession;
  blockedByLock: boolean;
  newSectionQty: number;
  newTotalQty: number;
} {
  const product = session.products.find((p) => p.key === params.productKey);
  if (!product) {
    return { session, blockedByLock: false, newSectionQty: 0, newTotalQty: 0 };
  }

  const prevRec: StocktakeItemRecord = session.records[product.key] || {
    sectionCounts: {},
    lockedSections: {},
    explicitlyCounted: false,
    locked: false,
  };

  const section = session.sections.find((s) => s.id === params.sectionId);
  const sectionName = section ? section.name : params.sectionId;
  const curSecQty = roundQty(prevRec.sectionCounts[params.sectionId] || 0);

  if (isSectionLocked(prevRec, params.sectionId) && !params.unlockFirst) {
    const curTotal = Object.values(prevRec.sectionCounts).reduce(
      (a, b) => roundQty(a + (Number(b) || 0)),
      0
    );
    const blockedEvent: StocktakeScanEvent = {
      id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      sectionId: params.sectionId,
      sectionName,
      productKey: product.key,
      productName: product.name,
      rawCode: params.rawCode,
      parsedCode: params.parsedCode,
      qtyDelta: params.qty,
      deviceName: params.deviceName,
      source: params.source,
      status: 'locked_blocked',
    };
    return {
      session: {
        ...session,
        scanLogs: [blockedEvent, ...session.scanLogs].slice(0, 500),
      },
      blockedByLock: true,
      newSectionQty: curSecQty,
      newTotalQty: curTotal,
    };
  }

  const rawTarget =
    params.mode === 'add' ? roundQty(curSecQty + params.qty) : roundQty(params.qty);
  const nextSecQty = Math.max(0, rawTarget);
  const qtyDelta = roundQty(nextSecQty - curSecQty);

  const nextSectionCounts = { ...prevRec.sectionCounts };
  if (nextSecQty > 0) {
    nextSectionCounts[params.sectionId] = nextSecQty;
  } else {
    delete nextSectionCounts[params.sectionId];
  }

  const nextLockedSections: Record<string, boolean> = { ...(prevRec.lockedSections || {}) };
  if (params.lock) {
    nextLockedSections[params.sectionId] = true;
  } else {
    delete nextLockedSections[params.sectionId];
  }
  const anyLocked = Object.values(nextLockedSections).some(Boolean);
  const nextTotal = Object.values(nextSectionCounts).reduce(
    (a, b) => roundQty(a + (Number(b) || 0)),
    0
  );
  const now = Date.now();

  const nextRec: StocktakeItemRecord = {
    ...prevRec,
    sectionCounts: nextSectionCounts,
    lockedSections: nextLockedSections,
    explicitlyCounted: true,
    locked: anyLocked,
    lockedAt: anyLocked ? now : undefined,
    lastCountedAt: now,
    lastDevice: params.deviceName,
  };

  const ev: StocktakeScanEvent = {
    id: `ev_${now}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
    sectionId: params.sectionId,
    sectionName,
    productKey: product.key,
    productName: product.name,
    rawCode: params.rawCode,
    parsedCode: params.parsedCode,
    qtyDelta,
    deviceName: params.deviceName,
    source: params.source,
    status: product.isUnknown ? 'unknown_added' : 'counted',
  };

  return {
    session: {
      ...session,
      updatedAt: now,
      records: {
        ...session.records,
        [product.key]: nextRec,
      },
      scanLogs: [ev, ...session.scanLogs].slice(0, 500),
    },
    blockedByLock: false,
    newSectionQty: nextSecQty,
    newTotalQty: nextTotal,
  };
}

export function applyProductCountDelta(
  session: StocktakeSession,
  params: {
    productKey: string;
    sectionId: string;
    delta: number;
    rawCode: string;
    parsedCode: string;
    deviceName: string;
    source: StocktakeScanEvent['source'];
    allowNegativeClamp?: boolean;
  }
): {
  session: StocktakeSession;
  blockedByLock: boolean;
  newSectionQty: number;
  newTotalQty: number;
} {
  const product = session.products.find((p) => p.key === params.productKey);
  if (!product) {
    return { session, blockedByLock: false, newSectionQty: 0, newTotalQty: 0 };
  }

  const prevRec: StocktakeItemRecord = session.records[product.key] || {
    sectionCounts: {},
    explicitlyCounted: false,
    locked: false,
  };

  const section = session.sections.find((s) => s.id === params.sectionId);
  const sectionName = section ? section.name : params.sectionId;

  if (isSectionLocked(prevRec, params.sectionId)) {
    const curSecQty = roundQty(prevRec.sectionCounts[params.sectionId] || 0);
    const curTotal = Object.values(prevRec.sectionCounts).reduce((a, b) => roundQty(a + (Number(b) || 0)), 0);
    const blockedEvent: StocktakeScanEvent = {
      id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      sectionId: params.sectionId,
      sectionName,
      productKey: product.key,
      productName: product.name,
      rawCode: params.rawCode,
      parsedCode: params.parsedCode,
      qtyDelta: params.delta,
      deviceName: params.deviceName,
      source: params.source,
      status: 'locked_blocked',
    };
    return {
      session: {
        ...session,
        scanLogs: [blockedEvent, ...session.scanLogs].slice(0, 500),
      },
      blockedByLock: true,
      newSectionQty: curSecQty,
      newTotalQty: curTotal,
    };
  }

  const curSecQty = roundQty(prevRec.sectionCounts[params.sectionId] || 0);
  let nextSecQty = roundQty(curSecQty + params.delta);
  if (params.allowNegativeClamp !== false && nextSecQty < 0) nextSecQty = 0;

  const nextSectionCounts = { ...prevRec.sectionCounts };
  if (nextSecQty > 0) {
    nextSectionCounts[params.sectionId] = nextSecQty;
  } else {
    delete nextSectionCounts[params.sectionId];
  }

  const nextTotal = Object.values(nextSectionCounts).reduce((a, b) => roundQty(a + (Number(b) || 0)), 0);
  const now = Date.now();

  const nextRec: StocktakeItemRecord = {
    ...prevRec,
    sectionCounts: nextSectionCounts,
    explicitlyCounted: true,
    lastCountedAt: now,
    lastDevice: params.deviceName,
  };

  const ev: StocktakeScanEvent = {
    id: `ev_${now}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
    sectionId: params.sectionId,
    sectionName,
    productKey: product.key,
    productName: product.name,
    rawCode: params.rawCode,
    parsedCode: params.parsedCode,
    qtyDelta: params.delta,
    deviceName: params.deviceName,
    source: params.source,
    status: product.isUnknown ? 'unknown_added' : 'counted',
  };

  return {
    session: {
      ...session,
      updatedAt: now,
      records: {
        ...session.records,
        [product.key]: nextRec,
      },
      scanLogs: [ev, ...session.scanLogs].slice(0, 500),
    },
    blockedByLock: false,
    newSectionQty: nextSecQty,
    newTotalQty: nextTotal,
  };
}

export function setItemSectionQtyInSession(
  session: StocktakeSession,
  params: {
    productKey: string;
    sectionId: string;
    qty: number;
    deviceName: string;
  }
): { session: StocktakeSession; blockedByLock: boolean } {
  const prevRec: StocktakeItemRecord = session.records[params.productKey] || {
    sectionCounts: {},
    explicitlyCounted: false,
    locked: false,
  };
  if (isSectionLocked(prevRec, params.sectionId)) return { session, blockedByLock: true };

  const cleanQty = Math.max(0, roundQty(params.qty));
  const nextSectionCounts = { ...prevRec.sectionCounts };
  if (cleanQty > 0) {
    nextSectionCounts[params.sectionId] = cleanQty;
  } else {
    delete nextSectionCounts[params.sectionId];
  }

  const now = Date.now();
  return {
    session: {
      ...session,
      updatedAt: now,
      records: {
        ...session.records,
        [params.productKey]: {
          ...prevRec,
          sectionCounts: nextSectionCounts,
          explicitlyCounted: true,
          lastCountedAt: now,
          lastDevice: params.deviceName,
        },
      },
    },
    blockedByLock: false,
  };
}

export function addCatalogProductAndCount(
  session: StocktakeSession,
  product: StocktakeCatalogProduct,
  params: {
    sectionId: string;
    qty: number;
    rawCode: string;
    parsedCode: string;
    deviceName: string;
    source: StocktakeScanEvent['source'];
  }
): {
  session: StocktakeSession;
  newSectionQty: number;
  newTotalQty: number;
} {
  const exists = session.products.some((p) => p.key === product.key);
  const nextSession: StocktakeSession = exists
    ? session
    : {
        ...session,
        products: [product, ...session.products],
      };

  const res = applyProductCountDelta(nextSession, {
    productKey: product.key,
    sectionId: params.sectionId,
    delta: params.qty,
    rawCode: params.rawCode,
    parsedCode: params.parsedCode,
    deviceName: params.deviceName,
    source: params.source,
  });

  return {
    session: res.session,
    newSectionQty: res.newSectionQty,
    newTotalQty: res.newTotalQty,
  };
}

export function addUnknownBarcodeAndCount(
  session: StocktakeSession,
  params: {
    parsedCode: string;
    rawCode: string;
    qty: number;
    sectionId: string;
    deviceName: string;
    source: StocktakeScanEvent['source'];
    customName?: string;
  }
): {
  session: StocktakeSession;
  product: StocktakeCatalogProduct;
  newSectionQty: number;
  newTotalQty: number;
} {
  const index = buildCatalogBarcodeIndex(session.products);
  const match = matchCodeInBarcodeIndex(params.parsedCode || params.rawCode, index);
  if (match.productKey) {
    const existing = session.products.find((p) => p.key === match.productKey)!;
    const res = applyProductCountDelta(session, {
      productKey: existing.key,
      sectionId: params.sectionId,
      delta: params.qty,
      rawCode: params.rawCode,
      parsedCode: match.parsed.code,
      deviceName: params.deviceName,
      source: params.source,
    });
    return {
      session: res.session,
      product: existing,
      newSectionQty: res.newSectionQty,
      newTotalQty: res.newTotalQty,
    };
  }

  const cleanCode = params.parsedCode || params.rawCode;
  const safeId = cleanCode.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || String(Date.now());
  const unknownProduct: StocktakeCatalogProduct = {
    key: `u_${safeId}`,
    name: params.customName || `صنف غير معرّف (${cleanCode})`,
    code: cleanCode,
    barcode: cleanCode,
    gtin: /^\d{14}$/.test(cleanCode) ? cleanCode : undefined,
    category: 'غير معرّف',
    salePrice: 0,
    costPrice: 0,
    systemStock: 0,
    isUnknown: true,
  };

  const res = addCatalogProductAndCount(session, unknownProduct, {
    sectionId: params.sectionId,
    qty: params.qty,
    rawCode: params.rawCode,
    parsedCode: cleanCode,
    deviceName: params.deviceName,
    source: params.source,
  });

  return {
    session: res.session,
    product: unknownProduct,
    newSectionQty: res.newSectionQty,
    newTotalQty: res.newTotalQty,
  };
}

export function toggleItemLockInSession(
  session: StocktakeSession,
  productKey: string,
  forceState?: boolean,
  sectionId?: string
): StocktakeSession {
  const prevRec: StocktakeItemRecord = session.records[productKey] || {
    sectionCounts: {},
    lockedSections: {},
    explicitlyCounted: false,
    locked: false,
  };
  const now = Date.now();

  if (sectionId) {
    const nextLockedSections: Record<string, boolean> = { ...(prevRec.lockedSections || {}) };
    if (prevRec.locked && Object.keys(nextLockedSections).length === 0) {
      for (const sid of Object.keys(prevRec.sectionCounts)) {
        if ((prevRec.sectionCounts[sid] || 0) > 0) nextLockedSections[sid] = true;
      }
    }
    const curSecLocked = Boolean(nextLockedSections[sectionId]);
    const nextSecLocked = forceState !== undefined ? forceState : !curSecLocked;
    if (nextSecLocked) nextLockedSections[sectionId] = true;
    else delete nextLockedSections[sectionId];
    const anyLocked = Object.values(nextLockedSections).some(Boolean);
    return {
      ...session,
      updatedAt: now,
      records: {
        ...session.records,
        [productKey]: {
          ...prevRec,
          lockedSections: nextLockedSections,
          explicitlyCounted: nextSecLocked ? true : prevRec.explicitlyCounted,
          locked: anyLocked,
          lockedAt: anyLocked ? now : undefined,
        },
      },
    };
  }

  const nextLocked = forceState !== undefined ? forceState : !prevRec.locked;
  const nextLockedSections: Record<string, boolean> = {};
  if (nextLocked) {
    for (const [sid, qty] of Object.entries(prevRec.sectionCounts)) {
      if ((Number(qty) || 0) > 0) nextLockedSections[sid] = true;
    }
  }
  return {
    ...session,
    updatedAt: now,
    records: {
      ...session.records,
      [productKey]: {
        ...prevRec,
        lockedSections: nextLockedSections,
        explicitlyCounted: nextLocked ? true : prevRec.explicitlyCounted,
        locked: nextLocked,
        lockedAt: nextLocked ? now : undefined,
      },
    },
  };
}

export function lockAllCountedInSession(
  session: StocktakeSession,
  sectionId?: string
): StocktakeSession {
  const now = Date.now();
  const nextRecords: Record<string, StocktakeItemRecord> = { ...session.records };
  for (const [key, rec] of Object.entries(nextRecords)) {
    const total = Object.values(rec.sectionCounts).reduce((a, b) => a + (Number(b) || 0), 0);
    if (sectionId) {
      if ((rec.sectionCounts[sectionId] || 0) > 0) {
        const nextLs = { ...(rec.lockedSections || {}), [sectionId]: true };
        nextRecords[key] = {
          ...rec,
          lockedSections: nextLs,
          locked: true,
          lockedAt: now,
        };
      }
    } else if (rec.explicitlyCounted || total > 0) {
      const nextLs: Record<string, boolean> = { ...(rec.lockedSections || {}) };
      for (const [sid, qty] of Object.entries(rec.sectionCounts)) {
        if ((Number(qty) || 0) > 0) nextLs[sid] = true;
      }
      nextRecords[key] = {
        ...rec,
        lockedSections: nextLs,
        locked: true,
        lockedAt: now,
      };
    }
  }
  return {
    ...session,
    updatedAt: now,
    records: nextRecords,
  };
}

export function addSectionToSession(
  session: StocktakeSession,
  name: string
): { session: StocktakeSession; section: StocktakeSection } {
  const clean = name.trim() || `رف ${session.sections.length + 1}`;
  const sec: StocktakeSection = {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    createdAt: Date.now(),
    order: session.sections.length + 1,
  };
  return {
    section: sec,
    session: {
      ...session,
      updatedAt: Date.now(),
      sections: [...session.sections, sec],
      activeSectionId: sec.id,
    },
  };
}

export function renameSectionInSession(
  session: StocktakeSession,
  sectionId: string,
  newName: string
): StocktakeSession {
  const clean = newName.trim();
  if (!clean) return session;
  return {
    ...session,
    updatedAt: Date.now(),
    sections: session.sections.map((s) => (s.id === sectionId ? { ...s, name: clean } : s)),
  };
}

export function deleteSectionFromSession(
  session: StocktakeSession,
  sectionId: string
): StocktakeSession {
  if (session.sections.length <= 1) return session;
  const remaining = session.sections.filter((s) => s.id !== sectionId);
  const nextRecords: Record<string, StocktakeItemRecord> = {};
  for (const [k, rec] of Object.entries(session.records)) {
    const nextSecCounts = { ...rec.sectionCounts };
    delete nextSecCounts[sectionId];
    const nextLockedSections = { ...(rec.lockedSections || {}) };
    delete nextLockedSections[sectionId];
    const anyLocked = Object.values(nextLockedSections).some(Boolean);
    nextRecords[k] = {
      ...rec,
      sectionCounts: nextSecCounts,
      lockedSections: nextLockedSections,
      locked: anyLocked,
      lockedAt: anyLocked ? rec.lockedAt : undefined,
    };
  }
  return {
    ...session,
    updatedAt: Date.now(),
    sections: remaining,
    activeSectionId:
      session.activeSectionId === sectionId ? remaining[0].id : session.activeSectionId,
    records: nextRecords,
  };
}
