export type Permission =
  // Dashboard
  | 'VIEW_DASHBOARD'
  // Orders
  | 'VIEW_ORDERS'
  | 'MANAGE_ORDERS'
  | 'VIEW_ORDERED'
  | 'RECEIVE_ORDER'
  // Purchases
  | 'VIEW_PURCHASES'
  | 'CREATE_PURCHASE'
  | 'EDIT_PURCHASE'
  | 'DELETE_PURCHASE'
  // Sales
  | 'VIEW_SALES'
  | 'CREATE_SALE'
  | 'EDIT_SALE'
  | 'DELETE_SALE'
  // Self-Use
  | 'VIEW_SELF_USE'
  | 'CREATE_SELF_USE'
  | 'EDIT_SELF_USE'
  | 'DELETE_SELF_USE'
  // Payments
  | 'COLLECT_PAYMENT'
  | 'PAY_SUPPLIER'
  // Masters
  | 'VIEW_MASTERS'
  | 'MANAGE_MASTERS'
  | 'MANAGE_PARTY_MASTER'
  | 'MANAGE_ITEM_MASTER'
  | 'MANAGE_SUPPLIER_MASTER'
  | 'MANAGE_OPENING_STOCK'
  // Physical Stock
  | 'VIEW_PHYSICAL_STOCK'
  | 'MANAGE_PHYSICAL_STOCK'
  // Reports
  | 'VIEW_REPORTS'
  | 'VIEW_SALES_REPORT'
  | 'VIEW_PURCHASE_REPORT'
  | 'VIEW_SELF_USE_REPORT'
  | 'VIEW_ITEM_STOCK_REPORT'
  | 'VIEW_PARTY_LEDGER_REPORT'
  | 'VIEW_SUPPLIER_LEDGER_REPORT'
  | 'VIEW_ITEM_LEDGER_REPORT'
  | 'VIEW_PHYSICAL_STOCK_REPORT'
  // Administration
  | 'ADJUST_STOCK'
  | 'MANAGE_USERS'
  | 'MANAGE_SETTINGS';

export type UserRole = 'ADMIN' | 'MANAGER' | 'OPERATOR' | 'CASHIER' | 'VIEWER';

export interface User {
  id: string;
  name: string;
  username: string;
  email?: string;
  password?: string;
  role: UserRole;
  permissions: Permission[];
  isActive: boolean;
  pin?: string;
  createdAt: string;
}

export interface Party {
  id: string;
  name: string; // Firm Name
  propName?: string; // Prop. Name
  propPhone?: string; // Prop. Phone Number
  phone: string; // Mobile 1
  phone2?: string; // Mobile 2
  contactPerson1?: string; // Contact 1 (Ref for Mobile 1)
  contactPerson2?: string; // Contact 2 (Ref for Mobile 2)
  email?: string; // Mail id
  address: string;
  block?: string;
  distt?: string;
  city?: string;
  state?: string;
  gstin: string; // Gst No.
  openingBalance: number;
  openingBalanceDate?: string; // YYYY-MM-DD as-on date for opening balance
  creditLimit: number;
  allowCredit?: boolean; // When true, customer can make partial/credit purchases
  partyType?: 'DEALER' | 'AMATEUR'; // Dealer vs Amateur (Retailer/End Customer)
  dealerProfitPercent?: number; // Custom profit % configured when party is a Dealer
  amateurProfitPercent?: number; // Custom profit % configured when party is an Amateur
  isActive: boolean; // When false, hidden from Sales dropdowns but visible in Party Master
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string; // Firm Name
  propName?: string; // Prop. Name
  propPhone?: string; // Prop. Phone Number
  whatsappNo?: string; // WhatsApp Number
  phone: string; // Mobile 1
  phone2?: string; // Mobile 2
  contactPerson1?: string; // Contact 1 (Ref for Mobile 1)
  contactPerson2?: string; // Contact 2 (Ref for Mobile 2)
  email?: string; // Mail id
  address: string;
  block?: string;
  distt?: string;
  city?: string;
  state?: string;
  gstin: string; // Gst No.
  bankName?: string;
  bankAccountNo?: string;
  ifscCode?: string;
  upiId?: string;
  qrCodeUrl?: string;
  isDefaultQr?: boolean;
  openingBalance: number;
  openingBalanceDate?: string; // YYYY-MM-DD as-on date for opening balance
  isActive: boolean;
  createdAt: string;
}

