import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { DashboardMetrics, ERPState } from '../types/erp';
import { formatDateDDMMYYYY, formatNumber } from '../utils/erpCalculations';

export function exportFullERPToExcel(state: ERPState, metrics: DashboardMetrics, filename = 'ERP_Workbook_Report.xlsx'): void {
  const wb = XLSX.utils.book_new();

  const kpiRows = [
    { Metric: 'Total Products', Value: metrics.totalProducts },
    { Metric: 'Total Raw Materials', Value: metrics.totalRawMaterials },
    { Metric: 'Finished Goods Total Qty', Value: metrics.totalFinishedGoodsQty },
    { Metric: 'Total Stock Value (BDT)', Value: metrics.totalStockValue },
    { Metric: 'Total Purchase (BDT)', Value: metrics.totalPurchase },
    { Metric: 'Total Sales (BDT)', Value: metrics.totalSales },
    { Metric: 'Total Production Qty', Value: metrics.totalProductionQty },
    { Metric: 'Production Pending', Value: metrics.productionPendingCount },
    { Metric: 'Production Completed', Value: metrics.productionCompletedCount },
    { Metric: 'Total Stock In Qty', Value: metrics.totalStockInQty },
    { Metric: 'Total Stock Out Qty', Value: metrics.totalStockOutQty },
    { Metric: 'Total Stock Damage Qty', Value: metrics.totalStockDamageQty },
    { Metric: 'Total Wastage Qty', Value: metrics.totalWastageQty },
    { Metric: 'Total Receivables (BDT)', Value: metrics.totalReceivables },
    { Metric: 'Total Payables (BDT)', Value: metrics.totalPayables },
    { Metric: 'Total Expenses (BDT)', Value: metrics.totalExpenses },
    { Metric: 'Net Profit (BDT)', Value: metrics.netProfit },
    { Metric: 'Low Stock Alerts', Value: metrics.lowStockAlerts },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(kpiRows), 'Dashboard_KPIs');

  const rmRows = state.rawMaterials.map((rm) => ({
    Code: rm.code,
    Name: rm.name,
    Category: rm.category,
    Unit: rm.unit,
    Current_Stock: rm.currentStock,
    Reorder_Level: rm.reorderLevel,
    Average_Cost_BDT: rm.averageCost,
    Valuation_BDT: Number((rm.currentStock * rm.averageCost).toFixed(2)),
    Supplier: rm.supplierName,
    Warehouse: rm.warehouse,
    Status: rm.status,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rmRows), 'Raw_Materials');

  const prodRows = state.products.map((p) => ({
    Code: p.code,
    SKU: p.sku,
    Name: p.name,
    Category: p.category,
    Subcategory: p.subcategory,
    Unit: p.unit,
    Current_Stock: p.currentStock,
    Production_Cost_BDT: p.productionCost,
    Selling_Price_BDT: p.sellingPrice,
    Warehouse: p.warehouse,
    Status: p.status,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(prodRows), 'Products');

  const orderRows = state.productionOrders.map((o) => ({
    Order_Number: o.orderNumber,
    Date: formatDateDDMMYYYY(o.productionDate),
    Product: o.productName,
    BOM_Version: o.bomVersion,
    Planned_Qty: o.plannedQty,
    Produced_Qty: o.actualProducedQty,
    Wastage_Qty: o.wastageQty,
    Supervisor: o.supervisor,
    Status: o.status,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(orderRows), 'Production_Orders');

  const txRows = state.transactions.map((t) => ({
    Ref: t.refNumber,
    Date: formatDateDDMMYYYY(t.date),
    Type: t.type,
    Item: t.itemName,
    Quantity: t.quantity,
    Unit: t.unit,
    Total_BDT: t.totalAmount,
    Party: t.counterparty,
    Payment_Status: t.paymentStatus,
    Warehouse: t.warehouse,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows), 'Transactions');

  XLSX.writeFile(wb, filename);
}

export function exportRowsToExcel(
  sheetName: string,
  rows: Record<string, string | number>[],
  filename: string
): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename);
}

export function exportTableToPDF(
  reportTitle: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  filename: string
): void {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait' });
  doc.setFontSize(14);
  doc.text('INVENTORY & MANUFACTURING ERP SYSTEM', 14, 16);
  doc.setFontSize(11);
  doc.text(reportTitle, 14, 23);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`${subtitle} | Generated: ${formatDateDDMMYYYY(new Date().toISOString())}`, 14, 29);

  autoTable(doc, {
    startY: 34,
    head: [headers],
    body: rows.map((r) => r.map((cell) => (typeof cell === 'number' ? formatNumber(cell) : String(cell)))),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  doc.save(filename);
}
