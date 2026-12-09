import type {
  BillOfMaterials,
  ERPState,
  ExpenseRecord,
  ProductionOrder,
  Product,
  RawMaterial,
  StockTransaction,
} from '../types/erp';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';

export const ERP_SHEET_TABS = [
  'RawMaterials',
  'Products',
  'BOMs',
  'ProductionOrders',
  'Transactions',
  'Expenses',
  'Config',
] as const;

export interface SpreadsheetSummary {
  id: string;
  name: string;
  modifiedTime?: string;
}

async function fetchJson<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    const msg = data?.error?.message || `Google API request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function listErpSpreadsheets(token: string): Promise<SpreadsheetSummary[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const res = await fetchJson<{ files?: SpreadsheetSummary[] }>(
    `${DRIVE_API}?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=20`,
    token
  );
  return res.files || [];
}

export async function createErpSpreadsheet(
  token: string,
  title: string,
  initialState: ERPState
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const payload = {
    properties: { title },
    sheets: ERP_SHEET_TABS.map((tabTitle) => ({
      properties: { title: tabTitle },
    })),
  };

  const created = await fetchJson<{ spreadsheetId: string; spreadsheetUrl: string }>(
    SHEETS_API,
    token,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );

  await pushErpStateToSheet(token, created.spreadsheetId, initialState);
  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
  };
}

function serializeStateToTabRows(state: ERPState): Record<(typeof ERP_SHEET_TABS)[number], (string | number)[][]> {
  return {
    RawMaterials: [
      [
        'id', 'code', 'name', 'category', 'description', 'unit', 'minStock', 'maxStock',
        'reorderLevel', 'purchasePrice', 'averageCost', 'supplierName', 'supplierContact',
        'warehouse', 'openingStock', 'currentStock', 'status', 'imageUrl', 'updatedAt',
      ],
      ...state.rawMaterials.map((rm) => [
        rm.id, rm.code, rm.name, rm.category, rm.description, rm.unit, rm.minStock, rm.maxStock,
        rm.reorderLevel, rm.purchasePrice, rm.averageCost, rm.supplierName, rm.supplierContact,
        rm.warehouse, rm.openingStock, rm.currentStock, rm.status, rm.imageUrl || '', rm.updatedAt,
      ]),
    ],
    Products: [
      [
        'id', 'productId', 'code', 'name', 'category', 'subcategory', 'description', 'imageUrl',
        'unit', 'size', 'color', 'model', 'sku', 'barcode', 'sellingPrice', 'productionCost',
        'minStock', 'openingStock', 'currentStock', 'warehouse', 'status', 'updatedAt',
      ],
      ...state.products.map((p) => [
        p.id, p.productId, p.code, p.name, p.category, p.subcategory, p.description, p.imageUrl || '',
        p.unit, p.size, p.color, p.model, p.sku, p.barcode, p.sellingPrice, p.productionCost,
        p.minStock, p.openingStock, p.currentStock, p.warehouse, p.status, p.updatedAt,
      ]),
    ],
    BOMs: [
      [
        'id', 'bomCode', 'productId', 'productCode', 'productName', 'version',
        'effectiveDate', 'status', 'approvedBy', 'overheadCostPerUnit', 'itemsJson', 'notes',
      ],
      ...state.boms.map((b) => [
        b.id, b.bomCode, b.productId, b.productCode, b.productName, b.version,
        b.effectiveDate, b.status, b.approvedBy || '', b.overheadCostPerUnit,
        JSON.stringify(b.items), b.notes,
      ]),
    ],
    ProductionOrders: [
      [
        'id', 'orderNumber', 'productionDate', 'productId', 'productName', 'bomId', 'bomVersion',
        'plannedQty', 'actualProducedQty', 'wastageQty', 'startDate', 'expectedCompletionDate',
        'completedDate', 'supervisor', 'assignedWorkers', 'productionWarehouse',
        'rawMaterialWarehouse', 'status', 'notes',
      ],
      ...state.productionOrders.map((o) => [
        o.id, o.orderNumber, o.productionDate, o.productId, o.productName, o.bomId, o.bomVersion,
        o.plannedQty, o.actualProducedQty, o.wastageQty, o.startDate, o.expectedCompletionDate,
        o.completedDate || '', o.supervisor, o.assignedWorkers, o.productionWarehouse,
        o.rawMaterialWarehouse, o.status, o.notes,
      ]),
    ],
    Transactions: [
      [
        'id', 'refNumber', 'date', 'type', 'itemType', 'itemId', 'itemName', 'quantity',
        'unit', 'unitPrice', 'totalAmount', 'counterparty', 'paymentStatus', 'paidAmount',
        'warehouse', 'notes',
      ],
      ...state.transactions.map((t) => [
        t.id, t.refNumber, t.date, t.type, t.itemType, t.itemId, t.itemName, t.quantity,
        t.unit, t.unitPrice, t.totalAmount, t.counterparty, t.paymentStatus, t.paidAmount,
        t.warehouse, t.notes,
      ]),
    ],
    Expenses: [
      ['id', 'refNumber', 'date', 'category', 'description', 'amount', 'paymentMethod', 'status'],
      ...state.expenses.map((e) => [
        e.id, e.refNumber, e.date, e.category, e.description, e.amount, e.paymentMethod, e.status,
      ]),
    ],
    Config: [
      ['key', 'jsonValue'],
      ['warehouses', JSON.stringify(state.warehouses)],
      ['rawMaterialCategories', JSON.stringify(state.rawMaterialCategories)],
      ['productCategories', JSON.stringify(state.productCategories)],
    ],
  };
}

export async function ensureSpreadsheetTabs(token: string, spreadsheetId: string): Promise<string[]> {
  const meta = await fetchJson<{
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(`${SHEETS_API}/${spreadsheetId}?fields=sheets.properties.title`, token);

  const existingTitles = new Set(
    (meta.sheets || []).map((s) => s.properties?.title).filter(Boolean) as string[]
  );

  const missing = ERP_SHEET_TABS.filter((t) => !existingTitles.has(t));
  if (missing.length > 0) {
    await fetchJson(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({ addSheet: { properties: { title } } })),
      }),
    });
  }

  return Array.from(new Set([...existingTitles, ...ERP_SHEET_TABS]));
}

export async function pushErpStateToSheet(
  token: string,
  spreadsheetId: string,
  state: ERPState
): Promise<void> {
  await ensureSpreadsheetTabs(token, spreadsheetId);
  const tabRows = serializeStateToTabRows(state);

  // Clear existing ranges first so deleted rows do not remain as stale artifacts.
  await fetchJson(`${SHEETS_API}/${spreadsheetId}/values:batchClear`, token, {
    method: 'POST',
    body: JSON.stringify({
      ranges: ERP_SHEET_TABS.map((tab) => `${tab}!A1:Z5000`),
    }),
  });

  await fetchJson(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: ERP_SHEET_TABS.map((tab) => ({
        range: `${tab}!A1`,
        majorDimension: 'ROWS',
        values: tabRows[tab],
      })),
    }),
  });
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function str(v: unknown, fallback = ''): string {
  return v !== undefined && v !== null ? String(v) : fallback;
}

export async function pullErpStateFromSheet(
  token: string,
  spreadsheetId: string,
  fallbackState: ERPState
): Promise<{ state: ERPState; title: string }> {
  const meta = await fetchJson<{
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(`${SHEETS_API}/${spreadsheetId}?fields=properties.title,sheets.properties.title`, token);

  const title = meta.properties?.title || 'ERP Spreadsheet';
  const existingTitles = new Set(
    (meta.sheets || []).map((s) => s.properties?.title).filter(Boolean) as string[]
  );

  const tabsToFetch = ERP_SHEET_TABS.filter((t) => existingTitles.has(t));
  if (tabsToFetch.length === 0) {
    throw new Error('Selected spreadsheet does not contain ERP schema tabs yet.');
  }

  const rangeParams = tabsToFetch.map((t) => `ranges=${encodeURIComponent(`${t}!A1:Z5000`)}`).join('&');
  const batchRes = await fetchJson<{
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  }>(`${SHEETS_API}/${spreadsheetId}/values:batchGet?${rangeParams}`, token);

  const mapByTab = new Map<string, string[][]>();
  for (const vr of batchRes.valueRanges || []) {
    const tabName = (vr.range || '').split('!')[0].replace(/^'|'$/g, '');
    mapByTab.set(tabName, vr.values || []);
  }

  const rawRows = (mapByTab.get('RawMaterials') || []).slice(1);
  const rawMaterials: RawMaterial[] =
    rawRows.length > 0
      ? rawRows
          .filter((r) => r[0])
          .map((r) => ({
            id: str(r[0]),
            code: str(r[1]),
            name: str(r[2]),
            category: str(r[3]),
            description: str(r[4]),
            unit: str(r[5], 'KG'),
            minStock: num(r[6]),
            maxStock: num(r[7]),
            reorderLevel: num(r[8]),
            purchasePrice: num(r[9]),
            averageCost: num(r[10]),
            supplierName: str(r[11]),
            supplierContact: str(r[12]),
            warehouse: str(r[13]),
            openingStock: num(r[14]),
            currentStock: num(r[15]),
            status: (str(r[16], 'Active') as RawMaterial['status']),
            imageUrl: str(r[17]) || undefined,
            updatedAt: str(r[18], new Date().toISOString()),
          }))
      : fallbackState.rawMaterials;

  const prodRows = (mapByTab.get('Products') || []).slice(1);
  const products: Product[] =
    prodRows.length > 0
      ? prodRows
          .filter((r) => r[0])
          .map((r) => ({
            id: str(r[0]),
            productId: str(r[1]),
            code: str(r[2]),
            name: str(r[3]),
            category: str(r[4]),
            subcategory: str(r[5]),
            description: str(r[6]),
            imageUrl: str(r[7]) || undefined,
            unit: str(r[8], 'PCS'),
            size: str(r[9]),
            color: str(r[10]),
            model: str(r[11]),
            sku: str(r[12]),
            barcode: str(r[13]),
            sellingPrice: num(r[14]),
            productionCost: num(r[15]),
            minStock: num(r[16]),
            openingStock: num(r[17]),
            currentStock: num(r[18]),
            warehouse: str(r[19]),
            status: (str(r[20], 'Active') as Product['status']),
            updatedAt: str(r[21], new Date().toISOString()),
          }))
      : fallbackState.products;

  const bomRows = (mapByTab.get('BOMs') || []).slice(1);
  const boms: BillOfMaterials[] =
    bomRows.length > 0
      ? bomRows
          .filter((r) => r[0])
          .map((r) => {
            let parsedItems = [];
            try {
              parsedItems = JSON.parse(str(r[10], '[]'));
            } catch {
              parsedItems = [];
            }
            return {
              id: str(r[0]),
              bomCode: str(r[1]),
              productId: str(r[2]),
              productCode: str(r[3]),
              productName: str(r[4]),
              version: str(r[5], 'v1.0'),
              effectiveDate: str(r[6]),
              status: (str(r[7], 'Draft') as BillOfMaterials['status']),
              approvedBy: str(r[8]) || undefined,
              overheadCostPerUnit: num(r[9]),
              items: parsedItems,
              notes: str(r[11]),
            };
          })
      : fallbackState.boms;

  const orderRows = (mapByTab.get('ProductionOrders') || []).slice(1);
  const productionOrders: ProductionOrder[] =
    orderRows.length > 0
      ? orderRows
          .filter((r) => r[0])
          .map((r) => ({
            id: str(r[0]),
            orderNumber: str(r[1]),
            productionDate: str(r[2]),
            productId: str(r[3]),
            productName: str(r[4]),
            bomId: str(r[5]),
            bomVersion: str(r[6]),
            plannedQty: num(r[7]),
            actualProducedQty: num(r[8]),
            wastageQty: num(r[9]),
            startDate: str(r[10]),
            expectedCompletionDate: str(r[11]),
            completedDate: str(r[12]) || undefined,
            supervisor: str(r[13]),
            assignedWorkers: str(r[14]),
            productionWarehouse: str(r[15]),
            rawMaterialWarehouse: str(r[16]),
            status: (str(r[17], 'Planned') as ProductionOrder['status']),
            notes: str(r[18]),
          }))
      : fallbackState.productionOrders;

  const txRows = (mapByTab.get('Transactions') || []).slice(1);
  const transactions: StockTransaction[] =
    txRows.length > 0
      ? txRows
          .filter((r) => r[0])
          .map((r) => ({
            id: str(r[0]),
            refNumber: str(r[1]),
            date: str(r[2]),
            type: str(r[3]) as StockTransaction['type'],
            itemType: (str(r[4], 'product') as 'raw_material' | 'product'),
            itemId: str(r[5]),
            itemName: str(r[6]),
            quantity: num(r[7]),
            unit: str(r[8]),
            unitPrice: num(r[9]),
            totalAmount: num(r[10]),
            counterparty: str(r[11]),
            paymentStatus: (str(r[12], 'Paid') as StockTransaction['paymentStatus']),
            paidAmount: num(r[13]),
            warehouse: str(r[14]),
            notes: str(r[15]),
          }))
      : fallbackState.transactions;

  const expRows = (mapByTab.get('Expenses') || []).slice(1);
  const expenses: ExpenseRecord[] =
    expRows.length > 0
      ? expRows
          .filter((r) => r[0])
          .map((r) => ({
            id: str(r[0]),
            refNumber: str(r[1]),
            date: str(r[2]),
            category: str(r[3]),
            description: str(r[4]),
            amount: num(r[5]),
            paymentMethod: str(r[6]),
            status: (str(r[7], 'Paid') as ExpenseRecord['status']),
          }))
      : fallbackState.expenses;

  let warehouses = fallbackState.warehouses;
  let rawMaterialCategories = fallbackState.rawMaterialCategories;
  let productCategories = fallbackState.productCategories;

  const cfgRows = (mapByTab.get('Config') || []).slice(1);
  for (const r of cfgRows) {
    try {
      if (r[0] === 'warehouses' && r[1]) warehouses = JSON.parse(r[1]);
      if (r[0] === 'rawMaterialCategories' && r[1]) rawMaterialCategories = JSON.parse(r[1]);
      if (r[0] === 'productCategories' && r[1]) productCategories = JSON.parse(r[1]);
    } catch {
      // Keep fallback on malformed config row
    }
  }

  return {
    title,
    state: {
      rawMaterials,
      products,
      boms,
      productionOrders,
      transactions,
      expenses,
      warehouses,
      rawMaterialCategories,
      productCategories,
    },
  };
}
