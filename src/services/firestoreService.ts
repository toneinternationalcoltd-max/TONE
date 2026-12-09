import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  BillOfMaterials,
  CustomLowStockAlert,
  ERPState,
  ExpenseRecord,
  Product,
  ProductionOrder,
  RawMaterial,
  StockTransaction,
  SystemSettings,
} from '../types/erp';
import { mergeSystemSettings } from '../utils/stateSync';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export type ErpRecordKind =
  | 'raw_material'
  | 'product'
  | 'bom'
  | 'production_order'
  | 'transaction'
  | 'expense'
  | 'low_stock_alert';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function getWorkspaceIdForUser(uid: string, companyId = 'tone-intl'): string {
  const companySlug = companyId === 'tone-2-intl' ? 'tone_2_intl' : 'tone_intl';
  return sanitizeId(`ws_${uid}_${companySlug}`);
}

function sanitizePayload(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const entries = Object.entries(obj).slice(0, 40);
  for (const [k, v] of entries) {
    if (v === undefined) continue;
    if (k === 'imageUrl' && typeof v === 'string' && v.startsWith('data:') && v.length > 40000) {
      continue;
    }
    out[k] = v;
  }
  return out;
}

export async function ensureUserWorkspace(
  user: User,
  state: ERPState,
  companyId = state.companyId || 'tone-intl'
): Promise<string> {
  if (!user.emailVerified) {
    throw new Error('Verified Google email is required for cloud database sync.');
  }
  const uid = sanitizeId(user.uid);
  const wsId = getWorkspaceIdForUser(user.uid, companyId);
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;
  const wsPath = `workspaces/${wsId}`;

  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      const isBootstrapAdmin = user.email === 'ToneInternationalcoltd@gmail.com';
      await setDoc(userRef, {
        uid,
        displayName: (user.displayName || user.email || 'ERP Operator').slice(0, 120),
        role: isBootstrapAdmin ? 'Admin' : 'Viewer',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: (user.displayName || user.email || 'ERP Operator').slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  try {
    const privRef = doc(db, 'users', uid, 'private', 'info');
    const privSnap = await getDoc(privRef);
    const email = (user.email || '').slice(0, 254);
    if (email) {
      if (!privSnap.exists()) {
        await setDoc(privRef, {
          uid,
          email,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privRef, {
          email,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }

  try {
    const wsRef = doc(db, 'workspaces', wsId);
    const wsSnap = await getDoc(wsRef);
    const wsName =
      companyId === 'tone-2-intl'
        ? 'T-ONE 2 International Company Limited'
        : 'T-ONE International Company Limited';
    const warehouses = state.warehouses.slice(0, 30).map((w) => w.slice(0, 100));
    const rawMaterialCategories = state.rawMaterialCategories
      .slice(0, 50)
      .map((c) => c.slice(0, 100));
    const productCategories: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(state.productCategories).slice(0, 50)) {
      productCategories[k.slice(0, 80)] = Array.isArray(v)
        ? v.slice(0, 30).map((s) => String(s).slice(0, 80))
        : [];
    }

    if (!wsSnap.exists()) {
      await setDoc(wsRef, {
        ownerId: uid,
        name: wsName,
        currency: 'BDT',
        dateFormat: 'DD-MM-YYYY',
        warehouses,
        rawMaterialCategories,
        productCategories,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(wsRef, {
        name: wsName,
        warehouses,
        rawMaterialCategories,
        productCategories,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }

  return wsId;
}

export async function saveSystemSettingsToFirestore(
  user: User,
  settings: SystemSettings
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const path = `userSettings/${uid}`;
  const cleanSettings = JSON.parse(JSON.stringify(mergeSystemSettings(settings))) as Record<
    string,
    unknown
  >;

  try {
    const ref = doc(db, 'userSettings', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        settings: cleanSettings,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        settings: cleanSettings,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadSystemSettingsFromFirestore(
  user: User
): Promise<SystemSettings | null> {
  if (!user.emailVerified) return null;
  const uid = sanitizeId(user.uid);
  const path = `userSettings/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'userSettings', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (!data?.settings || typeof data.settings !== 'object') return null;
    return mergeSystemSettings(data.settings as Partial<SystemSettings>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadErpWorkspaceFromFirestore(
  user: User,
  fallbackState: ERPState,
  companyId = fallbackState.companyId || 'tone-intl'
): Promise<ERPState | null> {
  if (!user.emailVerified) return null;
  const uid = sanitizeId(user.uid);
  const wsId = getWorkspaceIdForUser(user.uid, companyId);
  const wsPath = `workspaces/${wsId}`;
  const recordsPath = `workspaces/${wsId}/records`;

  let wsSnap;
  try {
    wsSnap = await getDoc(doc(db, 'workspaces', wsId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, wsPath);
  }

  if (!wsSnap.exists()) return null;
  const wsData = wsSnap.data();

  let docsSnap;
  try {
    const q = query(
      collection(db, 'workspaces', wsId, 'records'),
      where('ownerId', '==', uid),
      limit(500)
    );
    docsSnap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, recordsPath);
  }

  const rawMaterials: RawMaterial[] = [];
  const products: Product[] = [];
  const boms: BillOfMaterials[] = [];
  const productionOrders: ProductionOrder[] = [];
  const transactions: StockTransaction[] = [];
  const expenses: ExpenseRecord[] = [];
  const customLowStockAlerts: CustomLowStockAlert[] = [];

  docsSnap.forEach((docSnap) => {
    const data = docSnap.data();
    const payload = data.payload as Record<string, unknown> | undefined;
    if (!payload) return;
    switch (data.kind as ErpRecordKind) {
      case 'raw_material':
        rawMaterials.push(payload as unknown as RawMaterial);
        break;
      case 'product':
        products.push(payload as unknown as Product);
        break;
      case 'bom':
        boms.push(payload as unknown as BillOfMaterials);
        break;
      case 'production_order':
        productionOrders.push(payload as unknown as ProductionOrder);
        break;
      case 'transaction':
        transactions.push(payload as unknown as StockTransaction);
        break;
      case 'expense':
        expenses.push(payload as unknown as ExpenseRecord);
        break;
      case 'low_stock_alert':
        customLowStockAlerts.push(payload as unknown as CustomLowStockAlert);
        break;
      default:
        break;
    }
  });

  if (docsSnap.empty) {
    return null;
  }

  const updatedAtIso =
    typeof wsData.updatedAt?.toDate === 'function'
      ? (wsData.updatedAt.toDate() as Date).toISOString()
      : undefined;

  return {
    ...fallbackState,
    companyId,
    updatedAt: updatedAtIso,
    rawMaterials,
    products,
    boms,
    productionOrders,
    transactions,
    expenses,
    customLowStockAlerts,
    warehouses: Array.isArray(wsData.warehouses)
      ? (wsData.warehouses as string[])
      : fallbackState.warehouses,
    rawMaterialCategories: Array.isArray(wsData.rawMaterialCategories)
      ? (wsData.rawMaterialCategories as string[])
      : fallbackState.rawMaterialCategories,
    productCategories:
      wsData.productCategories && typeof wsData.productCategories === 'object'
        ? (wsData.productCategories as Record<string, string[]>)
        : fallbackState.productCategories,
  };
}

export async function saveErpRecordToFirestore(
  user: User,
  kind: ErpRecordKind,
  recordId: string,
  status: string,
  payload: Record<string, unknown>,
  companyId = 'tone-intl'
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const wsId = getWorkspaceIdForUser(user.uid, companyId);
  const key = sanitizeId(recordId);
  const path = `workspaces/${wsId}/records/${key}`;

  try {
    const ref = doc(db, 'workspaces', wsId, 'records', key);
    const snap = await getDoc(ref);
    const safeStatus = (status || 'Active').slice(0, 48);
    const cleanPayload = sanitizePayload(payload);

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        workspaceId: wsId,
        kind,
        recordKey: key,
        status: safeStatus,
        payload: cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        status: safeStatus,
        payload: cleanPayload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteErpRecordFromFirestore(
  user: User,
  recordId: string,
  companyId = 'tone-intl'
): Promise<void> {
  if (!user.emailVerified) return;
  const wsId = getWorkspaceIdForUser(user.uid, companyId);
  const key = sanitizeId(recordId);
  const path = `workspaces/${wsId}/records/${key}`;
  try {
    await deleteDoc(doc(db, 'workspaces', wsId, 'records', key));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncFullWorkspaceToFirestore(
  user: User,
  state: ERPState,
  companyId = state.companyId || 'tone-intl'
): Promise<number> {
  const wsId = await ensureUserWorkspace(user, state, companyId);
  const uid = sanitizeId(user.uid);
  const recordsPath = `workspaces/${wsId}/records`;

  const allItems: Array<{
    kind: ErpRecordKind;
    id: string;
    status: string;
    payload: Record<string, unknown>;
  }> = [
    ...state.rawMaterials.map((rm) => ({
      kind: 'raw_material' as const,
      id: rm.id,
      status: rm.status,
      payload: rm as unknown as Record<string, unknown>,
    })),
    ...state.products.map((p) => ({
      kind: 'product' as const,
      id: p.id,
      status: p.status,
      payload: p as unknown as Record<string, unknown>,
    })),
    ...state.boms.map((b) => ({
      kind: 'bom' as const,
      id: b.id,
      status: b.status,
      payload: b as unknown as Record<string, unknown>,
    })),
    ...state.productionOrders.map((po) => ({
      kind: 'production_order' as const,
      id: po.id,
      status: po.status,
      payload: po as unknown as Record<string, unknown>,
    })),
    ...state.transactions.map((tx) => ({
      kind: 'transaction' as const,
      id: tx.id,
      status: tx.paymentStatus,
      payload: tx as unknown as Record<string, unknown>,
    })),
    ...state.expenses.map((ex) => ({
      kind: 'expense' as const,
      id: ex.id,
      status: ex.status,
      payload: ex as unknown as Record<string, unknown>,
    })),
    ...(state.customLowStockAlerts || []).map((al) => ({
      kind: 'low_stock_alert' as const,
      id: al.id,
      status: al.active ? 'Active' : 'Inactive',
      payload: al as unknown as Record<string, unknown>,
    })),
  ];

  const batchItems = allItems.slice(0, 450);
  const targetKeys = new Set(batchItems.map((item) => sanitizeId(item.id)));

  try {
    const existingSnap = await getDocs(
      query(collection(db, 'workspaces', wsId, 'records'), where('ownerId', '==', uid), limit(500))
    );
    const batch = writeBatch(db);
    existingSnap.forEach((docSnap) => {
      if (!targetKeys.has(docSnap.id)) {
        batch.delete(docSnap.ref);
      }
    });
    for (const item of batchItems) {
      const key = sanitizeId(item.id);
      const ref = doc(db, 'workspaces', wsId, 'records', key);
      batch.set(ref, {
        ownerId: uid,
        workspaceId: wsId,
        kind: item.kind,
        recordKey: key,
        status: (item.status || 'Active').slice(0, 48),
        payload: sanitizePayload(item.payload),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, recordsPath);
  }

  return batchItems.length;
}