export interface ItemUnitPricing {
  unitName?: string;
  basicPrice?: number;
  gstPercent?: number;
  tranPercent?: number; // Transport %
  profPercent?: number; // Legacy Profit %
  profPercentAm?: number; // Amateur Profit %
  profPercentDeal?: number; // Dealer Profit %
  misPercent?: number;  // Misc %
  nettPrice?: number;
  roundUp?: number; // legacy/default round up for sale
  roundUpSale?: number; // Round-S (Sale Price round up)
  roundUpMrp?: number;  // Round-M (MRP round up)
  salePrice?: number; // Dealer rate
  mrp?: number;       // Amateur rate
  isActive?: boolean;
}

export interface ItemUnitSecondaryPricing extends ItemUnitPricing {
  conversionFactor?: number; // e.g. 1 UnitA = 40 UnitB
}

export interface Item {
  id: string;
  sno: string; // Business Item Code / Serial Number (unique)
  name: string;
  hsn?: string;
  description?: string;
  category: string;
  supplierId?: string;
  supplierName?: string;
  unit: string; // Primary unit representation
  hasSecondaryUnit?: boolean; // Optional Unit B toggle (Default OFF)
  minStock: number; // Reorder level threshold
  openingStock: number;
  purchaseRate: number; // Basic Price
  saleRate: number;     // Sale Price (Dealer rate)
  mrp?: number;         // MRP (Amateur rate)
  gstPercent: number;   // e.g. 0, 5, 12, 18, 28
  profPercentAm?: number;
  profPercentDeal?: number;
  roundUp?: number;
  roundUpSale?: number;
  roundUpMrp?: number;
  unitA?: ItemUnitPricing;
  unitB?: ItemUnitSecondaryPricing;
  isActive: boolean;
  disableRestockNotification?: boolean; // When true, item is excluded from pending order queue and low-stock alert badges
  createdAt: string;
}

export type MovementType =
  | 'OPENING'
  | 'PURCHASE_IN'
  | 'SALE_OUT'
  | 'SELF_USE_OUT'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT';

export interface StockMovement {
  id: string;
  itemId: string;
  type: MovementType;
  qtyChange: number; // Positive for IN, Negative for OUT
  refType: 'OPENING' | 'PURCHASE' | 'SALE' | 'SELF_USE' | 'ADJUSTMENT';
  refId: string;
  refNo: string;
  date: string; // YYYY-MM-DD
  notes?: string;
  createdAt: string;
}

export type OrderStatus = 'PENDING' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';

export interface OrderItem {
  id: string;
  sno: string; // Clean serial number on receipt
  itemId: string;
  itemName: string;
  description?: string;
  orderedQty: number;
  receivedQty: number;
  supplierId?: string;
  supplierName?: string;
  orderDate: string; // YYYY-MM-DD
  status: OrderStatus;
}

export interface SupplierOrder {
  id: string;
  orderNumber: string;
  orderDate: string; // YYYY-MM-DD
  supplierId: string;
  supplierName: string;
  status: OrderStatus;
  items: OrderItem[];
  notes?: string;
  createdAt: string;
}

