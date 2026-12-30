// Shared domain types, enums, RBAC permissions, and Bangladesh localization helpers

export type Language = 'en' | 'bn';

export enum RoleName {
  SUPER_ADMIN = 'Super Admin',
  ADMIN = 'Admin',
  MANAGER = 'Manager',
  ACCOUNTANT = 'Accountant',
  SALES_STAFF = 'Sales Staff',
  CUSTOMER = 'Customer',
}

export type Permission =
  | 'dashboard:view'
  | 'products:view'
  | 'products:manage'
  | 'orders:view'
  | 'orders:manage'
  | 'orders:refund'
  | 'inventory:view'
  | 'inventory:manage'
  | 'purchases:manage'
  | 'accounting:view'
  | 'accounting:post'
  | 'accounting:reverse'
  | 'expenses:manage'
  | 'reports:view'
  | 'reports:export'
  | 'users:manage'
  | 'settings:manage'
  | 'audit:view';

export const ROLE_PERMISSIONS: Record<RoleName, Permission[]> = {
  [RoleName.SUPER_ADMIN]: [
    'dashboard:view', 'products:view', 'products:manage',
    'orders:view', 'orders:manage', 'orders:refund',
    'inventory:view', 'inventory:manage', 'purchases:manage',
    'accounting:view', 'accounting:post', 'accounting:reverse',
    'expenses:manage', 'reports:view', 'reports:export',
    'users:manage', 'settings:manage', 'audit:view',
  ],
  [RoleName.ADMIN]: [
    'dashboard:view', 'products:view', 'products:manage',
    'orders:view', 'orders:manage', 'orders:refund',
    'inventory:view', 'inventory:manage', 'purchases:manage',
    'accounting:view', 'accounting:post', 'expenses:manage',
    'reports:view', 'reports:export', 'users:manage', 'settings:manage', 'audit:view',
  ],
  [RoleName.MANAGER]: [
    'dashboard:view', 'products:view', 'products:manage',
    'orders:view', 'orders:manage',
    'inventory:view', 'inventory:manage', 'purchases:manage',
    'accounting:view', 'reports:view', 'reports:export',
  ],
  [RoleName.ACCOUNTANT]: [
    'dashboard:view', 'orders:view', 'orders:refund',
    'inventory:view', 'accounting:view', 'accounting:post',
    'accounting:reverse', 'expenses:manage', 'reports:view',
    'reports:export', 'audit:view',
  ],
  [RoleName.SALES_STAFF]: [
    'dashboard:view', 'products:view', 'orders:view', 'orders:manage', 'inventory:view',
  ],
  [RoleName.CUSTOMER]: [],
};

export function hasPermission(role: RoleName, perm: Permission): boolean {
  return (ROLE_PERMISSIONS[role] || []).includes(perm);
}

export enum OrderStatus {
  PENDING = 'Pending',
  CONFIRMED = 'Confirmed',
  PROCESSING = 'Processing',
  SHIPPED = 'Shipped',
  DELIVERED = 'Delivered',
  CANCELLED = 'Cancelled',
  RETURNED = 'Returned',
}

export enum PaymentMethod {
  COD = 'Cash on Delivery',
  CASH = 'Cash',
  BANK_TRANSFER = 'Bank Transfer',
  BKASH = 'bKash',
  NAGAD = 'Nagad',
  ROCKET = 'Rocket',
}

export enum PaymentStatus {
  UNPAID = 'Unpaid',
  PARTIAL = 'Partial',
  PAID = 'Paid',
  REFUNDED = 'Refunded',
}

export enum AccountType {
  ASSET = 'Asset',
  LIABILITY = 'Liability',
  EQUITY = 'Equity',
  REVENUE = 'Revenue',
  EXPENSE = 'Expense',
}

export enum StockMovementType {
  OPENING = 'Opening Stock',
  PURCHASE = 'Purchase',
  RESERVE = 'Order Reservation',
  RELEASE = 'Reservation Release',
  SALE = 'Order Deduction',
  ADJUSTMENT_IN = 'Adjustment (+)',
  ADJUSTMENT_OUT = 'Adjustment (-)',
  TRANSFER_IN = 'Transfer In',
  TRANSFER_OUT = 'Transfer Out',
  RETURN = 'Customer Return',
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: RoleName;
  active: boolean;
  lastLoginAt?: string;
  createdAt: string;
  passwordHash?: string; // server only, stripped before sending to client
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: RoleName;
  active: boolean;
  lastLoginAt?: string;
  createdAt: string;
}

