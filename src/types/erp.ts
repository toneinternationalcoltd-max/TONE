export type Language = 'en' | 'bn' | 'zh';

export type UserRole = 'Viewer' | 'Admin';

export type DateFilterPreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'prev_month'
  | 'this_year'
  | 'custom';

export type NavigationTab =
  | 'dashboard'
  | 'sales'
  | 'purchases'
  | 'raw_materials'
  | 'products'
  | 'bom'
  | 'production'
  | 'transactions'
  | 'advances'
  | 'sheets_sync'
  | 'admin_panel';

export type ThemeMode = 'light' | 'dark';
export type ColorPaletteId = 'oceanic-aqua' | 'midnight-indigo' | 'emerald-teal' | 'violet-mist' | 'royal-cobalt';
export type IconStyleMode = 'glass-container' | 'soft-gradient' | 'minimal';
export type SidebarStyleMode = 'frosted-glass' | 'elevated-solid' | 'compact-rail';
export type NavLayoutMode = 'sidebar' | 'top-tabs';
export type FontFamilyPreset = 'jakarta-dm' | 'manrope' | 'outfit' | 'public-sans';
export type FontSizePreset = 'compact' | 'standard' | 'comfortable';

export interface SystemSettings {
  general: {
    systemTitle: string;
    shortBrand: string;
    companyAName: string;
    companyBName: string;
    currencySymbol: string;
    dateFormat: 'DD-MM-YYYY' | 'YYYY-MM-DD';
    timezone: string;
    defaultLanguage: Language;
    marketingPersonnel: string[];
  };
  appearance: {
    themeMode: ThemeMode;
    paletteId: ColorPaletteId;
    primaryColor: string;
    secondaryColor: string;
    accentGradient: string;
    watercolorEffects: boolean;
    liquidGlassEffects: boolean;
    waterDropButtons: boolean;
    glassTransparency: number; // 40 - 95
    blurIntensity: number; // 8 - 32 px
    cardOpacity: number; // 50 - 95
    borderRadius: number; // 8 - 24 px
    shadowIntensity: 'subtle' | 'medium' | 'deep';
    iconStyle: IconStyleMode;
    fontFamily: FontFamilyPreset;
    fontSize: FontSizePreset;
  };
  navigation: {
    sidebarStyle: SidebarStyleMode;
    layout: NavLayoutMode;
    showCompanyBadge: boolean;
    visibleModules: Record<Exclude<NavigationTab, 'admin_panel'>, boolean>;
  };
  dashboard: {
    showKpiCards: boolean;
    showCharts: boolean;
    showLowStockAlerts: boolean;
    showWarehousePanel: boolean;
    cardDensity: 'compact' | 'comfortable';
  };
  dataDisplay: {
    decimalPlaces: 0 | 2;
    tableDensity: 'compact' | 'normal';
    showSkuColumn: boolean;
    showBarcodeColumn: boolean;
  };
  notifications: {
    enableLowStockBadge: boolean;
    enableActionToasts: boolean;
    enableSoundChime: boolean;
    confirmDestructiveActions: boolean;
  };
  permissions: {
    viewModeCanSeeFinancials: boolean;
    viewModeCanExport: boolean;
    viewModeCanAccessSheetsView: boolean;
    adminSessionTimeoutMinutes: number;
  };
  updatedAt?: string;
}

export type MaterialStatus = 'Active' | 'Low Stock' | 'Out of Stock' | 'Inactive';
export type ProductStatus = 'Active' | 'Low Stock' | 'Out of Stock' | 'Discontinued';
export type BOMStatus = 'Draft' | 'Pending Approval' | 'Approved' | 'Archived';
export type ProductionStatus = 'Planned' | 'In Progress' | 'Completed' | 'Cancelled';

export interface RawMaterial {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  unit: string;
  minStock: number;
  maxStock: number;
  reorderLevel: number;
  purchasePrice: number;
  averageCost: number;
  supplierName: string;
  supplierContact: string;
  warehouse: string;
  openingStock: number;
  currentStock: number;
  status: MaterialStatus;
  imageUrl?: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  productId: string;
  code: string;
  name: string;
  category: string;
  subcategory: string;
  description: string;
  imageUrl?: string;
  unit: string;
  size: string;
  color: string;
  model: string;
  sku: string;
  barcode: string;
  sellingPrice: number;
  productionCost: number;
  minStock: number;
  openingStock: number;
  currentStock: number;
  warehouse: string;
  status: ProductStatus;
  updatedAt: string;
}

export interface BOMItem {
  id: string;
  rawMaterialId: string;
  rawMaterialCode: string;
  rawMaterialName: string;
  requiredQty: number;
  unit: string;
  unitCost: number;
  wastagePercent: number;
}

export interface BillOfMaterials {
  id: string;
  bomCode: string;
  productId: string;
  productCode: string;
  productName: string;
  version: string;
  effectiveDate: string;
  status: BOMStatus;
  approvedBy?: string;
  overheadCostPerUnit: number;
  items: BOMItem[];
  notes: string;
}