export interface SaleItem {
  id: string;
  itemId: string;
  sno: string;
  itemName: string;
  unit?: string;
  category?: string;
  basicPrice: number;
  gstPercent: number;
  gstAmt: number;
  nettPrice: number;
  toPercent?: number;
  tranPercent?: number;
  profPercent?: number;
  profPercentAm?: number;
  profPercentDeal?: number;
  mrp?: number;
  misPercent?: number;
  salePrice: number;
  qty: number;
  amount: number;
  conversionFactor?: number;
  isSecondaryUnit?: boolean;
  baseQty?: number;
}

export interface PartyLog {
  id: string;
  partyId: string;
  partyName: string;
  date: string; // YYYY-MM-DD
  type: 'SALE' | 'PAYMENT' | 'OPENING_BALANCE' | 'CREDIT_ADJUSTMENT';
  refNo: string; // e.g. INV-1002, RCPT-001
  totalAmount: number; // Sale bill total or Payment receipt total
  paidAmount: number; // Received via cash + UPI
  balanceChange: number; // Positive = credit added to balance, Negative = payment reducing balance
  runningBalance?: number; // Calculated running balance after this transaction
  paymentMode?: 'CASH' | 'UPI' | 'CHEQUE' | 'BANK_TRANSFER' | 'COMBINED' | string;
  notes?: string;
  createdAt: string;
}

export interface SupplierLog {
  id: string;
  supplierId: string;
  supplierName: string;
  date: string; // YYYY-MM-DD
  type: 'PURCHASE' | 'PAYMENT' | 'OPENING_BALANCE' | 'CREDIT_ADJUSTMENT';
  refNo: string; // e.g. PUR-1002, PAY-001
  totalAmount: number; // Purchase bill total or Payment voucher total
  paidAmount: number; // Amount paid to supplier
  balanceChange: number; // Positive = payable increased (Purchase dues), Negative = payable reduced (Payment made)
  runningBalance?: number; // Calculated running payable balance after this transaction
  paymentMode?: 'CASH' | 'UPI' | 'CHEQUE' | 'BANK_TRANSFER' | 'COMBINED' | string;
  notes?: string;
  createdAt: string;
}

export interface Sale {
  id: string;
  billNo: string;
  billDate: string; // YYYY-MM-DD
  partyId: string;
  partyName: string;
  items: SaleItem[];
  basicTotal: number;
  gstTotal: number;
  roundUp: number;
  billTotal: number;
  recdCash: number;
  recdUpi: number;
  upiSupplierId?: string;
  upiSupplierName?: string;
  balanceDue?: number; // Unpaid credit balance (billTotal - (recdCash + recdUpi))
  isCreditSale?: boolean; // True if total paid < bill total
  notes?: string;
  createdAt: string;
}

export interface PurchaseItem {
  id: string;
  itemId: string;
  sno: string;
  itemName: string;
  unit?: string;
  basicPrice: number;
  gstPercent: number;
  gstAmt: number;
  nettPrice: number;
  toPercent?: number;
  roundup?: number;
  salePrice?: number;
  purchasePrice?: number;
  purchaseRate?: number;
  qty: number;
  amount: number;
  conversionFactor?: number;
  isSecondaryUnit?: boolean;
  baseQty?: number;
}

export interface Purchase {
  id: string;
  sno?: string; // Sequential purchase serial number (gap-free)
  billNo: string;
  billDate: string; // YYYY-MM-DD
  recdDate: string; // YYYY-MM-DD
  supplierId: string;
  supplierName: string;
  orderId?: string; // If fulfilled from an existing order
  items: PurchaseItem[];
  basicTotal: number;
  gstTotal: number;
  roundUp: number;
  billTotal: number;
  recdCash: number;
  recdUpi: number;
  paidCash?: number;
  paidUpi?: number;
  balanceDue?: number;
  notes?: string;
  createdAt: string;
}

export interface SelfUseItem {
  id: string;
  itemId: string;
  sno: string;
  itemName: string;
  unit?: string;
  category?: string;
  rate: number;
  qty: number;
  amount: number;
  conversionFactor?: number;
  isSecondaryUnit?: boolean;
  baseQty?: number;
}