export interface CustomerRecord {
  id: string;
  userId?: string;
  name: string;
  phone: string;
  email?: string;
  division: string;
  district: string;
  thana: string;
  addressLine: string;
  postalCode?: string;
  totalOrders: number;
  totalSpent: number;
  receivableBalance: number;
  createdAt: string;
}

export interface CategoryRecord {
  id: string;
  nameEn: string;
  nameBn: string;
  slug: string;
  description: string;
  active: boolean;
  sortOrder: number;
}

export interface SupplierRecord {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  payableBalance: number;
  active: boolean;
  createdAt: string;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  barcode: string;
  size: string;
  color: string;
  purchasePrice: number;
  sellingPrice: number;
  discountPercent: number;
  stockQty: number;
  reservedQty: number;
  lowStockThreshold: number;
}

export interface ProductRecord {
  id: string;
  sku: string;
  barcode: string;
  nameEn: string;
  nameBn: string;
  descriptionEn: string;
  descriptionBn: string;
  categoryId: string;
  supplierId: string;
  images: string[];
  purchasePrice: number;
  sellingPrice: number;
  discountPercent: number;
  taxPercent: number;
  lowStockThreshold: number;
  active: boolean;
  archived: boolean;
  featured: boolean;
  rating: number;
  reviewCount: number;
  variants: ProductVariant[];
  createdAt: string;
  updatedAt: string;
}

export interface WarehouseInventoryRecord {
  id: string;
  variantId: string;
  warehouse: 'Main Dhaka' | 'Chattogram Hub' | 'Retail Outlet';
  quantity: number;
  reservedQty: number;
  updatedAt: string;
}

