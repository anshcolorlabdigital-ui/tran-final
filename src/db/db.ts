import {
  Item,
  Party,
  Supplier,
  SupplierOrder,
  Sale,
  Purchase,
  SelfUse,
  StockMovement,
  StockAdjustment,
  User,
  CompanySettings,
  PartyLog,
  SupplierLog,
  PhysicalStockAudit,
  MaintenanceModeState,
  MaintenanceSnapshotSummary
} from '../types';
import {
  INITIAL_COMPANY_SETTINGS,
  INITIAL_USERS,
  INITIAL_PARTIES,
  INITIAL_SUPPLIERS,
  INITIAL_ITEMS,
  INITIAL_ORDERS,
  INITIAL_STOCK_MOVEMENTS,
  INITIAL_SALES
} from './seedData';
import { firestore } from '../services/firebase';
import { normalizeItemPricing } from '../utils/calculations';
import {
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  collection,
  getDocs,
  writeBatch,
  onSnapshot,
  Unsubscribe
} from 'firebase/firestore';

const STORAGE_KEYS = {
  SETTINGS: 'rmms_settings_v1',
  USERS: 'rmms_users_v1',
  PARTIES: 'rmms_parties_v1',
  SUPPLIERS: 'rmms_suppliers_v1',
  ITEMS: 'rmms_items_v1',
  ORDERS: 'rmms_orders_v1',
  SALES: 'rmms_sales_v1',
  PURCHASES: 'rmms_purchases_v1',
  SELF_USES: 'rmms_self_uses_v1',
  STOCK_MOVEMENTS: 'rmms_stock_movements_v1',
  STOCK_ADJUSTMENTS: 'rmms_stock_adjustments_v1',
  PHYSICAL_STOCK_AUDITS: 'rmms_physical_stock_audits_v1',
  PARTY_LOGS: 'rmms_party_logs_v1',
  SUPPLIER_LOGS: 'rmms_supplier_logs_v1',
  INITIALIZED: 'rmms_initialized_v1',
  MAINTENANCE_STATUS: 'rmms_maintenance_status_v1',
  MAINTENANCE_SNAPSHOT: 'rmms_maintenance_snapshot_v1'
};

export interface CloudSyncState {
  status: 'CONNECTED' | 'SYNCING' | 'LOCAL' | 'ERROR';
  lastSync: string | null;
  error?: string | null;
  projectId: string;
}

const memoryStore: Record<string, string> = {};

function safeGetStorage(key: string): string | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage.getItem(key);
  }
  return memoryStore[key] || null;
}

function safeSetStorage(key: string, value: string): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(key, value);
  } else {
    memoryStore[key] = value;
  }
}

function safeRemoveStorage(key: string): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(key);
  } else {
    delete memoryStore[key];
  }
}

type DbChangeListener = () => void;

class DatabaseService {
  private listeners: Set<DbChangeListener> = new Set();
  private unsubs: Unsubscribe[] = [];
  private cloudSyncState: CloudSyncState = {
    status: 'LOCAL',
    lastSync: null,
    error: null,
    projectId: 'acl-inventory-mange-final'
  };

  constructor() {
    this.initDatabase();
    this.initFirestoreSync();
  }

  public subscribe(listener: DbChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach(fn => {
      try {
        fn();
      } catch (err) {
        console.error('Error in DB change listener:', err);
      }
    });
  }

  public getCloudSyncState(): CloudSyncState {
    return { ...this.cloudSyncState };
  }

  private updateSyncSuccess(): void {
    this.cloudSyncState = {
      status: 'CONNECTED',
      lastSync: new Date().toLocaleTimeString(),
      error: null,
      projectId: 'acl-inventory-mange-final'
    };
    this.notify();
  }

  private handleSyncError(err: any): void {
    console.warn('Firestore real-time sync status:', err?.message || err);
    this.cloudSyncState = {
      status: 'LOCAL',
      lastSync: this.cloudSyncState.lastSync,
      error: err?.message || 'Firestore offline or pending connection',
      projectId: 'acl-inventory-mange-final'
    };
    this.notify();
  }

  public async pushDocToFirestore(collectionName: string, docId: string, data: any): Promise<void> {
    try {
      if (typeof window === 'undefined') return;
      const cleanData = JSON.parse(JSON.stringify(data));
      const docRef = doc(firestore, collectionName, String(docId));
      await setDoc(docRef, cleanData, { merge: true });
      this.updateSyncSuccess();
    } catch (err: any) {
      this.handleSyncError(err);
    }
  }

  public async deleteDocFromFirestore(collectionName: string, docId: string): Promise<void> {
    try {
      if (typeof window === 'undefined') return;
      const docRef = doc(firestore, collectionName, String(docId));
      await deleteDoc(docRef);
      this.updateSyncSuccess();
    } catch (err: any) {
      console.warn(`Firestore delete warning for ${collectionName}/${docId}:`, err);
    }
  }

