import type { ColorPaletteId, FontFamilyPreset, SystemSettings } from '../types/erp.ts';

export const COLOR_PALETTES: Record<
  ColorPaletteId,
  {
    label: string;
    primary: string;
    secondary: string;
    gradient: string;
  }
> = {
  'oceanic-aqua': {
    label: 'Oceanic Aqua',
    primary: '#0284c7',
    secondary: '#0d9488',
    gradient: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 48%, #1d4ed8 100%)',
  },
  'midnight-indigo': {
    label: 'Midnight Indigo',
    primary: '#4f46e5',
    secondary: '#0ea5e9',
    gradient: 'linear-gradient(135deg, #6366f1 0%, #4338ca 52%, #1e40af 100%)',
  },
  'emerald-teal': {
    label: 'Emerald Teal',
    primary: '#059669',
    secondary: '#0284c7',
    gradient: 'linear-gradient(135deg, #34d399 0%, #059669 50%, #0f766e 100%)',
  },
  'violet-mist': {
    label: 'Soft Violet',
    primary: '#7c3aed',
    secondary: '#06b6d4',
    gradient: 'linear-gradient(135deg, #a78bfa 0%, #7c3aed 48%, #4338ca 100%)',
  },
  'royal-cobalt': {
    label: 'Royal Cobalt',
    primary: '#2563eb',
    secondary: '#38bdf8',
    gradient: 'linear-gradient(135deg, #60a5fa 0%, #2563eb 50%, #1e3a8a 100%)',
  },
};

export const FONT_PRESETS: Record<
  FontFamilyPreset,
  {
    label: string;
    display: string;
    sans: string;
  }
> = {
  'jakarta-dm': {
    label: 'Plus Jakarta Sans + DM Sans',
    display: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
    sans: '"DM Sans", -apple-system, BlinkMacSystemFont, sans-serif',
  },
  manrope: {
    label: 'Manrope Modern',
    display: '"Manrope", "Plus Jakarta Sans", sans-serif',
    sans: '"Manrope", "DM Sans", sans-serif',
  },
  outfit: {
    label: 'Outfit Geometric',
    display: '"Outfit", "Plus Jakarta Sans", sans-serif',
    sans: '"DM Sans", -apple-system, sans-serif',
  },
  'public-sans': {
    label: 'Public Sans Enterprise',
    display: '"Plus Jakarta Sans", sans-serif',
    sans: '"Public Sans", "DM Sans", sans-serif',
  },
};

export const DEFAULT_MARKETING_PERSONNEL: string[] = [
  '01. Md. Rafiqul Islam',
  '02. Md. Kamrul Hasan',
  '03. Md. Tariqul Islam',
  '04. Md. Jahangir Alam',
  '05. Md. Nasir Uddin',
  '06. Md. Mahbubur Rahman',
  '07. Md. Sohel Rana',
  '08. Md. Habibur Rahman',
  '09. Md. Aminul Islam',
  '10. Md. Monirul Islam',
  '11. Md. Shakil Ahmed',
  '12. Md. Faruque Hossain',
  '13. Md. Anwar Hossain',
  '14. Md. Delwar Hossain',
  '15. Md. Mizanur Rahman',
  '16. Md. Ashraful Alam',
  '17. Md. Nazrul Islam',
  '18. Md. Shafiqul Islam',
  '19. Md. Zakir Hossain',
  '20. Md. Touhidul Islam',
  '21. Md. Rubel Mia',
  '22. Md. Imran Hossain',
];

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  general: {
    systemTitle: 'T-ONE International ERP',
    shortBrand: 'T-ONE ERP',
    companyAName: 'T-ONE International Company Limited',
    companyBName: 'T-ONE 2 International Company Limited',
    currencySymbol: '৳',
    dateFormat: 'DD-MM-YYYY',
    timezone: 'Asia/Dhaka',
    defaultLanguage: 'en',
    marketingPersonnel: DEFAULT_MARKETING_PERSONNEL,
  },
  appearance: {
    themeMode: 'light',
    paletteId: 'oceanic-aqua',
    primaryColor: '#0284c7',
    secondaryColor: '#0d9488',
    accentGradient: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 48%, #1d4ed8 100%)',
    watercolorEffects: true,
    liquidGlassEffects: true,
    waterDropButtons: true,
    glassTransparency: 76,
    blurIntensity: 22,
    cardOpacity: 78,
    borderRadius: 20,
    shadowIntensity: 'medium',
    iconStyle: 'glass-container',
    fontFamily: 'jakarta-dm',
    fontSize: 'standard',
  },
  navigation: {
    sidebarStyle: 'frosted-glass',
    layout: 'sidebar',
    showCompanyBadge: true,
    visibleModules: {
      dashboard: true,
      sales: true,
      purchases: true,
      raw_materials: true,
      products: true,
      bom: true,
      production: true,
      transactions: true,
      advances: true,
      sheets_sync: true,
    },
  },
  dashboard: {
    showKpiCards: true,
    showCharts: true,
    showLowStockAlerts: true,
    showWarehousePanel: true,
    cardDensity: 'comfortable',
  },
  dataDisplay: {
    decimalPlaces: 2,
    tableDensity: 'normal',
    showSkuColumn: true,
    showBarcodeColumn: false,
  },
  notifications: {
    enableLowStockBadge: true,
    enableActionToasts: true,
    enableSoundChime: false,
    confirmDestructiveActions: true,
  },
  permissions: {
    viewModeCanSeeFinancials: true,
    viewModeCanExport: true,
    viewModeCanAccessSheetsView: true,
    adminSessionTimeoutMinutes: 30,
  },
};
