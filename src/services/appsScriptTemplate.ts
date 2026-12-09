export const GOOGLE_APPS_SCRIPT_CODE = `/**
 * INVENTORY & MANUFACTURING ERP SYSTEM - Google Apps Script Backend (V8)
 * Primary Database: Google Sheets (Bound Spreadsheet)
 * Currency: BDT | Date Format: DD-MM-YYYY
 */

const SHEETS = {
  RAW_MATERIALS: 'RawMaterials',
  PRODUCTS: 'Products',
  BOMS: 'BOMs',
  PRODUCTION: 'ProductionOrders',
  TRANSACTIONS: 'Transactions',
  EXPENSES: 'Expenses',
  USERS: 'Users'
};

function setupDatabase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const schemas = {
    [SHEETS.RAW_MATERIALS]: ['id','code','name','category','description','unit','minStock','maxStock','reorderLevel','purchasePrice','averageCost','supplierName','supplierContact','warehouse','openingStock','currentStock','status','imageUrl','updatedAt'],
    [SHEETS.PRODUCTS]: ['id','productId','code','name','category','subcategory','description','imageUrl','unit','size','color','model','sku','barcode','sellingPrice','productionCost','minStock','openingStock','currentStock','warehouse','status','updatedAt'],
    [SHEETS.BOMS]: ['id','bomCode','productId','productCode','productName','version','effectiveDate','status','approvedBy','overheadCostPerUnit','itemsJson','notes'],
    [SHEETS.PRODUCTION]: ['id','orderNumber','productionDate','productId','productName','bomId','bomVersion','plannedQty','actualProducedQty','wastageQty','startDate','expectedCompletionDate','completedDate','supervisor','assignedWorkers','productionWarehouse','rawMaterialWarehouse','status','notes'],
    [SHEETS.TRANSACTIONS]: ['id','refNumber','date','type','itemType','itemId','itemName','quantity','unit','unitPrice','totalAmount','counterparty','paymentStatus','paidAmount','warehouse','notes'],
    [SHEETS.EXPENSES]: ['id','refNumber','date','category','description','amount','paymentMethod','status'],
    [SHEETS.USERS]: ['email','name','role','active']
  };

  Object.keys(schemas).forEach(function(sheetName) {
    let sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow(schemas[sheetName]);
      sheet.getRange(1, 1, 1, schemas[sheetName].length).setFontWeight('bold').setBackground('#0F172A').setFontColor('#FFFFFF');
      sheet.setFrozenRows(1);
    }
  });
}

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'getAll';
  if (action === 'getAll') {
    return jsonResponse({
      ok: true,
      rawMaterials: readSheetObjects(SHEETS.RAW_MATERIALS),
      products: readSheetObjects(SHEETS.PRODUCTS),
      boms: readSheetObjects(SHEETS.BOMS),
      productionOrders: readSheetObjects(SHEETS.PRODUCTION),
      transactions: readSheetObjects(SHEETS.TRANSACTIONS),
      expenses: readSheetObjects(SHEETS.EXPENSES)
    });
  }
  return jsonResponse({ ok: false, error: 'Unknown action' });
}

function doPost(e) {
  const payload = JSON.parse(e.postData.contents || '{}');
  const userEmail = Session.getActiveUser().getEmail();
  if (!checkPermission(userEmail, payload.action)) {
    return jsonResponse({ ok: false, error: 'Unauthorized role action' });
  }
  if (payload.action === 'upsertRow' && payload.sheet && payload.row) {
    upsertRowById(payload.sheet, payload.row);
    return jsonResponse({ ok: true });
  }
  if (payload.action === 'deleteRow' && payload.sheet && payload.id) {
    deleteRowById(payload.sheet, payload.id);
    return jsonResponse({ ok: true });
  }
  return jsonResponse({ ok: false, error: 'Unsupported POST action' });
}

function generatePDFReport(sheetName, title) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) throw new Error('Sheet not found: ' + sheetName);
  const blob = ss.getAs('application/pdf').setName(title + '.pdf');
  const file = DriveApp.createFile(blob);
  return file.getUrl();
}

function readSheetObjects(sheetName) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sheet) return [];
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0];
  return data.slice(1).map(function(row) {
    const obj = {};
    headers.forEach(function(h, i) { obj[h] = row[i]; });
    return obj;
  });
}

function upsertRowById(sheetName, rowObj) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const idIdx = headers.indexOf('id');
  const values = headers.map(function(h) { return rowObj[h] !== undefined ? rowObj[h] : ''; });
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][idIdx]) === String(rowObj.id)) {
      sheet.getRange(r + 1, 1, 1, values.length).setValues([values]);
      return;
    }
  }
  sheet.appendRow(values);
}

function deleteRowById(sheetName, id) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  const data = sheet.getDataRange().getValues();
  const idIdx = data[0].indexOf('id');
  for (var r = data.length - 1; r >= 1; r--) {
    if (String(data[r][idIdx]) === String(id)) {
      sheet.deleteRow(r + 1);
      return;
    }
  }
}

function checkPermission(email, action) {
  if (!email) return true; // Bound web app owner fallback
  const users = readSheetObjects(SHEETS.USERS);
  if (users.length === 0) return true;
  const user = users.find(function(u) { return String(u.email).toLowerCase() === email.toLowerCase(); });
  if (!user || user.active === false) return false;
  if (user.role === 'Viewer') return false;
  return true;
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;