  public async batchDeleteDocs(collectionName: string, docIds: string[]): Promise<void> {
    if (typeof window === 'undefined' || !docIds || docIds.length === 0) return;
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < docIds.length; i += CHUNK_SIZE) {
        const chunk = docIds.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(firestore);
        chunk.forEach(id => {
          if (id) {
            batch.delete(doc(firestore, collectionName, String(id)));
          }
        });
        await batch.commit();
      }
      this.updateSyncSuccess();
    } catch (err: any) {
      console.warn(`Firestore batch delete warning for ${collectionName}:`, err);
    }
  }

  public async batchSetDocs<T extends { id: string }>(collectionName: string, items: T[]): Promise<void> {
    if (typeof window === 'undefined' || !items || items.length === 0) return;
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < items.length; i += CHUNK_SIZE) {
        const chunk = items.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(firestore);
        chunk.forEach(item => {
          if (item && item.id) {
            const cleanData = JSON.parse(JSON.stringify(item));
            batch.set(doc(firestore, collectionName, String(item.id)), cleanData, { merge: true });
          }
        });
        await batch.commit();
      }
      this.updateSyncSuccess();
    } catch (err: any) {
      console.warn(`Firestore batch set warning for ${collectionName}:`, err);
    }
  }

  private initFirestoreSync(): void {
    if (typeof window === 'undefined') return;

    // Clean up any existing listeners before establishing new ones
    this.unsubs.forEach(unsub => {
      try { unsub(); } catch (e) { }
    });
    this.unsubs = [];

    try {
      this.cloudSyncState.status = 'SYNCING';
      this.notify();

      // 1. Real-time listener for Settings
      const settingsUnsub = onSnapshot(doc(firestore, 'app_metadata', 'settings'), (docSnap) => {
        if (docSnap.exists()) {
          const cloudSettings = docSnap.data() as CompanySettings;
          if (cloudSettings) {
            this.set(STORAGE_KEYS.SETTINGS, cloudSettings);
            this.updateSyncSuccess();
          }
        }
      }, (err) => {
        this.handleSyncError(err);
      });
      this.unsubs.push(settingsUnsub);

      // Real-time listener for Maintenance Mode Status
      const maintenanceUnsub = onSnapshot(doc(firestore, 'app_metadata', 'maintenance_status'), (docSnap) => {
        if (docSnap.exists()) {
          const cloudStatus = docSnap.data() as MaintenanceModeState;
          if (cloudStatus) {
            this.set(STORAGE_KEYS.MAINTENANCE_STATUS, cloudStatus);
            this.notify();
          }
        }
      }, (err) => {
        // Silently handled if offline
      });
      this.unsubs.push(maintenanceUnsub);

      // 2. Pure real-time collection synchronization (Firestore is single source of truth)
      const setupCollectionSync = <T extends { id: string }>(
        collectionName: string,
        storageKey: string
      ) => {
        const unsub = onSnapshot(collection(firestore, collectionName), (snapshot) => {
          const cloudDocs = snapshot.docs.map(d => d.data() as T);
          this.set(storageKey, cloudDocs);
          this.updateSyncSuccess();
        }, (err) => {
          this.handleSyncError(err);
        });
        this.unsubs.push(unsub);
      };

      // Set up real-time bidirectional listeners for all master and transaction entities
      setupCollectionSync<Item>('items', STORAGE_KEYS.ITEMS);
      setupCollectionSync<Supplier>('suppliers', STORAGE_KEYS.SUPPLIERS);
      setupCollectionSync<Party>('parties', STORAGE_KEYS.PARTIES);
      setupCollectionSync<Sale>('sales', STORAGE_KEYS.SALES);
      setupCollectionSync<Purchase>('purchases', STORAGE_KEYS.PURCHASES);
      setupCollectionSync<SupplierOrder>('orders', STORAGE_KEYS.ORDERS);
      setupCollectionSync<SelfUse>('self_uses', STORAGE_KEYS.SELF_USES);
      setupCollectionSync<StockAdjustment>('stock_adjustments', STORAGE_KEYS.STOCK_ADJUSTMENTS);
      setupCollectionSync<PartyLog>('party_logs', STORAGE_KEYS.PARTY_LOGS);
      setupCollectionSync<SupplierLog>('supplier_logs', STORAGE_KEYS.SUPPLIER_LOGS);
      setupCollectionSync<User>('users', STORAGE_KEYS.USERS);
      setupCollectionSync<StockMovement>('stock_movements', STORAGE_KEYS.STOCK_MOVEMENTS);
      setupCollectionSync<PhysicalStockAudit>('physical_stock_audits', STORAGE_KEYS.PHYSICAL_STOCK_AUDITS);

    } catch (err: any) {
      this.handleSyncError(err);
    }
  }

  public async pushAllToCloudFirestore(): Promise<boolean> {
    try {
      this.cloudSyncState.status = 'SYNCING';
      this.notify();

      // Push settings
      await setDoc(doc(firestore, 'app_metadata', 'settings'), this.getSettings());

      // Push all collections with fast batches
      await this.batchSetDocs('parties', this.getParties());
      await this.batchSetDocs('items', this.getItems());
      await this.batchSetDocs('suppliers', this.getSuppliers());
      await this.batchSetDocs('orders', this.getOrders());
      await this.batchSetDocs('sales', this.getSales());
      await this.batchSetDocs('purchases', this.getPurchases());
      await this.batchSetDocs('self_uses', this.getSelfUses());
      await this.batchSetDocs('stock_adjustments', this.getStockAdjustments());
      await this.batchSetDocs('physical_stock_audits', this.getPhysicalStockAudits());
      await this.batchSetDocs('party_logs', this.getPartyLogs());
      await this.batchSetDocs('supplier_logs', this.getSupplierLogs());
      await this.batchSetDocs('stock_movements', this.getStockMovements());

      this.cloudSyncState = {
        status: 'CONNECTED',
        lastSync: new Date().toLocaleTimeString(),
        error: null,
        projectId: 'acl-inventory-mange-final'
      };
      this.notify();
      return true;
    } catch (e: any) {
      console.error('Error pushing to Firestore:', e);
      this.cloudSyncState = {
        status: 'ERROR',
        lastSync: this.cloudSyncState.lastSync,
        error: e?.message || 'Failed to push to Cloud Firestore',
        projectId: 'acl-inventory-mange-final'
      };
      this.notify();
      return false;
    }
  }

  public async pullAllFromCloudFirestore(): Promise<{ success: boolean; stats: Record<string, number>; error?: string }> {
    try {
      this.cloudSyncState.status = 'SYNCING';
      this.notify();

      const stats: Record<string, number> = {
        items: 0,
        suppliers: 0,
        parties: 0,
        sales: 0,
        purchases: 0,
        orders: 0,
        self_uses: 0,
        stock_movements: 0,
        stock_adjustments: 0,
        party_logs: 0
      };

      // Pull Settings
      const settingsDoc = await getDoc(doc(firestore, 'app_metadata', 'settings'));
      if (settingsDoc.exists()) {
        const cloudSettings = settingsDoc.data() as CompanySettings;
        if (cloudSettings) this.set(STORAGE_KEYS.SETTINGS, cloudSettings);
      }

      // Helper to pull collection
      const pullCollection = async <T extends { id: string }>(colName: string, storageKey: string, statKey: string) => {
        const snap = await getDocs(collection(firestore, colName));
        const docs = snap.docs.map(d => d.data() as T);
        this.set(storageKey, docs);
        stats[statKey] = docs.length;
      };

      await pullCollection<Item>('items', STORAGE_KEYS.ITEMS, 'items');
      await pullCollection<Supplier>('suppliers', STORAGE_KEYS.SUPPLIERS, 'suppliers');
      await pullCollection<Party>('parties', STORAGE_KEYS.PARTIES, 'parties');
      await pullCollection<Sale>('sales', STORAGE_KEYS.SALES, 'sales');
      await pullCollection<Purchase>('purchases', STORAGE_KEYS.PURCHASES, 'purchases');
      await pullCollection<SupplierOrder>('orders', STORAGE_KEYS.ORDERS, 'orders');
      await pullCollection<SelfUse>('self_uses', STORAGE_KEYS.SELF_USES, 'self_uses');
      await pullCollection<StockMovement>('stock_movements', STORAGE_KEYS.STOCK_MOVEMENTS, 'stock_movements');
      await pullCollection<StockAdjustment>('stock_adjustments', STORAGE_KEYS.STOCK_ADJUSTMENTS, 'stock_adjustments');
      await pullCollection<PartyLog>('party_logs', STORAGE_KEYS.PARTY_LOGS, 'party_logs');
      await pullCollection<SupplierLog>('supplier_logs', STORAGE_KEYS.SUPPLIER_LOGS, 'supplier_logs');

      this.cloudSyncState = {
        status: 'CONNECTED',
        lastSync: new Date().toLocaleTimeString(),
        error: null,
        projectId: 'acl-inventory-mange-final'
      };
      this.notify();
      return { success: true, stats };
    } catch (e: any) {
      console.error('Error pulling from Cloud Firestore:', e);
      this.cloudSyncState = {
        status: 'ERROR',
        lastSync: this.cloudSyncState.lastSync,
        error: e?.message || 'Failed to pull from Cloud Firestore',
        projectId: 'acl-inventory-mange-final'
      };
      this.notify();
      return { success: false, stats: {}, error: e?.message };
    }
  }

  private get<T>(key: string, defaultValue: T): T {
    try {
      const data = safeGetStorage(key);
      if (!data) return defaultValue;
      return JSON.parse(data) as T;
    } catch (e) {
      console.error(`Error reading ${key} from storage:`, e);
      return defaultValue;
    }
  }

  private set<T>(key: string, value: T): void {
    try {
      safeSetStorage(key, JSON.stringify(value));
    } catch (e) {
      console.error(`Error writing ${key} to storage:`, e);
    }
  }

  public initDatabase(forceReset = false): void {
    if (forceReset) {
      this.set(STORAGE_KEYS.SETTINGS, INITIAL_COMPANY_SETTINGS);
      this.set(STORAGE_KEYS.USERS, INITIAL_USERS);
      this.set(STORAGE_KEYS.PARTIES, INITIAL_PARTIES);
      this.set(STORAGE_KEYS.SUPPLIERS, INITIAL_SUPPLIERS);
      this.set(STORAGE_KEYS.ITEMS, INITIAL_ITEMS);
      this.set(STORAGE_KEYS.ORDERS, INITIAL_ORDERS);
      this.set(STORAGE_KEYS.SALES, INITIAL_SALES);
      this.set(STORAGE_KEYS.PURCHASES, []);
      this.set(STORAGE_KEYS.SELF_USES, []);
      this.set(STORAGE_KEYS.STOCK_MOVEMENTS, INITIAL_STOCK_MOVEMENTS);
      this.set(STORAGE_KEYS.STOCK_ADJUSTMENTS, []);
      this.set(STORAGE_KEYS.PARTY_LOGS, []);
      this.pushAllToCloudFirestore().catch(() => { });
      this.notify();
    } else {
      // Ensure basic system settings/users default if missing
      if (!safeGetStorage(STORAGE_KEYS.SETTINGS)) {
        this.set(STORAGE_KEYS.SETTINGS, INITIAL_COMPANY_SETTINGS);
      }
      if (!safeGetStorage(STORAGE_KEYS.USERS)) {
        this.set(STORAGE_KEYS.USERS, INITIAL_USERS);
      }
      // Purge any lingering A2222 test artifacts asynchronously
      this.purgeOrphanedTestItems().catch(() => { });
      this.purgeOrphanLedgerLogs().catch(() => { });
    }
  }

  // --- SETTINGS ---
  public getSettings(): CompanySettings {
    return this.get(STORAGE_KEYS.SETTINGS, INITIAL_COMPANY_SETTINGS);
  }

  public saveSettings(settings: CompanySettings): void {
    this.set(STORAGE_KEYS.SETTINGS, settings);
    this.pushDocToFirestore('app_metadata', 'settings', settings);
    this.notify();
  }

  // --- USERS ---
  public getUsers(): User[] {
    const rawUsers = this.get<User[]>(STORAGE_KEYS.USERS, INITIAL_USERS);
    return rawUsers.map(u => ({
      ...u,
      email: u.email || (u.role === 'ADMIN' ? 'admin@ansh.com' : `${u.username || 'user'}@ansh.com`),
      password: u.password || (u.role === 'ADMIN' ? 'admin' : (u.pin || u.username || '1234'))
    }));
  }

  public saveUser(user: User): void {
    const users = this.getUsers();
    const index = users.findIndex(u => u.id === user.id);
    if (index >= 0) {
      users[index] = user;
    } else {
      users.push(user);
    }
    this.set(STORAGE_KEYS.USERS, users);
    this.pushDocToFirestore('users', user.id, user);
    this.notify();
  }

  public deleteUser(id: string): void {
    const users = this.getUsers().filter(u => u.id !== id);
    this.set(STORAGE_KEYS.USERS, users);
    this.deleteDocFromFirestore('users', id);
    this.notify();
  }

  // --- PARTIES ---
  public getParties(): Party[] {
    return this.get(STORAGE_KEYS.PARTIES, []);
  }

  public getPartyById(id: string): Party | undefined {
    return this.getParties().find(p => p.id === id);
  }

  public saveParty(party: Party): void {
    const parties = this.getParties();
    const index = parties.findIndex(p => p.id === party.id);
    if (index >= 0) {
      parties[index] = party;
    } else {
      parties.push(party);
    }
    this.set(STORAGE_KEYS.PARTIES, parties);
    this.pushDocToFirestore('parties', party.id, party);
    this.notify();
  }

  public deleteParty(id: string): void {
    const parties = this.getParties().filter(p => p.id !== id);
    this.set(STORAGE_KEYS.PARTIES, parties);
    this.deleteDocFromFirestore('parties', id);
    this.notify();
  }

  // --- PARTY LOGS (Customer Ledger Statements) ---
  public getPartyLogs(): PartyLog[] {
    const raw = this.get<PartyLog[]>(STORAGE_KEYS.PARTY_LOGS, []);
    const sales = this.getSales();
    const saleRefMap = new Set<string>();
    sales.forEach(s => {
      saleRefMap.add(s.id.toLowerCase());
      if (s.billNo) saleRefMap.add(s.billNo.trim().toLowerCase());
    });

    const seenSaleRef = new Set<string>();
    const deduplicated: PartyLog[] = [];
    const toDeleteIds: string[] = [];

    for (let i = raw.length - 1; i >= 0; i--) {
      const log = raw[i];
      if (!log || !log.id) continue;

      if (log.type === 'SALE') {
        const ref = (log.refNo || '').trim().toLowerCase();
        const saleId = log.id.startsWith('log-sale-') ? log.id.replace('log-sale-', '').toLowerCase() : '';

        if (sales.length > 0 && !log.refNo?.startsWith('INV-ROLL-')) {
          const exists = (ref && saleRefMap.has(ref)) || (saleId && saleRefMap.has(saleId));
          if (!exists) {
            toDeleteIds.push(log.id);
            continue;
          }
        }

        if (ref) {
          const key = `${log.partyId}_${ref}`;
          if (seenSaleRef.has(key)) {
            toDeleteIds.push(log.id);
            continue;
          }
          seenSaleRef.add(key);
        }
      }
      deduplicated.unshift(log);
    }

    if (toDeleteIds.length > 0) {
      this.set(STORAGE_KEYS.PARTY_LOGS, deduplicated);
      toDeleteIds.forEach(id => {
        this.deleteDocFromFirestore('party_logs', id);
      });
    }

    return deduplicated;
  }

  public getPartyLogsByPartyId(partyId: string): PartyLog[] {
    const party = this.getPartyById(partyId);
    const openingBal = Number(party?.openingBalance) || 0;
    const logs = this.getPartyLogs().filter(l => l.partyId === partyId);
    logs.sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : (a.createdAt > b.createdAt ? 1 : -1)));

    const result: PartyLog[] = [];
    if (openingBal !== 0) {
      const openingDate = party?.openingBalanceDate || (party?.createdAt ? party.createdAt.split('T')[0] : '2026-04-01');
      result.push({
        id: `open-${partyId}`,
        partyId,
        partyName: party?.name || 'Customer',
        date: openingDate,
        type: 'OPENING_BALANCE',
        refNo: 'OPENING-BAL',
        totalAmount: openingBal > 0 ? openingBal : 0,
        paidAmount: openingBal < 0 ? Math.abs(openingBal) : 0,
        balanceChange: openingBal,
        runningBalance: openingBal,
        notes: 'Initial Opening Balance / Previous Dues',
        createdAt: party?.createdAt || new Date().toISOString()
      });
    }

    let running = openingBal;
    logs.forEach(log => {
      running += (Number(log.balanceChange) || 0);
      result.push({
        ...log,
        runningBalance: Number(running.toFixed(2))
      });
    });

    return result;
  }

  public savePartyLog(log: PartyLog): void {
    const logs = this.getPartyLogs();
    const index = logs.findIndex(l => l.id === log.id);
    if (index >= 0) {
      logs[index] = log;
    } else {
      logs.push(log);
    }
    this.set(STORAGE_KEYS.PARTY_LOGS, logs);
    this.pushDocToFirestore('party_logs', log.id, log);
    this.notify();
  }

  public recordPartyPayment(
    partyId: string,
    amount: number,
    paymentMode: 'CASH' | 'UPI' | 'CHEQUE' | 'BANK_TRANSFER' | 'COMBINED' | string = 'CASH',
    refNo?: string,
    notes?: string,
    date?: string
  ): PartyLog {
    const party = this.getPartyById(partyId);
    const partyName = party?.name || 'Customer';
    const numAmount = Number(amount) || 0;
    const paymentRecord: PartyLog = {
      id: `rcpt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      partyId,
      partyName,
      date: date || new Date().toISOString().split('T')[0],
      type: 'PAYMENT',
      refNo: refNo?.trim() || `RCPT-${Date.now().toString().slice(-4)}`,
      totalAmount: numAmount,
      paidAmount: numAmount,
      balanceChange: -numAmount,
      paymentMode,
      notes: notes?.trim() || `Payment received via ${paymentMode}`,
      createdAt: new Date().toISOString()
    };

    this.savePartyLog(paymentRecord);
    return paymentRecord;
  }

  public deletePartyLog(id: string): void {
    const logs = this.getPartyLogs().filter(l => l.id !== id);
    this.set(STORAGE_KEYS.PARTY_LOGS, logs);
    this.deleteDocFromFirestore('party_logs', id);
    this.notify();
  }

  public getPartyBalanceSummary(partyId: string): {
    totalBilled: number;
    totalPaid: number;
    openingBalance: number;
    outstandingBalance: number;
  } {
    const party = this.getPartyById(partyId);
    const openingBal = Number(party?.openingBalance) || 0;
    const rawLogs = this.getPartyLogs().filter(l => l.partyId === partyId);
    let totalBilled = 0;
    let totalPaid = 0;

    rawLogs.forEach(l => {
      if (l.type === 'SALE') {
        totalBilled += Number(l.totalAmount) || 0;
        totalPaid += Number(l.paidAmount) || 0;
      } else if (l.type === 'PAYMENT') {
        totalPaid += Number(l.paidAmount) || 0;
      }
    });

    const outstandingBalance = openingBal + totalBilled - totalPaid;

    return {
      totalBilled: Number(totalBilled.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
      openingBalance: Number(openingBal.toFixed(2)),
      outstandingBalance: Number(outstandingBalance.toFixed(2))
    };
  }

  // --- SUPPLIERS ---
  public getSuppliers(): Supplier[] {
    return this.get(STORAGE_KEYS.SUPPLIERS, []);
  }

  public getSupplierById(id: string): Supplier | undefined {
    return this.getSuppliers().find(s => s.id === id);
  }

  public saveSupplier(supplier: Supplier): void {
    const suppliers = this.getSuppliers();
    // If this supplier is set as Default QR/UPI, unset on all others
    if (supplier.isDefaultQr) {
      suppliers.forEach(s => {
        if (s.id !== supplier.id && s.isDefaultQr) {
          s.isDefaultQr = false;
          this.pushDocToFirestore('suppliers', s.id, s);
        }
      });
    }
    const index = suppliers.findIndex(s => s.id === supplier.id);
    if (index >= 0) {
      suppliers[index] = supplier;
    } else {
      suppliers.push(supplier);
    }
    this.set(STORAGE_KEYS.SUPPLIERS, suppliers);
    this.pushDocToFirestore('suppliers', supplier.id, supplier);
    this.notify();
  }

  public deleteSupplier(id: string): void {
    const suppliers = this.getSuppliers().filter(s => s.id !== id);
    this.set(STORAGE_KEYS.SUPPLIERS, suppliers);
    this.deleteDocFromFirestore('suppliers', id);
    this.notify();
  }

  // --- SUPPLIER LOGS (Supplier Ledger Statements) ---
  public getSupplierLogs(): SupplierLog[] {
    const raw = this.get<SupplierLog[]>(STORAGE_KEYS.SUPPLIER_LOGS, []);
    const purchases = this.getPurchases();
    const purchaseRefMap = new Set<string>();
    purchases.forEach(p => {
      purchaseRefMap.add(p.id.toLowerCase());
      if (p.billNo) purchaseRefMap.add(p.billNo.trim().toLowerCase());
    });

    const seenPurchaseRef = new Set<string>();
    const deduplicated: SupplierLog[] = [];
    const toDeleteIds: string[] = [];

    for (let i = raw.length - 1; i >= 0; i--) {
      const log = raw[i];
      if (!log || !log.id) continue;

      // Unconditionally remove rogue bill 01
      const ref = (log.refNo || '').trim().toLowerCase();
      if (ref === '01' || ref === '1') {
        toDeleteIds.push(log.id);
        continue;
      }

      if (log.type === 'PURCHASE') {
        const purId = log.id.startsWith('log-pur-') ? log.id.replace('log-pur-', '').toLowerCase() : '';

        // If purchases list exists and this is not a mock test log
        if (purchases.length > 0 && !log.refNo?.startsWith('PUR-ROLL-')) {
          const exists = (ref && purchaseRefMap.has(ref)) || (purId && purchaseRefMap.has(purId));
          if (!exists) {
            toDeleteIds.push(log.id);
            continue;
          }
        }

        if (ref) {
          const key = `${log.supplierId}_${ref}`;
          if (seenPurchaseRef.has(key)) {
            toDeleteIds.push(log.id);
            continue;
          }
          seenPurchaseRef.add(key);
        }
      }
      deduplicated.unshift(log);
    }

    if (toDeleteIds.length > 0) {
      this.set(STORAGE_KEYS.SUPPLIER_LOGS, deduplicated);
      toDeleteIds.forEach(id => {
        this.deleteDocFromFirestore('supplier_logs', id);
      });
    }

    return deduplicated;
  }

  public getSupplierLogsBySupplierId(supplierId: string): SupplierLog[] {
    const supplier = this.getSupplierById(supplierId);
    const openingBal = Number(supplier?.openingBalance) || 0;
    const logs = this.getSupplierLogs().filter(l => l.supplierId === supplierId);
    logs.sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : (a.createdAt > b.createdAt ? 1 : -1)));

    const result: SupplierLog[] = [];
    if (openingBal !== 0) {
      const openingDate = supplier?.openingBalanceDate || (supplier?.createdAt ? supplier.createdAt.split('T')[0] : '2026-04-01');
      result.push({
        id: `open-${supplierId}`,
        supplierId,
        supplierName: supplier?.name || 'Supplier',
        date: openingDate,
        type: 'OPENING_BALANCE',
        refNo: 'OPENING-BAL',
        totalAmount: openingBal > 0 ? openingBal : 0,
        paidAmount: openingBal < 0 ? Math.abs(openingBal) : 0,
        balanceChange: openingBal,
        runningBalance: openingBal,
        notes: 'Initial Opening Balance / Previous Dues',
        createdAt: supplier?.createdAt || new Date().toISOString()
      });
    }

    let running = openingBal;
    logs.forEach(log => {
      running += (Number(log.balanceChange) || 0);
      result.push({
        ...log,
        runningBalance: Number(running.toFixed(2))
      });
    });

    return result;
  }

  public saveSupplierLog(log: SupplierLog): void {
    const logs = this.getSupplierLogs();
    const index = logs.findIndex(l => l.id === log.id);
    if (index >= 0) {
      logs[index] = log;
    } else {
      logs.push(log);
    }
    this.set(STORAGE_KEYS.SUPPLIER_LOGS, logs);
    this.pushDocToFirestore('supplier_logs', log.id, log);
    this.notify();
  }

  public recordSupplierPayment(
    supplierId: string,
    amount: number,
    paymentMode: 'CASH' | 'UPI' | 'CHEQUE' | 'BANK_TRANSFER' | 'COMBINED' | string = 'BANK_TRANSFER',
    refNo?: string,
    notes?: string,
    date?: string
  ): SupplierLog {
    const supplier = this.getSupplierById(supplierId);
    const supplierName = supplier?.name || 'Supplier';
    const numAmount = Number(amount) || 0;
    const paymentRecord: SupplierLog = {
      id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      supplierId,
      supplierName,
      date: date || new Date().toISOString().split('T')[0],
      type: 'PAYMENT',
      refNo: refNo?.trim() || `PAY-${Date.now().toString().slice(-4)}`,
      totalAmount: numAmount,
      paidAmount: numAmount,
      balanceChange: -numAmount,
      paymentMode,
      notes: notes?.trim() || `Payment made via ${paymentMode}`,
      createdAt: new Date().toISOString()
    };

    this.saveSupplierLog(paymentRecord);
    return paymentRecord;
  }

  public deleteSupplierLog(id: string): void {
    const logs = this.getSupplierLogs().filter(l => l.id !== id);
    this.set(STORAGE_KEYS.SUPPLIER_LOGS, logs);
    this.deleteDocFromFirestore('supplier_logs', id);
    this.notify();
  }

  public getSupplierBalanceSummary(supplierId: string): {
    totalPurchased: number;
    totalPaid: number;
    openingBalance: number;
    outstandingPayable: number;
    payableBalance: number;
  } {
    const supplier = this.getSupplierById(supplierId);
    const openingBal = Number(supplier?.openingBalance) || 0;
    const rawLogs = this.getSupplierLogs().filter(l => l.supplierId === supplierId);
    let totalPurchased = 0;
    let totalPaid = 0;

    rawLogs.forEach(l => {
      if (l.type === 'PURCHASE') {
        totalPurchased += Number(l.totalAmount) || 0;
        totalPaid += Number(l.paidAmount) || 0;
      } else if (l.type === 'PAYMENT') {
        totalPaid += Number(l.paidAmount) || 0;
      }
    });

    const outstandingPayable = openingBal + totalPurchased - totalPaid;

    return {
      totalPurchased: Number(totalPurchased.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
      openingBalance: Number(openingBal.toFixed(2)),
      outstandingPayable: Number(outstandingPayable.toFixed(2)),
      payableBalance: Number(outstandingPayable.toFixed(2))
    };
  }

  // --- ITEMS ---
  public getItems(): Item[] {
    const rawItems = this.get(STORAGE_KEYS.ITEMS, []);
    return rawItems.map(item => normalizeItemPricing(item));
  }

  public getItemById(id: string): Item | undefined {
    return this.getItems().find(i => i.id === id);
  }

  public getItemBySno(sno: string): Item | undefined {
    if (!sno) return undefined;
    return this.getItems().find(
      i => i.sno.trim().toLowerCase() === sno.trim().toLowerCase()
    );
  }

  public getItemByName(name: string): Item | undefined {
    if (!name) return undefined;
    return this.getItems().find(
      i => i.name.trim().toLowerCase() === name.trim().toLowerCase()
    );
  }

  public saveItem(item: Item): void {
    const normalizedItem = normalizeItemPricing(item);
    const items = this.getItems();
    const index = items.findIndex(i => i.id === normalizedItem.id);
    const isNew = index < 0;

    if (isNew) {
      items.push(normalizedItem);
      // Create initial opening stock movement if openingStock > 0 or 0
      this.addStockMovementInternal({
        id: `mov-init-${normalizedItem.id}-${Date.now()}`,
        itemId: normalizedItem.id,
        type: 'OPENING',
        qtyChange: Number(normalizedItem.openingStock) || 0,
        refType: 'OPENING',
        refId: normalizedItem.id,
        refNo: 'OPENING',
        date: normalizedItem.createdAt || new Date().toISOString().split('T')[0],
        notes: 'Opening stock',
        createdAt: new Date().toISOString()
      });
    } else {
      const oldItem = items[index];
      items[index] = normalizedItem;
      // If opening stock changed, adjust opening movement
      if (oldItem.openingStock !== normalizedItem.openingStock) {
        this.updateOpeningStockMovement(normalizedItem.id, normalizedItem.openingStock);
      }
    }
    this.set(STORAGE_KEYS.ITEMS, items);
    this.pushDocToFirestore('items', normalizedItem.id, normalizedItem);
    this.notify();
  }

  public async deleteItem(idOrSnoOrName: string): Promise<void> {
    const target = (idOrSnoOrName || '').trim();
    const items = this.getItems();
    const foundItem = items.find(
      i => i.id === target || i.sno === target || i.name.toUpperCase() === target.toUpperCase()
    );

    const targetId = foundItem ? foundItem.id : target;
    const targetSno = foundItem ? foundItem.sno : target;
    const targetName = foundItem ? foundItem.name.toUpperCase() : target.toUpperCase();

    // 1. Remove from items
    const remainingItems = items.filter(
      i => i.id !== targetId && i.sno !== targetSno && i.name.toUpperCase() !== targetName
    );
    this.set(STORAGE_KEYS.ITEMS, remainingItems);
    await this.deleteDocFromFirestore('items', targetId);

    // 2. Remove all related stock movements (OPENING, PURCHASE_IN, SALE_OUT, SELF_USE_OUT, ADJUSTMENT)
    const allMovements = this.getStockMovements();
    const movToDelete = allMovements.filter(
      m => m.itemId === targetId || m.itemId === targetSno || m.refId === targetId
    );
    const remainingMovements = allMovements.filter(
      m => m.itemId !== targetId && m.itemId !== targetSno && m.refId !== targetId
    );
    this.set(STORAGE_KEYS.STOCK_MOVEMENTS, remainingMovements);
    if (movToDelete.length > 0) {
      await this.batchDeleteDocs('stock_movements', movToDelete.map(m => m.id));
    }

    // 3. Remove this item from all active and placed orders
    const allOrders = this.getOrders();
    const ordersToDeleteIds: string[] = [];
    const ordersToUpdate: SupplierOrder[] = [];
    const updatedOrdersList: SupplierOrder[] = [];

    for (const ord of allOrders) {
      const remainingItems = ord.items.filter(
        oi => oi.itemId !== targetId && oi.sno !== targetSno && oi.itemName.toUpperCase() !== targetName
      );
      if (remainingItems.length === 0) {
        ordersToDeleteIds.push(ord.id);
      } else if (remainingItems.length !== ord.items.length) {
        const updatedOrd = { ...ord, items: remainingItems };
        ordersToUpdate.push(updatedOrd);
        updatedOrdersList.push(updatedOrd);
      } else {
        updatedOrdersList.push(ord);
      }
    }

    if (ordersToDeleteIds.length > 0) {
      await this.batchDeleteDocs('orders', ordersToDeleteIds);
    }
    if (ordersToUpdate.length > 0) {
      await this.batchSetDocs('orders', ordersToUpdate);
    }
    this.set(STORAGE_KEYS.ORDERS, updatedOrdersList);

    this.notify();
  }

  public async purgeOrphanedTestItems(): Promise<{ purgedCount: number }> {
    const items = this.getItems();
    const testItems = items.filter(
      i => i.name.toUpperCase().includes('A2222') || i.sno.includes('A2222') || i.id.includes('a2222')
    );
    let purgedCount = 0;
    for (const ti of testItems) {
      await this.deleteItem(ti.id);
      purgedCount++;
    }

    // Clean up any remaining movements or orders referencing A2222
    const allMovements = this.getStockMovements();
    const orphanMov = allMovements.filter(
      m => m.itemId.toLowerCase().includes('a2222') || m.refId.toLowerCase().includes('a2222') || m.refNo.toLowerCase().includes('a2222')
    );
    if (orphanMov.length > 0) {
      const remainingMov = allMovements.filter(m => !orphanMov.includes(m));
      this.set(STORAGE_KEYS.STOCK_MOVEMENTS, remainingMov);
      await this.batchDeleteDocs('stock_movements', orphanMov.map(m => m.id));
      purgedCount += orphanMov.length;
    }

    const allOrders = this.getOrders();
    for (const ord of allOrders) {
      const hasA2 = ord.items.some(
        oi => oi.itemId.toLowerCase().includes('a2222') || oi.itemName.toUpperCase().includes('A2222')
      );
      if (hasA2) {
        const remainingLines = ord.items.filter(
          oi => !oi.itemId.toLowerCase().includes('a2222') && !oi.itemName.toUpperCase().includes('A2222')
        );
        if (remainingLines.length === 0) {
          await this.deleteDocFromFirestore('orders', ord.id);
        } else {
          const updatedOrd = { ...ord, items: remainingLines };
          await this.pushDocToFirestore('orders', ord.id, updatedOrd);
        }
      }
    }
    this.notify();
    return { purgedCount };
  }

  public async purgeOrphanLedgerLogs(): Promise<{ supplierLogsPurged: number; partyLogsPurged: number }> {
    const purchases = this.getPurchases();
    const purchaseRefMap = new Set<string>();
    purchases.forEach(p => {
      purchaseRefMap.add(p.id.toLowerCase());
      if (p.billNo) purchaseRefMap.add(p.billNo.trim().toLowerCase());
    });

    const supplierLogs = this.get<SupplierLog[]>(STORAGE_KEYS.SUPPLIER_LOGS, []);
    const validSupplierLogs: SupplierLog[] = [];
    const supplierLogsToDelete: string[] = [];
    const seenSupplierPurRef = new Set<string>();

    for (const log of supplierLogs) {
      if (!log || !log.id) continue;
      const ref = (log.refNo || '').trim().toLowerCase();
      // Unconditionally remove rogue bill 01
      if (ref === '01' || ref === '1') {
        supplierLogsToDelete.push(log.id);
        continue;
      }

      if (log.type === 'PURCHASE') {
        const purId = log.id.startsWith('log-pur-') ? log.id.replace('log-pur-', '').toLowerCase() : '';
        if (purchases.length > 0 && !log.refNo?.startsWith('PUR-ROLL-')) {
          const exists = (ref && purchaseRefMap.has(ref)) || (purId && purchaseRefMap.has(purId));
          if (!exists) {
            supplierLogsToDelete.push(log.id);
            continue;
          }
        }
        if (ref) {
          const key = `${log.supplierId}_${ref}`;
          if (seenSupplierPurRef.has(key)) {
            supplierLogsToDelete.push(log.id);
            continue;
          }
          seenSupplierPurRef.add(key);
        }
      }
      validSupplierLogs.push(log);
    }

    if (supplierLogsToDelete.length > 0) {
      this.set(STORAGE_KEYS.SUPPLIER_LOGS, validSupplierLogs);
      await this.batchDeleteDocs('supplier_logs', supplierLogsToDelete);
    }

    // Party logs
    const sales = this.getSales();
    const saleRefMap = new Set<string>();
    sales.forEach(s => {
      saleRefMap.add(s.id.toLowerCase());
      if (s.billNo) saleRefMap.add(s.billNo.trim().toLowerCase());
    });

    const partyLogs = this.get<PartyLog[]>(STORAGE_KEYS.PARTY_LOGS, []);
    const validPartyLogs: PartyLog[] = [];
    const partyLogsToDelete: string[] = [];
    const seenPartySaleRef = new Set<string>();

    for (const log of partyLogs) {
      if (!log || !log.id) continue;
      if (log.type === 'SALE') {
        const ref = (log.refNo || '').trim().toLowerCase();
        const saleId = log.id.startsWith('log-sale-') ? log.id.replace('log-sale-', '').toLowerCase() : '';
        if (sales.length > 0 && !log.refNo?.startsWith('INV-ROLL-')) {
          const exists = (ref && saleRefMap.has(ref)) || (saleId && saleRefMap.has(saleId));
          if (!exists) {
            partyLogsToDelete.push(log.id);
            continue;
          }
        }
        if (ref) {
          const key = `${log.partyId}_${ref}`;
          if (seenPartySaleRef.has(key)) {
            partyLogsToDelete.push(log.id);
            continue;
          }
          seenPartySaleRef.add(key);
        }
      }
      validPartyLogs.push(log);
    }

    if (partyLogsToDelete.length > 0) {
      this.set(STORAGE_KEYS.PARTY_LOGS, validPartyLogs);
      await this.batchDeleteDocs('party_logs', partyLogsToDelete);
    }

    if (supplierLogsToDelete.length > 0 || partyLogsToDelete.length > 0) {
      this.notify();
    }

    return {
      supplierLogsPurged: supplierLogsToDelete.length,
      partyLogsPurged: partyLogsToDelete.length
    };
  }

  // --- STOCK MOVEMENTS ---
  public getStockMovements(): StockMovement[] {
    return this.get(STORAGE_KEYS.STOCK_MOVEMENTS, []);
  }

  private addStockMovementInternal(movement: StockMovement): void {
    const movements = this.getStockMovements();
    movements.push(movement);
    this.set(STORAGE_KEYS.STOCK_MOVEMENTS, movements);
    this.pushDocToFirestore('stock_movements', movement.id, movement);
  }

  public addStockMovement(movement: StockMovement): void {
    this.addStockMovementInternal(movement);
    this.notify();
  }

  public deleteStockMovementsByRef(refType: string, refId: string): void {
    const allMovements = this.getStockMovements();
    const toDelete = allMovements.filter(m => m.refType === refType && m.refId === refId);
    const movements = allMovements.filter(
      m => !(m.refType === refType && m.refId === refId)
    );
    this.set(STORAGE_KEYS.STOCK_MOVEMENTS, movements);
    toDelete.forEach(m => this.deleteDocFromFirestore('stock_movements', m.id));
  }

  private deleteStockMovementsByItemId(itemId: string): void {
    const allMovements = this.getStockMovements();
    const toDelete = allMovements.filter(m => m.itemId === itemId);
    const movements = allMovements.filter(m => m.itemId !== itemId);
    this.set(STORAGE_KEYS.STOCK_MOVEMENTS, movements);
    toDelete.forEach(m => this.deleteDocFromFirestore('stock_movements', m.id));
  }

  private updateOpeningStockMovement(itemId: string, newOpeningQty: number): void {
    const movements = this.getStockMovements();
    const index = movements.findIndex(
      m => m.itemId === itemId && m.type === 'OPENING'
    );
    if (index >= 0) {
      movements[index].qtyChange = Number(newOpeningQty) || 0;
      this.pushDocToFirestore('stock_movements', movements[index].id, movements[index]);
    } else {
      const newMovement: StockMovement = {
        id: `mov-open-${itemId}-${Date.now()}`,
        itemId,
        type: 'OPENING',
        qtyChange: Number(newOpeningQty) || 0,
        refType: 'OPENING',
        refId: itemId,
        refNo: 'OPENING',
        date: new Date().toISOString().split('T')[0],
        notes: 'Updated opening stock',
        createdAt: new Date().toISOString()
      };
      movements.push(newMovement);
      this.pushDocToFirestore('stock_movements', newMovement.id, newMovement);
    }
    this.set(STORAGE_KEYS.STOCK_MOVEMENTS, movements);
  }

  // --- ORDERS ---
  public getOrders(): SupplierOrder[] {
    return this.get(STORAGE_KEYS.ORDERS, []);
  }

  public getOrderById(id: string): SupplierOrder | undefined {
    return this.getOrders().find(o => o.id === id);
  }

  public saveOrder(order: SupplierOrder): void {
    const orders = this.getOrders();
    const index = orders.findIndex(o => o.id === order.id);
    if (index >= 0) {
      orders[index] = order;
    } else {
      orders.unshift(order);
    }
    this.set(STORAGE_KEYS.ORDERS, orders);
    this.pushDocToFirestore('orders', order.id, order);
    this.notify();
  }

  public deleteOrder(id: string): void {
    const orders = this.getOrders().filter(o => o.id !== id);
    this.set(STORAGE_KEYS.ORDERS, orders);
    this.deleteDocFromFirestore('orders', id);
    this.notify();
  }

  // --- SALES (Reduces Stock & Maintains Party Ledger) ---
  public getSales(): Sale[] {
    return this.get(STORAGE_KEYS.SALES, []);
  }

  public getSaleById(id: string): Sale | undefined {
    return this.getSales().find(s => s.id === id);
  }

  public saveSale(sale: Sale): void {
    const sales = this.getSales();
    const index = sales.findIndex(s => s.id === sale.id);

    // Calculate balance due and credit status
    const totalPaid = (Number(sale.recdCash) || 0) + (Number(sale.recdUpi) || 0);
    const balanceDue = Number((sale.billTotal - totalPaid).toFixed(2));
    sale.balanceDue = balanceDue;
    sale.isCreditSale = balanceDue > 0;

    // Remove previous stock movements for this sale if editing
    this.deleteStockMovementsByRef('SALE', sale.id);

    if (index >= 0) {
      sales[index] = sale;
    } else {
      sales.unshift(sale);
    }
    this.set(STORAGE_KEYS.SALES, sales);
    this.pushDocToFirestore('sales', sale.id, sale);

    // Create new stock out movements
    const movements = this.getStockMovements();
    sale.items.forEach(item => {
      const qtyChange = item.baseQty !== undefined ? -Math.abs(Number(item.baseQty)) : -Math.abs(Number(item.qty) || 0);
      const mov: StockMovement = {
        id: `mov-sale-${sale.id}-${item.id}-${Date.now()}`,
        itemId: item.itemId,
        type: 'SALE_OUT',
        qtyChange: Number(qtyChange.toFixed(2)),
        refType: 'SALE',
        refId: sale.id,
        refNo: sale.billNo,
        date: sale.billDate,
        notes: `Sale to ${sale.partyName} (Rate: ₹${item.salePrice}, Unit: ${item.unit || 'Default'})`,
        createdAt: new Date().toISOString()
      };
      movements.push(mov);
      this.pushDocToFirestore('stock_movements', mov.id, mov);
    });
    this.set(STORAGE_KEYS.STOCK_MOVEMENTS, movements);

    // Maintain customer statement ledger if sale is associated with a party
    if (sale.partyId) {
      const allPartyLogs = this.getPartyLogs();
      const logsToDelete = allPartyLogs.filter(l =>
        l.type === 'SALE' && (
          l.id === `log-sale-${sale.id}` ||
          l.refNo === sale.billNo ||
          Boolean(index >= 0 && sales[index] && (l.refNo === sales[index].billNo || l.id === `log-sale-${sales[index].id}`))
        )
      );
      logsToDelete.forEach(l => this.deleteDocFromFirestore('party_logs', l.id));

      const remainingLogs = allPartyLogs.filter(l =>
        !(l.type === 'SALE' && (
          l.id === `log-sale-${sale.id}` ||
          l.refNo === sale.billNo ||
          Boolean(index >= 0 && sales[index] && (l.refNo === sales[index].billNo || l.id === `log-sale-${sales[index].id}`))
        ))
      );

      const logRecord: PartyLog = {
        id: `log-sale-${sale.id}`,
        partyId: sale.partyId,
        partyName: sale.partyName,
        date: sale.billDate,
        type: 'SALE',
        refNo: sale.billNo,
        totalAmount: sale.billTotal,
        paidAmount: totalPaid,
        balanceChange: balanceDue,
        notes: balanceDue > 0 ? `Credit Sale (Due: ₹${balanceDue})` : 'Full Payment Received',
        createdAt: sale.createdAt || new Date().toISOString()
      };
      remainingLogs.push(logRecord);
      this.set(STORAGE_KEYS.PARTY_LOGS, remainingLogs);
      this.pushDocToFirestore('party_logs', logRecord.id, logRecord);
    }

    // Credit UPI amount from Sale to selected/default Supplier Ledger
    const upiLogId = `log-sale-upi-${sale.id}`;
    const existingSupplierLogs = this.getSupplierLogs();
    const hadOldUpiLog = existingSupplierLogs.some(l => l.id === upiLogId);
    const cleanedSupplierLogs = existingSupplierLogs.filter(l => l.id !== upiLogId);
    if (hadOldUpiLog) {
      this.deleteDocFromFirestore('supplier_logs', upiLogId);
    }

    const upiAmount = Number(sale.recdUpi) || 0;
    if (upiAmount > 0 && sale.upiSupplierId) {
      const upiSup = this.getSupplierById(sale.upiSupplierId);
      const upiSupplierLog: SupplierLog = {
        id: upiLogId,
        supplierId: sale.upiSupplierId,
        supplierName: sale.upiSupplierName || upiSup?.name || 'Supplier',
        date: sale.billDate,
        type: 'PAYMENT',
        refNo: sale.billNo,
        totalAmount: 0,
        paidAmount: upiAmount,
        balanceChange: -Math.abs(upiAmount),
        paymentMode: 'UPI',
        notes: `UPI Received on Sale Bill ${sale.billNo} (${sale.partyName})`,
        createdAt: sale.createdAt || new Date().toISOString()
      };
      cleanedSupplierLogs.push(upiSupplierLog);
      this.set(STORAGE_KEYS.SUPPLIER_LOGS, cleanedSupplierLogs);
      this.pushDocToFirestore('supplier_logs', upiSupplierLog.id, upiSupplierLog);
    } else if (hadOldUpiLog) {
      this.set(STORAGE_KEYS.SUPPLIER_LOGS, cleanedSupplierLogs);
    }

    this.notify();
  }

  public deleteSale(id: string): void {
    const sale = this.getSaleById(id);
    const sales = this.getSales().filter(s => s.id !== id);
    this.set(STORAGE_KEYS.SALES, sales);
    this.deleteDocFromFirestore('sales', id);
    this.deleteStockMovementsByRef('SALE', id);

    if (sale) {
      const allLogs = this.getPartyLogs();
      const logsToDelete = allLogs.filter(l =>
        l.type === 'SALE' && (l.id === `log-sale-${sale.id}` || l.refNo === sale.billNo)
      );
      logsToDelete.forEach(l => this.deleteDocFromFirestore('party_logs', l.id));
      const remainingLogs = allLogs.filter(l =>
        !(l.type === 'SALE' && (l.id === `log-sale-${sale.id}` || l.refNo === sale.billNo))
      );
      this.set(STORAGE_KEYS.PARTY_LOGS, remainingLogs);

      const upiLogId = `log-sale-upi-${sale.id}`;
      const supLogs = this.getSupplierLogs();
      if (supLogs.some(l => l.id === upiLogId)) {
        this.deleteDocFromFirestore('supplier_logs', upiLogId);
        this.set(STORAGE_KEYS.SUPPLIER_LOGS, supLogs.filter(l => l.id !== upiLogId));
      }
    }

    this.notify();
  }

  // --- PURCHASES (Increases Stock) ---
  public getPurchases(): Purchase[] {
    return this.get(STORAGE_KEYS.PURCHASES, []);
  }

  public getPurchaseById(id: string): Purchase | undefined {
    return this.getPurchases().find(p => p.id === id);
  }

  public savePurchase(purchase: Purchase): void {
    const purchases = this.getPurchases();
    const index = purchases.findIndex(p => p.id === purchase.id);
    const prevPurchase = index >= 0 ? purchases[index] : null;

    // Remove previous stock movements for this purchase if editing
    this.deleteStockMovementsByRef('PURCHASE', purchase.id);

    if (index >= 0) {
      purchases[index] = purchase;
    } else {
      purchases.unshift(purchase);
    }
    this.set(STORAGE_KEYS.PURCHASES, purchases);
    this.pushDocToFirestore('purchases', purchase.id, purchase);

    // Create new stock in movements
    const movements = this.getStockMovements();
    purchase.items.forEach(item => {
      const qtyChange = item.baseQty !== undefined ? Math.abs(Number(item.baseQty)) : Math.abs(Number(item.qty) || 0);
      const mov: StockMovement = {
        id: `mov-pur-${purchase.id}-${item.id}-${Date.now()}`,
        itemId: item.itemId,
        type: 'PURCHASE_IN',
        qtyChange: Number(qtyChange.toFixed(2)),
        refType: 'PURCHASE',
        refId: purchase.id,
        refNo: purchase.billNo,
        date: purchase.recdDate || purchase.billDate,
        notes: `Purchase from ${purchase.supplierName} (Unit: ${item.unit || 'Default'})`,
        createdAt: new Date().toISOString()
      };
      movements.push(mov);
      this.pushDocToFirestore('stock_movements', mov.id, mov);
    });
    this.set(STORAGE_KEYS.STOCK_MOVEMENTS, movements);

    // If purchase is linked to an order, update received quantities on that order
    if (purchase.orderId) {
      const order = this.getOrderById(purchase.orderId);
      if (order) {
        let allReceived = true;
        order.items.forEach(ordItem => {
          const matchingPurItem = purchase.items.find(pi => pi.itemId === ordItem.itemId);
          if (matchingPurItem) {
            ordItem.receivedQty = (ordItem.receivedQty || 0) + matchingPurItem.qty;
          }
          if (ordItem.receivedQty < ordItem.orderedQty) {
            allReceived = false;
          }
        });
        order.status = allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
        this.saveOrder(order);
      }
    }

    // Maintain supplier statement ledger if purchase is associated with a supplier
    if (purchase.supplierId) {
      const totalPaid = (Number(purchase.paidCash) || Number(purchase.recdCash) || 0) + (Number(purchase.paidUpi) || Number(purchase.recdUpi) || 0);
      const payableDue = Number((purchase.billTotal - totalPaid).toFixed(2));
      const allSupplierLogs = this.getSupplierLogs();
      const logsToDelete = allSupplierLogs.filter(l =>
        l.type === 'PURCHASE' && (
          l.id === `log-pur-${purchase.id}` ||
          l.refNo === purchase.billNo ||
          Boolean(prevPurchase && (l.refNo === prevPurchase.billNo || l.id === `log-pur-${prevPurchase.id}`))
        )
      );
      logsToDelete.forEach(l => this.deleteDocFromFirestore('supplier_logs', l.id));

      const remainingLogs = allSupplierLogs.filter(l =>
        !(l.type === 'PURCHASE' && (
          l.id === `log-pur-${purchase.id}` ||
          l.refNo === purchase.billNo ||
          Boolean(prevPurchase && (l.refNo === prevPurchase.billNo || l.id === `log-pur-${prevPurchase.id}`))
        ))
      );

      const logRecord: SupplierLog = {
        id: `log-pur-${purchase.id}`,
        supplierId: purchase.supplierId,
        supplierName: purchase.supplierName,
        date: purchase.recdDate || purchase.billDate,
        type: 'PURCHASE',
        refNo: purchase.billNo,
        totalAmount: purchase.billTotal,
        paidAmount: totalPaid,
        balanceChange: payableDue,
        notes: payableDue > 0 ? `Credit Purchase (Due: ₹${payableDue})` : 'Full Payment Paid on Purchase',
        createdAt: purchase.createdAt || new Date().toISOString()
      };
      remainingLogs.push(logRecord);
      this.set(STORAGE_KEYS.SUPPLIER_LOGS, remainingLogs);
      this.pushDocToFirestore('supplier_logs', logRecord.id, logRecord);
    }

    this.notify();
  }

  public deletePurchase(id: string): void {
    const purchase = this.getPurchaseById(id);
    const purchases = this.getPurchases().filter(p => p.id !== id);
    this.set(STORAGE_KEYS.PURCHASES, purchases);
    this.deleteDocFromFirestore('purchases', id);
    this.deleteStockMovementsByRef('PURCHASE', id);

    if (purchase) {
      const allLogs = this.getSupplierLogs();
      const logsToDelete = allLogs.filter(l =>
        l.type === 'PURCHASE' && (l.id === `log-pur-${purchase.id}` || l.refNo === purchase.billNo)
      );
      logsToDelete.forEach(l => this.deleteDocFromFirestore('supplier_logs', l.id));
      const remainingLogs = allLogs.filter(l =>
        !(l.type === 'PURCHASE' && (l.id === `log-pur-${purchase.id}` || l.refNo === purchase.billNo))
      );
      this.set(STORAGE_KEYS.SUPPLIER_LOGS, remainingLogs);
    }

    this.notify();
  }

  // --- SELF USE (Reduces Stock) ---
  public getSelfUses(): SelfUse[] {
    return this.get(STORAGE_KEYS.SELF_USES, []);
  }

  public getSelfUseById(id: string): SelfUse | undefined {
    return this.getSelfUses().find(su => su.id === id);
  }

  public saveSelfUse(selfUse: SelfUse): void {
    const selfUses = this.getSelfUses();
    const index = selfUses.findIndex(su => su.id === selfUse.id);

    // Remove previous movements if editing
    this.deleteStockMovementsByRef('SELF_USE', selfUse.id);

    if (index >= 0) {
      selfUses[index] = selfUse;
    } else {
      selfUses.unshift(selfUse);
    }
    this.set(STORAGE_KEYS.SELF_USES, selfUses);
    this.pushDocToFirestore('self_uses', selfUse.id, selfUse);

    // Create new stock out movements
    const movements = this.getStockMovements();
    selfUse.items.forEach(item => {
      const qtyChange = item.baseQty !== undefined ? -Math.abs(Number(item.baseQty)) : -Math.abs(Number(item.qty) || 0);
      const mov: StockMovement = {
        id: `mov-su-${selfUse.id}-${item.id}-${Date.now()}`,
        itemId: item.itemId,
        type: 'SELF_USE_OUT',
        qtyChange: Number(qtyChange.toFixed(2)),
        refType: 'SELF_USE',
        refId: selfUse.id,
        refNo: selfUse.billNo,
        date: selfUse.billDate,
        notes: `Internal Self Use: ${selfUse.remarks || 'Production'} (Unit: ${item.unit || 'Default'})`,
        createdAt: new Date().toISOString()
      };
      movements.push(mov);
      this.pushDocToFirestore('stock_movements', mov.id, mov);
    });
    this.set(STORAGE_KEYS.STOCK_MOVEMENTS, movements);

    this.notify();
  }

  public deleteSelfUse(id: string): void {
    const selfUses = this.getSelfUses().filter(su => su.id !== id);
    this.set(STORAGE_KEYS.SELF_USES, selfUses);
    this.deleteDocFromFirestore('self_uses', id);
    this.deleteStockMovementsByRef('SELF_USE', id);
    this.notify();
  }

  // --- STOCK ADJUSTMENTS ---
  public getStockAdjustments(): StockAdjustment[] {
    return this.get(STORAGE_KEYS.STOCK_ADJUSTMENTS, []);
  }

  public saveStockAdjustment(adj: StockAdjustment): void {
    const adjustments = this.getStockAdjustments();
    adjustments.unshift(adj);
    this.set(STORAGE_KEYS.STOCK_ADJUSTMENTS, adjustments);
    this.pushDocToFirestore('stock_adjustments', adj.id, adj);

    // Record stock movement
    const movementType = adj.type === 'INCREASE' ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT';
    const qtyChange = adj.type === 'INCREASE' ? Math.abs(adj.difference) : -Math.abs(adj.difference);

    this.addStockMovementInternal({
      id: `mov-adj-${adj.id}-${Date.now()}`,
      itemId: adj.itemId,
      type: movementType,
      qtyChange,
      refType: 'ADJUSTMENT',
      refId: adj.id,
      refNo: adj.adjustmentNo,
      date: adj.date,
      notes: `Stock Adjustment: ${adj.reason} (by ${adj.adjustedBy})`,
      createdAt: new Date().toISOString()
    });

    this.notify();
  }

  // --- PHYSICAL STOCK AUDITS ---
  public getPhysicalStockAudits(): PhysicalStockAudit[] {
    return this.get(STORAGE_KEYS.PHYSICAL_STOCK_AUDITS, []);
  }

  public getPhysicalStockAuditById(id: string): PhysicalStockAudit | undefined {
    return this.getPhysicalStockAudits().find(a => a.id === id);
  }

  public savePhysicalStockAudit(audit: PhysicalStockAudit): void {
    const audits = this.getPhysicalStockAudits();
    const index = audits.findIndex(a => a.id === audit.id);
    if (index >= 0) {
      audits[index] = audit;
    } else {
      audits.unshift(audit);
    }
    this.set(STORAGE_KEYS.PHYSICAL_STOCK_AUDITS, audits);
    this.pushDocToFirestore('physical_stock_audits', audit.id, audit);
    this.notify();
  }

  public deletePhysicalStockAudit(id: string): void {
    const audits = this.getPhysicalStockAudits().filter(a => a.id !== id);
    this.set(STORAGE_KEYS.PHYSICAL_STOCK_AUDITS, audits);
    this.deleteDocFromFirestore('physical_stock_audits', id);
    this.notify();
  }

  // --- BACKUP & RESTORE ---
  public exportFullBackupJSON(): string {
    const backupData = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      settings: this.getSettings(),
      users: this.getUsers(),
      parties: this.getParties(),
      suppliers: this.getSuppliers(),
      items: this.getItems(),
      orders: this.getOrders(),
      sales: this.getSales(),
      purchases: this.getPurchases(),
      selfUses: this.getSelfUses(),
      stockMovements: this.getStockMovements(),
      stockAdjustments: this.getStockAdjustments(),
      physicalStockAudits: this.getPhysicalStockAudits(),
      partyLogs: this.getPartyLogs(),
      supplierLogs: this.getSupplierLogs()
    };
    return JSON.stringify(backupData, null, 2);
  }

  public importFullBackupJSON(jsonString: string): boolean {
    try {
      let data = JSON.parse(jsonString);
      if (data && data.data && typeof data.data === 'object') {
        data = { ...data, ...data.data };
      }
      if (!data) {
        throw new Error('Invalid backup file structure.');
      }
      if (data.settings) this.set(STORAGE_KEYS.SETTINGS, data.settings);
      if (data.users) this.set(STORAGE_KEYS.USERS, data.users);
      if (data.parties) this.set(STORAGE_KEYS.PARTIES, data.parties);
      if (data.suppliers) this.set(STORAGE_KEYS.SUPPLIERS, data.suppliers);
      if (data.items) this.set(STORAGE_KEYS.ITEMS, data.items);
      if (data.orders) this.set(STORAGE_KEYS.ORDERS, data.orders);
      if (data.sales) this.set(STORAGE_KEYS.SALES, data.sales);
      if (data.purchases) this.set(STORAGE_KEYS.PURCHASES, data.purchases);
      if (data.selfUses) this.set(STORAGE_KEYS.SELF_USES, data.selfUses);
      if (data.stockMovements) this.set(STORAGE_KEYS.STOCK_MOVEMENTS, data.stockMovements);
      if (data.stockAdjustments) this.set(STORAGE_KEYS.STOCK_ADJUSTMENTS, data.stockAdjustments);
      if (data.physicalStockAudits) this.set(STORAGE_KEYS.PHYSICAL_STOCK_AUDITS, data.physicalStockAudits);
      if (data.partyLogs) this.set(STORAGE_KEYS.PARTY_LOGS, data.partyLogs);
      if (data.supplierLogs) this.set(STORAGE_KEYS.SUPPLIER_LOGS, data.supplierLogs);

      this.pushAllToCloudFirestore().catch(() => { });
      this.notify();
      return true;
    } catch (e) {
      console.error('Failed to import backup:', e);
      return false;
    }
  }

  // --- MAINTENANCE MODE BACKUP & RESTORE ---
  public getMaintenanceMode(): MaintenanceModeState {
    return this.get<MaintenanceModeState>(STORAGE_KEYS.MAINTENANCE_STATUS, { enabled: false });
  }

  public getMaintenanceSnapshot(): any | null {
    const raw = safeGetStorage(STORAGE_KEYS.MAINTENANCE_SNAPSHOT);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  public async enableMaintenanceMode(): Promise<{ success: boolean; summary: MaintenanceSnapshotSummary; error?: string }> {
    try {
      this.cloudSyncState.status = 'SYNCING';
      this.notify();

      // 1. Gather all current records into a snapshot
      const settings = this.getSettings();
      const users = this.getUsers();
      const parties = this.getParties();
      const suppliers = this.getSuppliers();
      const items = this.getItems();
      const orders = this.getOrders();
      const sales = this.getSales();
      const purchases = this.getPurchases();
      const selfUses = this.getSelfUses();
      const stockMovements = this.getStockMovements();
      const stockAdjustments = this.getStockAdjustments();
      const physicalStockAudits = this.getPhysicalStockAudits();
      const partyLogs = this.getPartyLogs();
      const supplierLogs = this.getSupplierLogs();

      const snapshot = {
        version: '1.0',
        capturedAt: new Date().toISOString(),
        settings,
        users,
        parties,
        suppliers,
        items,
        orders,
        sales,
        purchases,
        selfUses,
        stockMovements,
        stockAdjustments,
        physicalStockAudits,
        partyLogs,
        supplierLogs
      };

      const summary: MaintenanceSnapshotSummary = {
        itemsCount: items.length,
        partiesCount: parties.length,
        suppliersCount: suppliers.length,
        salesCount: sales.length,
        purchasesCount: purchases.length,
        ordersCount: orders.length,
        selfUseCount: selfUses.length,
        stockAdjustmentsCount: stockAdjustments.length,
        stockMovementsCount: stockMovements.length,
        physicalStockAuditsCount: physicalStockAudits.length,
        partyLogsCount: partyLogs.length,
        supplierLogsCount: supplierLogs.length,
        usersCount: users.length,
        totalRecords: (
          items.length +
          parties.length +
          suppliers.length +
          sales.length +
          purchases.length +
          orders.length +
          selfUses.length +
          stockAdjustments.length +
          stockMovements.length +
          physicalStockAudits.length +
          partyLogs.length +
          supplierLogs.length +
          users.length
        )
      };

      // 2. Persist full snapshot locally
      safeSetStorage(STORAGE_KEYS.MAINTENANCE_SNAPSHOT, JSON.stringify(snapshot));

      // 3. Duplicate everything to Firebase under backup collections
      await setDoc(doc(firestore, 'app_metadata', 'backup_settings'), JSON.parse(JSON.stringify(settings)));
      await this.batchSetDocs('backup_items', items);
      await this.batchSetDocs('backup_suppliers', suppliers);
      await this.batchSetDocs('backup_parties', parties);
      await this.batchSetDocs('backup_orders', orders);
      await this.batchSetDocs('backup_sales', sales);
      await this.batchSetDocs('backup_purchases', purchases);
      await this.batchSetDocs('backup_self_uses', selfUses);
      await this.batchSetDocs('backup_stock_adjustments', stockAdjustments);
      await this.batchSetDocs('backup_physical_stock_audits', physicalStockAudits);
      await this.batchSetDocs('backup_party_logs', partyLogs);
      await this.batchSetDocs('backup_supplier_logs', supplierLogs);
      await this.batchSetDocs('backup_stock_movements', stockMovements);
      await this.batchSetDocs('backup_users', users);

      // 4. Update maintenance status state
      const state: MaintenanceModeState = {
        enabled: true,
        startedAt: new Date().toISOString(),
        snapshotSummary: summary
      };
      this.set(STORAGE_KEYS.MAINTENANCE_STATUS, state);
      await setDoc(doc(firestore, 'app_metadata', 'maintenance_status'), JSON.parse(JSON.stringify(state)));

      this.updateSyncSuccess();
      this.notify();
      return { success: true, summary };
    } catch (err: any) {
      console.error('Failed to enable maintenance mode:', err);
      this.handleSyncError(err);
      return {
        success: false,
        summary: {
          itemsCount: 0,
          partiesCount: 0,
          suppliersCount: 0,
          salesCount: 0,
          purchasesCount: 0,
          ordersCount: 0,
          selfUseCount: 0,
          stockAdjustmentsCount: 0,
          stockMovementsCount: 0,
          physicalStockAuditsCount: 0,
          partyLogsCount: 0,
          supplierLogsCount: 0,
          usersCount: 0,
          totalRecords: 0
        },
        error: err?.message || 'Error creating maintenance snapshot'
      };
    }
  }

  public async disableMaintenanceModeAndRestore(): Promise<{ success: boolean; restoredRecords: number; error?: string }> {
    try {
      this.cloudSyncState.status = 'SYNCING';
      this.notify();

      let snapshot = this.getMaintenanceSnapshot();

      // If missing from local storage, fallback to pulling from Firestore backup collections
      if (!snapshot) {
        try {
          const fetchBackupCollection = async <T>(collName: string): Promise<T[]> => {
            const snap = await getDocs(collection(firestore, collName));
            return snap.docs.map(d => d.data() as T);
          };
          const backupSettingsDoc = await getDoc(doc(firestore, 'app_metadata', 'backup_settings'));
          const backupSettings = backupSettingsDoc.exists() ? backupSettingsDoc.data() as CompanySettings : this.getSettings();

          snapshot = {
            settings: backupSettings,
            items: await fetchBackupCollection<Item>('backup_items'),
            suppliers: await fetchBackupCollection<Supplier>('backup_suppliers'),
            parties: await fetchBackupCollection<Party>('backup_parties'),
            orders: await fetchBackupCollection<SupplierOrder>('backup_orders'),
            sales: await fetchBackupCollection<Sale>('backup_sales'),
            purchases: await fetchBackupCollection<Purchase>('backup_purchases'),
            selfUses: await fetchBackupCollection<SelfUse>('backup_self_uses'),
            stockAdjustments: await fetchBackupCollection<StockAdjustment>('backup_stock_adjustments'),
            physicalStockAudits: await fetchBackupCollection<PhysicalStockAudit>('backup_physical_stock_audits'),
            partyLogs: await fetchBackupCollection<PartyLog>('backup_party_logs'),
            supplierLogs: await fetchBackupCollection<SupplierLog>('backup_supplier_logs'),
            stockMovements: await fetchBackupCollection<StockMovement>('backup_stock_movements'),
            users: await fetchBackupCollection<User>('backup_users')
          };
        } catch (fetchErr) {
          console.warn('Fallback backup fetch error:', fetchErr);
        }
      }

      if (!snapshot) {
        throw new Error('No backup snapshot found to restore. Cannot revert data.');
      }

      let totalRestored = 0;

      // Helper function to restore a collection:
      // 1. Delete IDs created during maintenance mode
      // 2. Set snapshot records back into live Firestore & local storage
      const restoreCollection = async <T extends { id: string }>(
        collectionName: string,
        storageKey: string,
        snapshotItems: T[]
      ): Promise<number> => {
        const currentItems = this.get<T[]>(storageKey, []);
        const snapshotIds = new Set((snapshotItems || []).map(i => String(i.id)));
        const idsToDelete = currentItems
          .map(i => String(i.id))
          .filter(id => id && !snapshotIds.has(id));

        if (idsToDelete.length > 0) {
          await this.batchDeleteDocs(collectionName, idsToDelete);
        }
        if (snapshotItems && snapshotItems.length > 0) {
          await this.batchSetDocs(collectionName, snapshotItems);
        }
        this.set(storageKey, snapshotItems || []);
        return (snapshotItems || []).length;
      };

      // Restore all collections
      totalRestored += await restoreCollection('items', STORAGE_KEYS.ITEMS, snapshot.items || []);
      totalRestored += await restoreCollection('suppliers', STORAGE_KEYS.SUPPLIERS, snapshot.suppliers || []);
      totalRestored += await restoreCollection('parties', STORAGE_KEYS.PARTIES, snapshot.parties || []);
      totalRestored += await restoreCollection('orders', STORAGE_KEYS.ORDERS, snapshot.orders || []);
      totalRestored += await restoreCollection('sales', STORAGE_KEYS.SALES, snapshot.sales || []);
      totalRestored += await restoreCollection('purchases', STORAGE_KEYS.PURCHASES, snapshot.purchases || []);
      totalRestored += await restoreCollection('self_uses', STORAGE_KEYS.SELF_USES, snapshot.selfUses || []);
      totalRestored += await restoreCollection('stock_adjustments', STORAGE_KEYS.STOCK_ADJUSTMENTS, snapshot.stockAdjustments || []);
      totalRestored += await restoreCollection('physical_stock_audits', STORAGE_KEYS.PHYSICAL_STOCK_AUDITS, snapshot.physicalStockAudits || []);
      totalRestored += await restoreCollection('party_logs', STORAGE_KEYS.PARTY_LOGS, snapshot.partyLogs || []);
      totalRestored += await restoreCollection('supplier_logs', STORAGE_KEYS.SUPPLIER_LOGS, snapshot.supplierLogs || []);
      totalRestored += await restoreCollection('stock_movements', STORAGE_KEYS.STOCK_MOVEMENTS, snapshot.stockMovements || []);
      totalRestored += await restoreCollection('users', STORAGE_KEYS.USERS, snapshot.users || []);

      if (snapshot.settings) {
        this.set(STORAGE_KEYS.SETTINGS, snapshot.settings);
        await setDoc(doc(firestore, 'app_metadata', 'settings'), JSON.parse(JSON.stringify(snapshot.settings)));
      }

      // Clean up backup collections from Firebase
      const cleanBackupCollection = async (collName: string, items: any[]) => {
        if (items && items.length > 0) {
          try {
            await this.batchDeleteDocs(collName, items.map(i => String(i.id)).filter(Boolean));
          } catch (e) {
            console.warn(`Error cleaning up backup collection ${collName}:`, e);
          }
        }
      };

      await Promise.allSettled([
        cleanBackupCollection('backup_items', snapshot.items),
        cleanBackupCollection('backup_suppliers', snapshot.suppliers),
        cleanBackupCollection('backup_parties', snapshot.parties),
        cleanBackupCollection('backup_orders', snapshot.orders),
        cleanBackupCollection('backup_sales', snapshot.sales),
        cleanBackupCollection('backup_purchases', snapshot.purchases),
        cleanBackupCollection('backup_self_uses', snapshot.selfUses),
        cleanBackupCollection('backup_stock_adjustments', snapshot.stockAdjustments),
        cleanBackupCollection('backup_physical_stock_audits', snapshot.physicalStockAudits),
        cleanBackupCollection('backup_party_logs', snapshot.partyLogs),
        cleanBackupCollection('backup_supplier_logs', snapshot.supplierLogs),
        cleanBackupCollection('backup_stock_movements', snapshot.stockMovements),
        cleanBackupCollection('backup_users', snapshot.users),
        deleteDoc(doc(firestore, 'app_metadata', 'backup_settings')).catch(() => { })
      ]);

      // Set maintenance status to turned off
      const restoredState: MaintenanceModeState = {
        enabled: false,
        startedAt: undefined,
        snapshotSummary: undefined,
        lastRestoredAt: new Date().toISOString()
      };
      this.set(STORAGE_KEYS.MAINTENANCE_STATUS, restoredState);
      safeRemoveStorage(STORAGE_KEYS.MAINTENANCE_SNAPSHOT);
      await setDoc(doc(firestore, 'app_metadata', 'maintenance_status'), JSON.parse(JSON.stringify(restoredState)));

      this.updateSyncSuccess();
      this.notify();
      return { success: true, restoredRecords: totalRestored };
    } catch (err: any) {
      console.error('Failed to restore maintenance mode backup:', err);
      this.handleSyncError(err);
      return { success: false, restoredRecords: 0, error: err?.message || 'Failed to restore backup snapshot' };
    }
  }

  // --- SELECTIVE DATA DELETION ---
  public getDeletePreviewCounts(options: DeleteFilterOptions): {
    orders: number;
    purchases: number;
    sales: number;
    selfUse: number;
    adjustments: number;
    openingStock: number;
    items: number;
    suppliers: number;
    parties: number;
    total: number;
  } {
    const { fromDate, toDate, isAllTime } = options;
    const mods = options.modules || {
      orders: Boolean((options as any).deleteOrders || (options as any).orders),
      purchases: Boolean((options as any).deletePurchases || (options as any).purchases),
      sales: Boolean((options as any).deleteSales || (options as any).sales),
      selfUse: Boolean((options as any).deleteSelfUse || (options as any).selfUse),
      adjustments: Boolean((options as any).deleteStockAdjustments || (options as any).adjustments),
      openingStock: Boolean((options as any).deleteOpeningStock || (options as any).openingStock),
      items: Boolean((options as any).deleteItems || (options as any).items),
      suppliers: Boolean((options as any).deleteSuppliers || (options as any).suppliers),
      parties: Boolean((options as any).deleteParties || (options as any).parties),
    };

    const filterByDate = (dateVal?: string) => {
      if (isAllTime) return true;
      if (!dateVal) return true;
      if (!fromDate || !toDate) return true;
      return dateVal >= fromDate && dateVal <= toDate;
    };

    const counts = {
      orders: mods.orders ? this.getOrders().filter(o => filterByDate(o.orderDate)).length : 0,
      purchases: mods.purchases ? this.getPurchases().filter(p => filterByDate(p.billDate)).length : 0,
      sales: mods.sales ? this.getSales().filter(s => filterByDate(s.billDate)).length : 0,
      selfUse: mods.selfUse ? this.getSelfUses().filter(su => filterByDate(su.billDate)).length : 0,
      adjustments: mods.adjustments ? this.getStockAdjustments().filter(a => filterByDate(a.date)).length : 0,
      openingStock: mods.openingStock ? this.getStockMovements().filter(m => m.type === 'OPENING').length : 0,
      items: mods.items ? this.getItems().length : 0,
      suppliers: mods.suppliers ? this.getSuppliers().length : 0,
      parties: mods.parties ? this.getParties().length : 0,
      total: 0
    };

    counts.total = counts.orders + counts.purchases + counts.sales + counts.selfUse +
      counts.adjustments + counts.openingStock + counts.items + counts.suppliers + counts.parties;

    return counts;
  }

  public async deleteDataByFilter(options: DeleteFilterOptions): Promise<{ [key: string]: number }> {
    const { fromDate, toDate, isAllTime } = options;
    const mods = options.modules || {
      orders: Boolean((options as any).deleteOrders || (options as any).orders),
      purchases: Boolean((options as any).deletePurchases || (options as any).purchases),
      sales: Boolean((options as any).deleteSales || (options as any).sales),
      selfUse: Boolean((options as any).deleteSelfUse || (options as any).selfUse),
      adjustments: Boolean((options as any).deleteStockAdjustments || (options as any).adjustments),
      openingStock: Boolean((options as any).deleteOpeningStock || (options as any).openingStock),
      items: Boolean((options as any).deleteItems || (options as any).items),
      suppliers: Boolean((options as any).deleteSuppliers || (options as any).suppliers),
      parties: Boolean((options as any).deleteParties || (options as any).parties),
    };

    const filterByDate = (dateVal?: string) => {
      if (isAllTime) return true;
      if (!dateVal) return true;
      if (!fromDate || !toDate) return true;
      return dateVal >= fromDate && dateVal <= toDate;
    };

    const deletedCounts: { [key: string]: number } = {
      orders: 0,
      purchases: 0,
      sales: 0,
      selfUse: 0,
      adjustments: 0,
      openingStock: 0,
      items: 0,
      suppliers: 0,
      parties: 0
    };

    // Check if transactions are being deleted
    const isDeletingTransactions = Boolean(mods.purchases || mods.sales || mods.selfUse || mods.adjustments);

    // 0a. Capture current on-hand closing stock before deleting transaction movements
    const closingStocksByItem: { [itemId: string]: number } = {};
    if (isDeletingTransactions && !mods.items && !mods.openingStock) {
      const allMovements = this.getStockMovements();
      const allItems = this.getItems();
      allItems.forEach(item => {
        const itemMovements = allMovements.filter(m => m.itemId === item.id);
        const total = itemMovements.reduce((acc, m) => acc + (Number(m.qtyChange) || 0), 0);
        closingStocksByItem[item.id] = Number(total.toFixed(2));
      });
    }

    // 0b. Capture current customer outstanding balance before deleting sales/payments
    const closingBalancesByParty: { [partyId: string]: number } = {};
    if (isDeletingTransactions && !mods.parties) {
      const allParties = this.getParties();
      allParties.forEach(party => {
        const summary = this.getPartyBalanceSummary(party.id);
        closingBalancesByParty[party.id] = Number(summary.outstandingBalance.toFixed(2));
      });
    }

    // 0c. Capture current supplier net payable balance before deleting purchases/payments
    const closingPayablesBySupplier: { [supplierId: string]: number } = {};
    if (isDeletingTransactions && !mods.suppliers) {
      const allSuppliers = this.getSuppliers();
      allSuppliers.forEach(supplier => {
        const summary = this.getSupplierBalanceSummary(supplier.id);
        const bal = summary.payableBalance ?? summary.outstandingPayable ?? 0;
        closingPayablesBySupplier[supplier.id] = Number(bal.toFixed(2));
      });
    }

    // 1. Delete Orders
    if (mods.orders) {
      const allOrders = this.getOrders();
      const ordersToDelete = allOrders.filter(o => filterByDate(o.orderDate));
      const remainingOrders = allOrders.filter(o => !filterByDate(o.orderDate));
      deletedCounts.orders = ordersToDelete.length;
      this.set(STORAGE_KEYS.ORDERS, remainingOrders);
      if (ordersToDelete.length > 0) {
        await this.batchDeleteDocs('orders', ordersToDelete.map(o => o.id));
      }
    }

    // 2. Delete Purchases
    if (mods.purchases) {
      const allPurchases = this.getPurchases();
      const purchasesToDelete = allPurchases.filter(p => filterByDate(p.billDate));
      const remainingPurchases = allPurchases.filter(p => !filterByDate(p.billDate));
      deletedCounts.purchases = purchasesToDelete.length;
      this.set(STORAGE_KEYS.PURCHASES, remainingPurchases);

      const purIds = purchasesToDelete.map(p => p.id);
      if (purIds.length > 0) {
        await this.batchDeleteDocs('purchases', purIds);

        const allMovements = this.getStockMovements();
        const movToDelete = allMovements.filter(m => m.refType === 'PURCHASE' && purIds.includes(m.refId));
        const remainingMovements = allMovements.filter(m => !(m.refType === 'PURCHASE' && purIds.includes(m.refId)));
        this.set(STORAGE_KEYS.STOCK_MOVEMENTS, remainingMovements);
        if (movToDelete.length > 0) {
          await this.batchDeleteDocs('stock_movements', movToDelete.map(m => m.id));
        }
      }

      // Clean transactional supplier logs matching date
      const allSupplierLogs = this.getSupplierLogs();
      const supplierLogsToDelete = allSupplierLogs.filter(l => filterByDate(l.date));
      const remainingSupplierLogs = allSupplierLogs.filter(l => !filterByDate(l.date));
      this.set(STORAGE_KEYS.SUPPLIER_LOGS, remainingSupplierLogs);
      if (supplierLogsToDelete.length > 0) {
        await this.batchDeleteDocs('supplier_logs', supplierLogsToDelete.map(l => l.id));
      }
    }

    // 3. Delete Sales
    if (mods.sales) {
      const allSales = this.getSales();
      const salesToDelete = allSales.filter(s => filterByDate(s.billDate));
      const remainingSales = allSales.filter(s => !filterByDate(s.billDate));
      deletedCounts.sales = salesToDelete.length;
      this.set(STORAGE_KEYS.SALES, remainingSales);

      const saleIds = salesToDelete.map(s => s.id);
      if (saleIds.length > 0) {
        await this.batchDeleteDocs('sales', saleIds);

        const allMovements = this.getStockMovements();
        const movToDelete = allMovements.filter(m => m.refType === 'SALE' && saleIds.includes(m.refId));
        const remainingMovements = allMovements.filter(m => !(m.refType === 'SALE' && saleIds.includes(m.refId)));
        this.set(STORAGE_KEYS.STOCK_MOVEMENTS, remainingMovements);
        if (movToDelete.length > 0) {
          await this.batchDeleteDocs('stock_movements', movToDelete.map(m => m.id));
        }
      }

      // Clean transactional party logs matching date
      const allPartyLogs = this.getPartyLogs();
      const partyLogsToDelete = allPartyLogs.filter(l => filterByDate(l.date));
      const remainingPartyLogs = allPartyLogs.filter(l => !filterByDate(l.date));
      this.set(STORAGE_KEYS.PARTY_LOGS, remainingPartyLogs);
      if (partyLogsToDelete.length > 0) {
        await this.batchDeleteDocs('party_logs', partyLogsToDelete.map(l => l.id));
      }
    }

    // 4. Delete Self Use
    if (mods.selfUse) {
      const allSelfUses = this.getSelfUses();
      const selfUsesToDelete = allSelfUses.filter(su => filterByDate(su.billDate));
      const remainingSelfUses = allSelfUses.filter(su => !filterByDate(su.billDate));
      deletedCounts.selfUse = selfUsesToDelete.length;
      this.set(STORAGE_KEYS.SELF_USES, remainingSelfUses);

      const suIds = selfUsesToDelete.map(su => su.id);
      if (suIds.length > 0) {
        await this.batchDeleteDocs('self_uses', suIds);

        const allMovements = this.getStockMovements();
        const movToDelete = allMovements.filter(m => m.refType === 'SELF_USE' && suIds.includes(m.refId));
        const remainingMovements = allMovements.filter(m => !(m.refType === 'SELF_USE' && suIds.includes(m.refId)));
        this.set(STORAGE_KEYS.STOCK_MOVEMENTS, remainingMovements);
        if (movToDelete.length > 0) {
          await this.batchDeleteDocs('stock_movements', movToDelete.map(m => m.id));
        }
      }
    }

    // 5. Delete Adjustments
    if (mods.adjustments) {
      const allAdjustments = this.getStockAdjustments();
      const adjustmentsToDelete = allAdjustments.filter(a => filterByDate(a.date));
      const remainingAdjustments = allAdjustments.filter(a => !filterByDate(a.date));
      deletedCounts.adjustments = adjustmentsToDelete.length;
      this.set(STORAGE_KEYS.STOCK_ADJUSTMENTS, remainingAdjustments);

      const adjIds = adjustmentsToDelete.map(a => a.id);
      if (adjIds.length > 0) {
        await this.batchDeleteDocs('stock_adjustments', adjIds);

        const allMovements = this.getStockMovements();
        const movToDelete = allMovements.filter(m => m.refType === 'ADJUSTMENT' && adjIds.includes(m.refId));
        const remainingMovements = allMovements.filter(m => !(m.refType === 'ADJUSTMENT' && adjIds.includes(m.refId)));
        this.set(STORAGE_KEYS.STOCK_MOVEMENTS, remainingMovements);
        if (movToDelete.length > 0) {
          await this.batchDeleteDocs('stock_movements', movToDelete.map(m => m.id));
        }
      }

      // Also clean physical stock audits matching the date filter
      const allAudits = this.getPhysicalStockAudits();
      const auditsToDelete = allAudits.filter(a => filterByDate(a.auditDate));
      const remainingAudits = allAudits.filter(a => !filterByDate(a.auditDate));
      this.set(STORAGE_KEYS.PHYSICAL_STOCK_AUDITS, remainingAudits);
      if (auditsToDelete.length > 0) {
        await this.batchDeleteDocs('physical_stock_audits', auditsToDelete.map(a => a.id));
      }
    }

    const effectiveRolloverDate = toDate || new Date().toISOString().split('T')[0];

    // Rollover A: If transactions were deleted, roll forward the captured closing stock as the new openingStock!
    if (isDeletingTransactions && !mods.items && !mods.openingStock) {
      const allItems = this.getItems();
      const updatedItems = allItems.map(item => {
        const closingStock = closingStocksByItem[item.id] !== undefined ? closingStocksByItem[item.id] : (item.openingStock || 0);
        return {
          ...item,
          openingStock: closingStock
        };
      });
      this.set(STORAGE_KEYS.ITEMS, updatedItems);
      await this.batchSetDocs('items', updatedItems);

      // Refresh remaining movements: replace/set OPENING movements with the rolled-over closing stock
      const remainingMovements = this.getStockMovements().filter(m => m.type !== 'OPENING');
      const newOpeningMovements: StockMovement[] = updatedItems.map(item => ({
        id: `mov-init-${item.id}-${Date.now()}`,
        itemId: item.id,
        type: 'OPENING',
        qtyChange: Number((item.openingStock || 0).toFixed(2)),
        refType: 'OPENING',
        refId: item.id,
        refNo: 'OPENING',
        date: effectiveRolloverDate,
        notes: `Opening stock rolled over from closing balance on ${new Date().toLocaleDateString()}`,
        createdAt: new Date().toISOString()
      }));

      const finalMovements = [...newOpeningMovements, ...remainingMovements];
      this.set(STORAGE_KEYS.STOCK_MOVEMENTS, finalMovements);
      await this.batchSetDocs('stock_movements', newOpeningMovements);
    }

    // Rollover B: Roll forward Customer Outstanding Balances into Party Opening Balance & Date!
    if (isDeletingTransactions && !mods.parties) {
      const allParties = this.getParties();
      const updatedParties = allParties.map(party => {
        const closingBal = closingBalancesByParty[party.id] !== undefined ? closingBalancesByParty[party.id] : (party.openingBalance || 0);
        return {
          ...party,
          openingBalance: Number(closingBal.toFixed(2)),
          openingBalanceDate: effectiveRolloverDate
        };
      });
      this.set(STORAGE_KEYS.PARTIES, updatedParties);
      await this.batchSetDocs('parties', updatedParties);
    }

    // Rollover C: Roll forward Supplier Net Payables into Supplier Opening Balance & Date!
    if (isDeletingTransactions && !mods.suppliers) {
      const allSuppliers = this.getSuppliers();
      const updatedSuppliers = allSuppliers.map(supplier => {
        const closingPayable = closingPayablesBySupplier[supplier.id] !== undefined ? closingPayablesBySupplier[supplier.id] : (supplier.openingBalance || 0);
        return {
          ...supplier,
          openingBalance: Number(closingPayable.toFixed(2)),
          openingBalanceDate: effectiveRolloverDate
        };
      });
      this.set(STORAGE_KEYS.SUPPLIERS, updatedSuppliers);
      await this.batchSetDocs('suppliers', updatedSuppliers);
    }

    // 6. Delete Opening Stock (Wipes ALL OPENING movements & resets openingStock = 0 on all items)
    if (mods.openingStock) {
      const movements = this.getStockMovements();
      const nonOpening = movements.filter(m => m.type !== 'OPENING');
      const openingToDelete = movements.filter(m => m.type === 'OPENING');
      deletedCounts.openingStock = openingToDelete.length;
      this.set(STORAGE_KEYS.STOCK_MOVEMENTS, nonOpening);
      if (openingToDelete.length > 0) {
        await this.batchDeleteDocs('stock_movements', openingToDelete.map(m => m.id));
      }

      const items = this.getItems().map(it => ({ ...it, openingStock: 0 }));
      this.set(STORAGE_KEYS.ITEMS, items);
      if (items.length > 0) {
        await this.batchSetDocs('items', items);
      }
    }

    // 7. Delete Items (Only if explicitly checked)
    if (mods.items) {
      const items = this.getItems();
      deletedCounts.items = items.length;
      this.set(STORAGE_KEYS.ITEMS, []);
      this.set(STORAGE_KEYS.STOCK_MOVEMENTS, []);
      this.set(STORAGE_KEYS.PHYSICAL_STOCK_AUDITS, []);
      if (items.length > 0) {
        await this.batchDeleteDocs('items', items.map(i => i.id));
      }
      await this.batchDeleteDocs('stock_movements', this.getStockMovements().map(m => m.id));
      await this.batchDeleteDocs('physical_stock_audits', this.getPhysicalStockAudits().map(a => a.id));

      const allOrders = this.getOrders();
      if (allOrders.length > 0) {
        await this.batchDeleteDocs('orders', allOrders.map(o => o.id));
      }
      this.set(STORAGE_KEYS.ORDERS, []);
    }

    // 8. Delete Suppliers (Only if explicitly checked)
    if (mods.suppliers) {
      const suppliers = this.getSuppliers();
      deletedCounts.suppliers = suppliers.length;
      this.set(STORAGE_KEYS.SUPPLIERS, []);
      this.set(STORAGE_KEYS.SUPPLIER_LOGS, []);
      if (suppliers.length > 0) {
        await this.batchDeleteDocs('suppliers', suppliers.map(s => s.id));
      }
      await this.batchDeleteDocs('supplier_logs', this.getSupplierLogs().map(l => l.id));
    }

    // 9. Delete Parties (Only if explicitly checked)
    if (mods.parties) {
      const parties = this.getParties();
      deletedCounts.parties = parties.length;
      this.set(STORAGE_KEYS.PARTIES, []);
      this.set(STORAGE_KEYS.PARTY_LOGS, []);
      if (parties.length > 0) {
        await this.batchDeleteDocs('parties', parties.map(p => p.id));
      }
      await this.batchDeleteDocs('party_logs', this.getPartyLogs().map(l => l.id));
    }

    this.notify();
    return deletedCounts;
  }
}

export interface DeleteFilterOptions {
  fromDate?: string;
  toDate?: string;
  isCustomDate?: boolean;
  isAllTime?: boolean;
  modules?: {
    orders: boolean;
    purchases: boolean;
    sales: boolean;
    selfUse: boolean;
    adjustments: boolean;
    openingStock?: boolean;
    items?: boolean;
    suppliers?: boolean;
    parties?: boolean;
  };
  deleteSales?: boolean;
  deletePurchases?: boolean;
  deleteOrders?: boolean;
  deleteSelfUse?: boolean;
  deleteStockAdjustments?: boolean;
  deleteOpeningStock?: boolean;
  deleteItems?: boolean;
  deleteSuppliers?: boolean;
  deleteParties?: boolean;
}

export const db = new DatabaseService();