export interface StockMovementRecord {
  id: string;
  variantId: string;
  productName: string;
  sku: string;
  warehouse: string;
  type: StockMovementType;
  quantityDelta: number;
  reservedDelta: number;
  balanceAfter: number;
  referenceType: 'Order' | 'Purchase' | 'Adjustment' | 'Transfer' | 'Return' | 'Opening';
  referenceId: string;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface PurchaseItem {
  variantId: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
}

export interface PurchaseRecord {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  warehouse: 'Main Dhaka' | 'Chattogram Hub' | 'Retail Outlet';
  items: PurchaseItem[];
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  status: 'Received' | 'Partial' | 'Due';
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface OrderItem {
  productId: string;
  variantId: string;
  productNameEn: string;
  productNameBn: string;
  sku: string;
  size: string;
  color: string;
  quantity: number;
  returnedQty: number;
  unitPrice: number;
  unitCost: number;
  discountAmount: number;
  taxAmount: number;
  lineTotal: number;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  idempotencyKey?: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  shippingAddress: {
    division: string;
    district: string;
    thana: string;
    addressLine: string;
    postalCode?: string;
  };
  items: OrderItem[];
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  deliveryFee: number;
  grandTotal: number;
  paidAmount: number;
  refundedAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  stockState: 'Reserved' | 'Deducted' | 'Released' | 'Partially Returned' | 'Returned';
  revenueJournalId?: string;
  notes?: string;
  statusHistory: Array<{
    status: OrderStatus;
    note: string;
    changedBy: string;
    at: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  referenceNumber: string;
  direction: 'Inflow' | 'Outflow';
  partyType: 'Customer' | 'Supplier';
  partyId: string;
  partyName: string;
  orderId?: string;
  purchaseId?: string;
  amount: number;
  method: PaymentMethod;
  transactionRef?: string;
  isRefund?: boolean;
  journalEntryId?: string;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface ReturnRecord {
  id: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  items: Array<{
    variantId: string;
    productName: string;
    sku: string;
    quantity: number;
    refundAmount: number;
    costAmount: number;
    restock: boolean;
  }>;
  totalRefund: number;
  refundMethod: PaymentMethod;
  reason: string;
  journalEntryId?: string;
  createdBy: string;
  createdAt: string;
}

export interface AccountRecord {
  id: string;
  code: string;
  nameEn: string;
  nameBn: string;
  type: AccountType;
  normalBalance: 'Debit' | 'Credit';
  isSystem: boolean;
  isCashOrBank: boolean;
  active: boolean;
}

export interface JournalLine {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description: string;
}

export interface JournalEntryRecord {
  id: string;
  entryNumber: string;
  entryDate: string; // YYYY-MM-DD (Asia/Dhaka)
  referenceType: 'Order' | 'Payment' | 'Purchase' | 'Expense' | 'Income' | 'Return' | 'Transfer' | 'Manual' | 'Reversal' | 'Opening';
  referenceId: string;
  dedupeKey?: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  status: 'Posted' | 'Reversed';
  reversedByEntryId?: string;
  reversalOfEntryId?: string;
  createdBy: string;
  createdAt: string;
}

export interface ExpenseRecord {
  id: string;
  expenseNumber: string;
  category: string;
  accountId: string;
  paidFromAccountId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  description: string;
  expenseDate: string; // YYYY-MM-DD
  journalEntryId: string;
  createdBy: string;
  createdAt: string;
}

export interface IncomeRecord {
  id: string;
  incomeNumber: string;
  category: string;
  accountId: string;
  receivedToAccountId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  description: string;
  incomeDate: string; // YYYY-MM-DD
  journalEntryId: string;
  createdBy: string;
  createdAt: string;
}

export interface ReviewRecord {
  id: string;
  productId: string;
  customerName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId?: string;
  titleEn: string;
  titleBn: string;
  messageEn: string;
  messageBn: string;
  read: boolean;
  type: 'order' | 'stock' | 'finance' | 'system';
  createdAt: string;
}

export interface StoreSettings {
  companyNameEn: string;
  companyNameBn: string;
  taglineEn: string;
  taglineBn: string;
  email: string;
  phone: string;
  address: string;
  binNumber: string;
  invoicePrefix: string;
  invoiceFooter: string;
  taxPercent: number;
  deliveryFeeDhaka: number;
  deliveryFeeOutsideDhaka: number;
  freeDeliveryThreshold: number;
  currency: 'BDT';
  currencySymbol: '৳';
  defaultLanguage: Language;
  timezone: 'Asia/Dhaka';
  dateFormat: 'DD-MM-YYYY';
  enabledPaymentMethods: PaymentMethod[];
  bkashNumber: string;
  nagadNumber: string;
  bankDetails: string;
  notifyOnLowStock: boolean;
  notifyOnNewOrder: boolean;
}

export interface AuditLogRecord {
  id: string;
  userId: string;
  userEmail: string;
  userRole: string;
  action: string;
  entity: string;
  entityId: string;
  details: string;
  ipAddress?: string;
  createdAt: string;
}

export interface LoginHistoryRecord {
  id: string;
  userId: string;
  email: string;
  role: string;
  success: boolean;
  reason?: string;
  at: string;
}

// =========================================================================
// Localization & Bangladesh Formatting Helpers
// =========================================================================

export const BD_DIVISIONS = [
  'Dhaka',
  'Chattogram',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Sylhet',
  'Rangpur',
  'Mymensingh',
] as const;

export function isValidBangladeshPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  return /^(?:\+?88)?01[3-9]\d{8}$/.test(cleaned);
}

export function normalizeBangladeshPhone(phone: string): string {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+88')) return cleaned.slice(3);
  if (cleaned.startsWith('88')) return cleaned.slice(2);
  return cleaned;
}

export function formatBDT(amount: number): string {
  const n = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(n));
  return `${n < 0 ? '-' : ''}৳${formatted}`;
}

export function getDhakaDateISO(dateInput: Date | string = new Date()): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${day}`;
}

export function formatDhakaDate(dateInput: Date | string): string {
  if (!dateInput) return '—';
  // Handle pure YYYY-MM-DD strings without timezone shifting
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    const [y, m, d] = dateInput.split('-');
    return `${d}-${m}-${y}`;
  }
  const iso = getDhakaDateISO(dateInput);
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

export function formatDhakaDateTime(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '—';
  const dateStr = formatDhakaDate(d);
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${dateStr}, ${timeStr}`;
}

export function roundMoney(val: number): number {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

export function safeImageUrl(url: string | undefined): string {
  if (!url) return '';
  if (url.startsWith('/')) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return url;
    }
    return '';
  } catch {
    return '';
  }
}

export function computeEffectiveUnitPrice(price: number, discountPercent: number): number {
  return roundMoney(price * (1 - Math.max(0, Math.min(100, discountPercent)) / 100));
}