export interface ProductionOrder {
  id: string;
  orderNumber: string;
  productionDate: string;
  productId: string;
  productName: string;
  bomId: string;
  bomVersion: string;
  plannedQty: number;
  actualProducedQty: number;
  wastageQty: number;
  startDate: string;
  expectedCompletionDate: string;
  completedDate?: string;
  supervisor: string;
  assignedWorkers: string;
  productionWarehouse: string;
  rawMaterialWarehouse: string;
  status: ProductionStatus;
  notes: string;
}

export type TransactionType =
  | 'Purchase'
  | 'Sale'
  | 'Stock In'
  | 'Stock Out'
  | 'Damage'
  | 'Wastage'
  | 'Production Issue'
  | 'Production Output';

export type SalesBillPrefix = 'C' | 'D' | 'L' | 'H' | 'P';

export interface SalesBillLineItem {
  itemId: string;
  itemName: string;
  category?: string;
  isCustom?: boolean;
  quantity: number;
  unit: string;
  unitPrice: number;
  grossAmount?: number;
  commissionPercent?: number;
  commissionAmount?: number;
  total: number;
}

export interface PaymentStepRecord {
  id?: string;
  stepNumber?: number;
  date: string;
  time?: string;
  amount: number;
  paymentMethod?: 'Check' | 'Bank Transfer' | 'Cash' | 'Mobile Banking' | 'Other' | string;
  checkNumber?: string;
  bankName?: string;
  transactionId?: string;
  note?: string;
}

export interface StockTransaction {
  id: string;
  refNumber: string;
  invoiceNumber?: string;
  billPrefix?: SalesBillPrefix;
  date: string;
  type: TransactionType;
  itemType: 'raw_material' | 'product';
  itemId: string;
  itemName: string;
  quantity: number;
  bagQuantity?: number;
  unit: string;
  unitPrice: number;
  grossAmount?: number;
  billCommissionPercent?: number;
  totalCommissionAmount?: number;
  adjustmentAmount?: number;
  adjustmentReason?: string;
  carRentAmount?: number;
  carRentBillsCount?: number;
  carRentAdjustmentNote?: string;
  totalAmount: number;
  counterparty: string;
  dealerAddress?: string;
  dealerPhone?: string;
  marketingPerson?: string;
  dealerDoLimit?: number;
  paymentHistory?: PaymentStepRecord[];
  itemsList?: SalesBillLineItem[];
  paymentStatus: 'Paid' | 'Partial' | 'Pending';
  paidAmount: number;
  warehouse: string;
  notes: string;
}

export interface ExpenseRecord {
  id: string;
  refNumber: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  status: 'Paid' | 'Pending';
}

export interface AdvanceTransactionStep {
  id: string;
  date: string;
  type: 'Advance Given' | 'Withdrawal / Refund' | 'Additional Advance';
  amount: number;
  paymentMethod: string;
  note?: string;
}

export interface AdvanceRecord {
  id: string;
  refNumber: string;
  date: string;
  partyName: string;
  partyType: 'Factory' | 'Supplier' | 'Staff' | 'Marketing';
  totalAdvanced: number;
  totalWithdrawnOrRefunded: number;
  netAdvanceBalance: number;
  status: 'Active' | 'Settled' | 'Partially Refunded';
  history: AdvanceTransactionStep[];
  notes: string;
}

export interface CustomLowStockAlert {
  id: string;
  code: string;
  itemName: string;
  category: 'raw_material' | 'product';
  linkedProducts: string;
  rawMaterialId?: string;
  productId?: string;
  currentStock: number;
  thresholdQty: number;
  unit: string;
  unitCost: number;
  warehouse: string;
  notes: string;
  active: boolean;
  updatedAt: string;
}

export interface ERPState {
  companyId?: string;
  companyName?: string;
  updatedAt?: string;
  rawMaterials: RawMaterial[];
  products: Product[];
  boms: BillOfMaterials[];
  productionOrders: ProductionOrder[];
  transactions: StockTransaction[];
  expenses: ExpenseRecord[];
  advances?: AdvanceRecord[];
  customLowStockAlerts?: CustomLowStockAlert[];
  productCategories: Record<string, string[]>;
  rawMaterialCategories: string[];
  warehouses: string[];
  accounts?: Array<{
    id: string;
    code: string;
    name: string;
    type: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
    balance: number;
    companyId?: string;
  }>;
  vouchers?: Array<{
    id: string;
    voucherNo: string;
    date: string;
    companyId?: string;
    description: string;
    status: string;
    totalAmount: number;
    lines: Array<{
      accountId: string;
      accountName: string;
      debit: number;
      credit: number;
    }>;
  }>;
}

export interface DashboardMetrics {
  totalProducts: number;
  totalRawMaterials: number;
  totalFinishedGoodsQty: number;
  totalStockValue: number;
  totalPurchase: number;
  totalSales: number;
  totalProductionQty: number;
  productionPendingCount: number;
  productionCompletedCount: number;
  totalStockInQty: number;
  totalStockOutQty: number;
  totalStockDamageQty: number;
  totalWastageQty: number;
  totalReceivables: number;
  totalPayables: number;
  totalExpenses: number;
  netProfit: number;
  lowStockAlerts: number;
  pendingPurchaseOrders: number;
  pendingProductionOrders: number;
}