export interface SelfUse {
  id: string;
  billNo: string;
  billDate: string; // YYYY-MM-DD
  category?: string;
  items: SelfUseItem[];
  totalAmount: number;
  reason?: string;
  remarks?: string;
  createdAt: string;
}

export interface StockAdjustment {
  id: string;
  adjustmentNo: string;
  date: string;
  itemId: string;
  itemName: string;
  previousStock: number;
  newStock: number;
  difference: number;
  type: 'INCREASE' | 'DECREASE';
  reason: string;
  adjustedBy: string;
  createdAt: string;
}

export interface CompanySettings {
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  currencySymbol: string;
  defaultGstPercent: number;
  defaultTransportPercent?: number;
  invoicePrefix: string;
  invoiceNextNumber?: number;
  invoicePadDigits?: number;
  purchasePrefix?: string;
  purchaseNextNumber?: number;
  purchasePadDigits?: number;
  selfUsePrefix: string;
  selfUseNextNumber?: number;
  selfUsePadDigits?: number;
  orderPrefix: string;
  orderNextNumber?: number;
  orderPadDigits?: number;
  physicalStockPrefix?: string;
  physicalStockNextNumber?: number;
  physicalStockPadDigits?: number;
}

export interface ItemStockSummary {
  item: Item;
  openingStock: number;
  purchaseQty: number;
  saleQty: number;
  selfUseQty: number;
  adjustmentQty: number;
  closingStock: number;
  isLowStock: boolean;
  activeOrder?: {
    orderNumber: string;
    supplierName: string;
    orderDate: string;
    status: OrderStatus;
    orderedQty: number;
  };
}

export interface PhysicalStockItem {
  itemId: string;
  itemName: string;
  itemCode?: string;
  category?: string;
  unit: string;
  systemStock: number;
  physicalStock: number;
  diffQty: number; // physicalStock - systemStock
  rate: number;
  diffValue: number; // diffQty * rate
}

export interface PhysicalStockAudit {
  id: string;
  auditNo: string;
  auditDate: string; // YYYY-MM-DD
  notes?: string;
  items: PhysicalStockItem[];
  totalSystemQty: number;
  totalPhysicalQty: number;
  totalDiffQty: number;
  totalDiffValue: number;
  createdAt: string;
}

export interface MaintenanceSnapshotSummary {
  itemsCount: number;
  partiesCount: number;
  suppliersCount: number;
  salesCount: number;
  purchasesCount: number;
  ordersCount: number;
  selfUseCount: number;
  stockAdjustmentsCount: number;
  stockMovementsCount: number;
  physicalStockAuditsCount: number;
  partyLogsCount: number;
  supplierLogsCount: number;
  usersCount: number;
  totalRecords: number;
}

export interface MaintenanceModeState {
  enabled: boolean;
  startedAt?: string;
  snapshotSummary?: MaintenanceSnapshotSummary;
  lastRestoredAt?: string;
}

export type ActiveNavTab =
  | 'DASHBOARD'
  | 'ORDER'
  | 'ORDERED'
  | 'PURCHASE'
  | 'SALE'
  | 'SELF_USE'
  | 'COLLECT_PAYMENT'
  | 'PAY_SUPPLIER'
  | 'PHYSICAL_STOCK'
  | 'PARTY'
  | 'ITEM'
  | 'SUPPLIER'
  | 'OPENING_STOCK'
  | 'REPORT_SALES'
  | 'REPORT_PURCHASES'
  | 'REPORT_SELF_USE'
  | 'REPORT_ITEM_STOCK'
  | 'REPORT_PARTY_LEDGER'
  | 'REPORT_SUPPLIER_LEDGER'
  | 'REPORT_ITEM_LEDGER'
  | 'REPORT_PHYSICAL_STOCK'
  | 'ADMIN'
  | 'USER';

