import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  AccountRecord,
  AccountType,
  AuditLogRecord,
  CategoryRecord,
  CustomerRecord,
  ExpenseRecord,
  IncomeRecord,
  JournalEntryRecord,
  LoginHistoryRecord,
  NotificationRecord,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  ProductRecord,
  PurchaseRecord,
  ReturnRecord,
  ReviewRecord,
  RoleName,
  StockMovementRecord,
  StockMovementType,
  StoreSettings,
  SupplierRecord,
  UserRecord,
  WarehouseInventoryRecord,
  getDhakaDateISO,
  roundMoney,
} from '../shared/types.ts';
import { postJournalEntry } from './accounting.ts';

export interface DatabaseState {
  version: number;
  users: UserRecord[];
  customers: CustomerRecord[];
  categories: CategoryRecord[];
  suppliers: SupplierRecord[];
  products: ProductRecord[];
  warehouseInventory: WarehouseInventoryRecord[];
  stockMovements: StockMovementRecord[];
  purchases: PurchaseRecord[];
  orders: OrderRecord[];
  payments: PaymentRecord[];
  returns: ReturnRecord[];
  accounts: AccountRecord[];
  journalEntries: JournalEntryRecord[];
  expenses: ExpenseRecord[];
  incomes: IncomeRecord[];
  reviews: ReviewRecord[];
  wishlists: Record<string, string[]>; // userId -> productIds
  notifications: NotificationRecord[];
  settings: StoreSettings;
  auditLogs: AuditLogRecord[];
  loginHistory: LoginHistoryRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'four_stars_erp.json');

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function buildInitialSeed(): DatabaseState {
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();
  const dateDaysAgo = (d: number) => getDhakaDateISO(daysAgo(d));

  const accounts: AccountRecord[] = [
    { id: 'acc_1010', code: '1010', nameEn: 'Cash in Hand', nameBn: 'হাতে নগদ', type: AccountType.ASSET, normalBalance: 'Debit', isSystem: true, isCashOrBank: true, active: true },
    { id: 'acc_1020', code: '1020', nameEn: 'Bank Account (DBBL)', nameBn: 'ব্যাংক হিসাব (ডিবিবিএল)', type: AccountType.ASSET, normalBalance: 'Debit', isSystem: true, isCashOrBank: true, active: true },
    { id: 'acc_1030', code: '1030', nameEn: 'MFS Wallet (bKash/Nagad)', nameBn: 'এমএফএস ওয়ালেট (বিকাশ/নগদ)', type: AccountType.ASSET, normalBalance: 'Debit', isSystem: true, isCashOrBank: true, active: true },
    { id: 'acc_1100', code: '1100', nameEn: 'Accounts Receivable', nameBn: 'প্রাপ্য হিসাব', type: AccountType.ASSET, normalBalance: 'Debit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_1200', code: '1200', nameEn: 'Merchandise Inventory', nameBn: 'পণ্য মজুদ', type: AccountType.ASSET, normalBalance: 'Debit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_2010', code: '2010', nameEn: 'Accounts Payable', nameBn: 'প্রদেয় হিসাব', type: AccountType.LIABILITY, normalBalance: 'Credit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_2100', code: '2100', nameEn: 'VAT / Tax Payable', nameBn: 'ভ্যাট / কর প্রদেয়', type: AccountType.LIABILITY, normalBalance: 'Credit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_2200', code: '2200', nameEn: 'Customer Advances', nameBn: 'গ্রাহক অগ্রিম', type: AccountType.LIABILITY, normalBalance: 'Credit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_3010', code: '3010', nameEn: "Owner's Capital", nameBn: 'মালিকের মূলধন', type: AccountType.EQUITY, normalBalance: 'Credit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_3020', code: '3020', nameEn: 'Retained Earnings', nameBn: 'সংরক্ষিত আয়', type: AccountType.EQUITY, normalBalance: 'Credit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_4010', code: '4010', nameEn: 'Sales Revenue', nameBn: 'বিক্রয় আয়', type: AccountType.REVENUE, normalBalance: 'Credit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_4020', code: '4020', nameEn: 'Sales Returns & Allowances', nameBn: 'বিক্রয় ফেরত', type: AccountType.REVENUE, normalBalance: 'Debit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_4030', code: '4030', nameEn: 'Delivery Fee Income', nameBn: 'ডেলিভারি ফি আয়', type: AccountType.REVENUE, normalBalance: 'Credit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_4090', code: '4090', nameEn: 'Other Operating Income', nameBn: 'অন্যান্য পরিচালন আয়', type: AccountType.REVENUE, normalBalance: 'Credit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_5010', code: '5010', nameEn: 'Cost of Goods Sold', nameBn: 'বিক্রীত পণ্যের ব্যয়', type: AccountType.EXPENSE, normalBalance: 'Debit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_5100', code: '5100', nameEn: 'Rent & Utilities', nameBn: 'ভাড়া ও ইউটিলিটি', type: AccountType.EXPENSE, normalBalance: 'Debit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_5200', code: '5200', nameEn: 'Salaries & Wages', nameBn: 'বেতন ও মজুরি', type: AccountType.EXPENSE, normalBalance: 'Debit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_5300', code: '5300', nameEn: 'Marketing & Promotion', nameBn: 'মার্কেটিং ও প্রচারণা', type: AccountType.EXPENSE, normalBalance: 'Debit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_5400', code: '5400', nameEn: 'Packaging & Logistics', nameBn: 'প্যাকেজিং ও লজিস্টিকস', type: AccountType.EXPENSE, normalBalance: 'Debit', isSystem: true, isCashOrBank: false, active: true },
    { id: 'acc_5500', code: '5500', nameEn: 'General & Admin Expense', nameBn: 'সাধারণ ও প্রশাসনিক খরচ', type: AccountType.EXPENSE, normalBalance: 'Debit', isSystem: true, isCashOrBank: false, active: true },
  ];

  const categories: CategoryRecord[] = [
    { id: 'cat_apparel', nameEn: 'Heritage Apparel', nameBn: 'ঐতিহ্যবাহী পোশাক', slug: 'heritage-apparel', description: 'Tailored cotton Panjabis and handwoven Dhakai Jamdani sarees.', active: true, sortOrder: 1 },
    { id: 'cat_leather', nameEn: 'Leather Goods', nameBn: 'চামড়াজাত পণ্য', slug: 'leather-goods', description: 'Full-grain espresso totes, wallets, and travel essentials.', active: true, sortOrder: 2 },
    { id: 'cat_homeware', nameEn: 'Home & Ceramic', nameBn: 'হোম ও সিরামিক', slug: 'home-ceramic', description: 'Artisanal stoneware tea sets and brass serving pieces.', active: true, sortOrder: 3 },
    { id: 'cat_audio', nameEn: 'Personal Audio', nameBn: 'পার্সোনাল অডিও', slug: 'personal-audio', description: 'Acoustic wireless headphones and precision studio accessories.', active: true, sortOrder: 4 },
  ];

  const suppliers: SupplierRecord[] = [
    { id: 'sup_aarong_loom', name: 'Rupganj Handloom Guild', contactPerson: 'Rafiqul Islam', phone: '01711223344', email: 'trade@rupganjloom.example', address: 'Narayanganj, Dhaka Division', payableBalance: 0, active: true, createdAt: daysAgo(90) },
    { id: 'sup_hazaribagh', name: 'Savar Tanneries Collective', contactPerson: 'Kamrul Hasan', phone: '01819334455', email: 'orders@savarleather.example', address: 'Hemayetpur, Savar, Dhaka', payableBalance: 0, active: true, createdAt: daysAgo(85) },
    { id: 'sup_dhamrai', name: 'Dhamrai Clay & Brass Works', contactPerson: 'Nusrat Jahan', phone: '01912556677', email: 'studio@dhamraiclay.example', address: 'Dhamrai, Dhaka', payableBalance: 0, active: true, createdAt: daysAgo(75) },
    { id: 'sup_acoustics', name: 'Meridian Tech Distribution', contactPerson: 'Tanvir Ahmed', phone: '01678990011', email: 'b2b@meridiantech.example', address: 'Banani, Dhaka 1213', payableBalance: 0, active: true, createdAt: daysAgo(60) },
  ];

  const products: ProductRecord[] = [
    {
      id: 'prod_panjabi',
      sku: 'FS-PAN-101',
      barcode: '8941001001015',
      nameEn: 'Ivory Organic Cotton Panjabi',
      nameBn: 'আইভরি অর্গানিক কটন পাঞ্জাবি',
      descriptionEn: 'Breathable long-staple Bangladeshi cotton tailored with tonal geometric collar embroidery and natural mother-of-pearl buttons. Ideal for festive gatherings and warm Dhaka evenings.',
      descriptionBn: 'বাংলাদেশি অর্গানিক সুতি কাপড়ে তৈরি সূক্ষ্ম এমব্রয়ডারি কলার ও পার্ল বাটনসহ প্রিমিয়াম পাঞ্জাবি।',
      categoryId: 'cat_apparel',
      supplierId: 'sup_aarong_loom',
      images: ['/src/assets/images/product_panjabi_cotton_1798620448012.jpg'],
      purchasePrice: 1450,
      sellingPrice: 2850,
      discountPercent: 0,
      taxPercent: 5,
      lowStockThreshold: 6,
      active: true,
      archived: false,
      featured: true,
      rating: 4.9,
      reviewCount: 2,
      variants: [
        { id: 'var_pan_m', productId: 'prod_panjabi', sku: 'FS-PAN-101-M', barcode: '8941001001015', size: 'M (40)', color: 'Ivory', purchasePrice: 1450, sellingPrice: 2850, discountPercent: 0, stockQty: 22, reservedQty: 0, lowStockThreshold: 6 },
        { id: 'var_pan_l', productId: 'prod_panjabi', sku: 'FS-PAN-101-L', barcode: '8941001001022', size: 'L (42)', color: 'Ivory', purchasePrice: 1450, sellingPrice: 2850, discountPercent: 0, stockQty: 18, reservedQty: 0, lowStockThreshold: 6 },
        { id: 'var_pan_xl', productId: 'prod_panjabi', sku: 'FS-PAN-101-XL', barcode: '8941001001039', size: 'XL (44)', color: 'Ivory', purchasePrice: 1450, sellingPrice: 2950, discountPercent: 0, stockQty: 4, reservedQty: 0, lowStockThreshold: 6 },
      ],
      createdAt: daysAgo(45),
      updatedAt: daysAgo(2),
    },
    {
      id: 'prod_jamdani',
      sku: 'FS-JAM-201',
      barcode: '8941001002012',
      nameEn: 'Emerald Dhakai Jamdani Saree',
      nameBn: 'এমেরাল্ড ঢাকাই জামদানি শাড়ি',
      descriptionEn: 'Handwoven over three weeks by master artisans in Rupganj using fine muslin-silk blend and deep emerald zari motifs. Includes woven border authenticity mark.',
      descriptionBn: 'রূপগঞ্জের দক্ষ তাঁতিদের হাতে বোনা মসলিন-সিল্ক মিশ্রিত এমেরাল্ড ঢাকাই জামদানি শাড়ি।',
      categoryId: 'cat_apparel',
      supplierId: 'sup_aarong_loom',
      images: ['/src/assets/images/product_jamdani_saree_1798620447577.jpg'],
      purchasePrice: 5200,
      sellingPrice: 8900,
      discountPercent: 5,
      taxPercent: 5,
      lowStockThreshold: 4,
      active: true,
      archived: false,
      featured: true,
      rating: 5.0,
      reviewCount: 2,
      variants: [
        { id: 'var_jam_std', productId: 'prod_jamdani', sku: 'FS-JAM-201-STD', barcode: '8941001002012', size: '12 Haat', color: 'Ivory / Emerald', purchasePrice: 5200, sellingPrice: 8900, discountPercent: 5, stockQty: 9, reservedQty: 0, lowStockThreshold: 4 },
      ],
      createdAt: daysAgo(40),
      updatedAt: daysAgo(3),
    },
    {
      id: 'prod_tote',
      sku: 'FS-LTH-301',
      barcode: '8941001003019',
      nameEn: 'Espresso Leather Tote & Wallet Set',
      nameBn: 'এসপ্রেসো লেদার টোট ও ওয়ালেট সেট',
      descriptionEn: 'Vegetable-tanned full-grain cowhide tote fitted for a 15-inch laptop, paired with a matching slim bifold wallet and antique brushed brass hardware.',
      descriptionBn: '১৫-ইঞ্চি ল্যাপটপ ধারণক্ষম ফুল-গ্রেইন চামড়ার টোট ব্যাগ ও ম্যাচিং স্লিম ওয়ালেট সেট।',
      categoryId: 'cat_leather',
      supplierId: 'sup_hazaribagh',
      images: ['/src/assets/images/product_leather_tote_1798620448798.jpg'],
      purchasePrice: 3600,
      sellingPrice: 6400,
      discountPercent: 0,
      taxPercent: 5,
      lowStockThreshold: 5,
      active: true,
      archived: false,
      featured: true,
      rating: 4.8,
      reviewCount: 1,
      variants: [
        { id: 'var_tote_esp', productId: 'prod_tote', sku: 'FS-LTH-301-ESP', barcode: '8941001003019', size: 'Standard', color: 'Espresso', purchasePrice: 3600, sellingPrice: 6400, discountPercent: 0, stockQty: 14, reservedQty: 0, lowStockThreshold: 5 },
      ],
      createdAt: daysAgo(38),
      updatedAt: daysAgo(4),
    },
    {
      id: 'prod_teaset',
      sku: 'FS-CER-401',
      barcode: '8941001004016',
      nameEn: 'Stoneware Tea Set & Brass Tray',
      nameBn: 'স্টোনওয়্যার টি সেট ও ব্রাস ট্রে',
      descriptionEn: 'Two-tone matte charcoal and alabaster stoneware teapot with twin cups arranged on a solid brushed brass tray crafted in Dhamrai.',
      descriptionBn: 'ধামরাইয়ে তৈরি ব্রাশড ব্রাস ট্রেসহ ম্যাট চারকোল ও ক্রিম সিরামিক টি-পট এবং দুটি কাপ।',
      categoryId: 'cat_homeware',
      supplierId: 'sup_dhamrai',
      images: ['/src/assets/images/product_ceramic_tea_1798620448435.jpg'],
      purchasePrice: 1850,
      sellingPrice: 3450,
      discountPercent: 10,
      taxPercent: 5,
      lowStockThreshold: 5,
      active: true,
      archived: false,
      featured: true,
      rating: 4.7,
      reviewCount: 1,
      variants: [
        { id: 'var_tea_chr', productId: 'prod_teaset', sku: 'FS-CER-401-CHR', barcode: '8941001004016', size: '3-Piece Set', color: 'Charcoal / Cream', purchasePrice: 1850, sellingPrice: 3450, discountPercent: 10, stockQty: 12, reservedQty: 0, lowStockThreshold: 5 },
      ],
      createdAt: daysAgo(34),
      updatedAt: daysAgo(1),
    },
    {
      id: 'prod_audio',
      sku: 'FS-AUD-501',
      barcode: '8941001005013',
      nameEn: 'Monolith ANC Wireless Headphones',
      nameBn: 'মনোলিথ ওয়্যারলেস হেডফোন',
      descriptionEn: 'Anodized aluminum over-ear headphones engineered with active noise cancellation, 42-hour battery endurance, and USB-C fast charging.',
      descriptionBn: 'অ্যাক্টিভ নয়েজ ক্যান্সেলেশন ও ৪২ ঘন্টা ব্যাটারি লাইফসহ প্রিমিয়াম ওয়্যারলেস হেডফোন।',
      categoryId: 'cat_audio',
      supplierId: 'sup_acoustics',
      images: ['/src/assets/images/product_wireless_audio_1798620449710.jpg'],
      purchasePrice: 6800,
      sellingPrice: 10500,
      discountPercent: 0,
      taxPercent: 5,
      lowStockThreshold: 5,
      active: true,
      archived: false,
      featured: true,
      rating: 4.9,
      reviewCount: 1,
      variants: [
        { id: 'var_aud_blk', productId: 'prod_audio', sku: 'FS-AUD-501-BLK', barcode: '8941001005013', size: 'Over-Ear', color: 'Obsidian Black', purchasePrice: 6800, sellingPrice: 10500, discountPercent: 0, stockQty: 3, reservedQty: 0, lowStockThreshold: 5 },
      ],
      createdAt: daysAgo(30),
      updatedAt: daysAgo(2),
    },
    {
      id: 'prod_wallet',
      sku: 'FS-LTH-302',
      barcode: '8941001003026',
      nameEn: 'Heritage Slim Bifold Wallet',
      nameBn: 'হেরিটেজ স্লিম বাইফোল্ড ওয়ালেট',
      descriptionEn: 'Hand-stitched minimalist wallet accommodating 8 cards and BDT notes without pocket bulk. Finished with natural beeswax edge coating.',
      descriptionBn: '৮টি কার্ড ও টাকা রাখার উপযোগী হ্যান্ড-স্টিচড স্লিম লেদার ওয়ালেট।',
      categoryId: 'cat_leather',
      supplierId: 'sup_hazaribagh',
      images: ['/src/assets/images/product_leather_tote_1798620448798.jpg'],
      purchasePrice: 620,
      sellingPrice: 1250,
      discountPercent: 0,
      taxPercent: 5,
      lowStockThreshold: 8,
      active: true,
      archived: false,
      featured: false,
      rating: 4.8,
      reviewCount: 0,
      variants: [
        { id: 'var_wal_esp', productId: 'prod_wallet', sku: 'FS-LTH-302-ESP', barcode: '8941001003026', size: 'Standard', color: 'Espresso', purchasePrice: 620, sellingPrice: 1250, discountPercent: 0, stockQty: 26, reservedQty: 0, lowStockThreshold: 8 },
      ],
      createdAt: daysAgo(25),
      updatedAt: daysAgo(5),
    },
  ];

  // Calculate opening inventory value dynamically from product variants
  let openingInvValue = 0;
  const warehouseInventory: WarehouseInventoryRecord[] = [];
  const stockMovements: StockMovementRecord[] = [];

  for (const prod of products) {
    for (const v of prod.variants) {
      openingInvValue = roundMoney(openingInvValue + v.purchasePrice * v.stockQty);
      warehouseInventory.push({
        id: newId('wh'),
        variantId: v.id,
        warehouse: 'Main Dhaka',
        quantity: v.stockQty,
        reservedQty: 0,
        updatedAt: daysAgo(30),
      });
      stockMovements.push({
        id: newId('sm'),
        variantId: v.id,
        productName: prod.nameEn,
        sku: v.sku,
        warehouse: 'Main Dhaka',
        type: StockMovementType.OPENING,
        quantityDelta: v.stockQty,
        reservedDelta: 0,
        balanceAfter: v.stockQty,
        referenceType: 'Opening',
        referenceId: 'OP-2026-001',
        note: 'Initial catalog opening balance',
        createdBy: 'system',
        createdAt: daysAgo(30),
      });
    }
  }

  const customers: CustomerRecord[] = [
    { id: 'cust_01', name: 'Farhana Yasmin', phone: '01712345678', email: 'farhana@example.com', division: 'Dhaka', district: 'Dhaka', thana: 'Dhanmondi', addressLine: 'House 24, Road 9/A, Dhanmondi', postalCode: '1209', totalOrders: 1, totalSpent: 8968.25, receivableBalance: 0, createdAt: daysAgo(15) },
    { id: 'cust_02', name: 'Mahmudul Hasan', phone: '01819876543', email: 'mahmud@example.com', division: 'Chattogram', district: 'Chattogram', thana: 'Panchlaish', addressLine: 'Flat 4B, Nasirabad Housing', postalCode: '4000', totalOrders: 1, totalSpent: 11155, receivableBalance: 0, createdAt: daysAgo(9) },
    { id: 'cust_03', name: 'Nadia Rahman', phone: '01911224466', email: 'nadia@example.com', division: 'Dhaka', district: 'Dhaka', thana: 'Banani', addressLine: 'Road 11, Block H, Banani', postalCode: '1213', totalOrders: 1, totalSpent: 6780, receivableBalance: 0, createdAt: daysAgo(2) },
  ];

  const journalEntries: JournalEntryRecord[] = [];
  const slice = { accounts, journalEntries };

  // Opening Capital & Balance Sheet (30 days ago)
  const openingCash = 180000;
  const openingBank = 420000;
  const openingMfs = 95000;
  const openingTotal = roundMoney(openingCash + openingBank + openingMfs + openingInvValue);

  postJournalEntry(slice, {
    entryDate: dateDaysAgo(30),
    referenceType: 'Opening',
    referenceId: 'OP-2026-001',
    dedupeKey: 'opening-balance-2026',
    description: 'Opening capital, bank, cash, MFS & merchandise inventory',
    lines: [
      { accountCode: '1010', debit: openingCash, credit: 0, description: 'Opening Cash in Hand' },
      { accountCode: '1020', debit: openingBank, credit: 0, description: 'Opening DBBL Bank Balance' },
      { accountCode: '1030', debit: openingMfs, credit: 0, description: 'Opening bKash/Nagad Merchant Wallet' },
      { accountCode: '1200', debit: openingInvValue, credit: 0, description: 'Opening Merchandise Inventory' },
      { accountCode: '3010', debit: 0, credit: openingTotal, description: "Owner's Opening Capital" },
    ],
    createdBy: 'system',
  });

  // Historical delivered & paid order #1 (Jamdani Saree via bKash)
  const o1Sub = 8900;
  const o1Disc = 445; // 5%
  const o1Tax = roundMoney((o1Sub - o1Disc) * 0.05);
  const o1Deliv = 60;
  const o1Grand = roundMoney(o1Sub - o1Disc + o1Tax + o1Deliv);
  const jeO1Rev = postJournalEntry(slice, {
    entryDate: dateDaysAgo(14),
    referenceType: 'Order',
    referenceId: 'FS-2026-1001',
    dedupeKey: 'order-rev:ord_1001',
    description: 'Sales revenue recognized for Order FS-2026-1001',
    lines: [
      { accountCode: '1100', debit: o1Grand, credit: 0, description: 'Receivable — Farhana Yasmin' },
      { accountCode: '4010', debit: 0, credit: roundMoney(o1Sub - o1Disc), description: 'Sales Revenue' },
      { accountCode: '2100', debit: 0, credit: o1Tax, description: 'VAT Payable (5%)' },
      { accountCode: '4030', debit: 0, credit: o1Deliv, description: 'Dhaka Delivery Fee' },
    ],
    createdBy: 'system',
  });
  postJournalEntry(slice, {
    entryDate: dateDaysAgo(14),
    referenceType: 'Order',
    referenceId: 'FS-2026-1001',
    dedupeKey: 'order-cogs:ord_1001',
    description: 'COGS recognized for Order FS-2026-1001',
    lines: [
      { accountCode: '5010', debit: 5200, credit: 0, description: 'Cost of Goods Sold — Jamdani Saree' },
      { accountCode: '1200', debit: 0, credit: 5200, description: 'Inventory reduction' },
    ],
    createdBy: 'system',
  });
  const jeO1Pay = postJournalEntry(slice, {
    entryDate: dateDaysAgo(13),
    referenceType: 'Payment',
    referenceId: 'PAY-2026-1001',
    dedupeKey: 'pay:pay_1001',
    description: 'bKash collection for Order FS-2026-1001',
    lines: [
      { accountCode: '1030', debit: o1Grand, credit: 0, description: 'bKash Merchant Ref BK9X821M' },
      { accountCode: '1100', debit: 0, credit: o1Grand, description: 'Settle Receivable — FS-2026-1001' },
    ],
    createdBy: 'system',
  });

  // Historical delivered & paid order #2 (Headphones via Bank Transfer)
  const o2Sub = 10500;
  const o2Tax = 525;
  const o2Deliv = 130;
  const o2Grand = roundMoney(o2Sub + o2Tax + o2Deliv);
  const jeO2Rev = postJournalEntry(slice, {
    entryDate: dateDaysAgo(8),
    referenceType: 'Order',
    referenceId: 'FS-2026-1002',
    dedupeKey: 'order-rev:ord_1002',
    description: 'Sales revenue recognized for Order FS-2026-1002',
    lines: [
      { accountCode: '1100', debit: o2Grand, credit: 0, description: 'Receivable — Mahmudul Hasan' },
      { accountCode: '4010', debit: 0, credit: o2Sub, description: 'Sales Revenue' },
      { accountCode: '2100', debit: 0, credit: o2Tax, description: 'VAT Payable (5%)' },
      { accountCode: '4030', debit: 0, credit: o2Deliv, description: 'Outside Dhaka Delivery Fee' },
    ],
    createdBy: 'system',
  });
  postJournalEntry(slice, {
    entryDate: dateDaysAgo(8),
    referenceType: 'Order',
    referenceId: 'FS-2026-1002',
    dedupeKey: 'order-cogs:ord_1002',
    description: 'COGS recognized for Order FS-2026-1002',
    lines: [
      { accountCode: '5010', debit: 6800, credit: 0, description: 'Cost of Goods Sold — Monolith Headphones' },
      { accountCode: '1200', debit: 0, credit: 6800, description: 'Inventory reduction' },
    ],
    createdBy: 'system',
  });
  const jeO2Pay = postJournalEntry(slice, {
    entryDate: dateDaysAgo(7),
    referenceType: 'Payment',
    referenceId: 'PAY-2026-1002',
    dedupeKey: 'pay:pay_1002',
    description: 'DBBL bank transfer for Order FS-2026-1002',
    lines: [
      { accountCode: '1020', debit: o2Grand, credit: 0, description: 'DBBL Ref FT-29104' },
      { accountCode: '1100', debit: 0, credit: o2Grand, description: 'Settle Receivable — FS-2026-1002' },
    ],
    createdBy: 'system',
  });

  // Historical confirmed COD order #3 (UNPAID COD — NOT counted as collected cash!)
  const o3Sub = 6400;
  const o3Tax = 320;
  const o3Deliv = 60;
  const o3Grand = roundMoney(o3Sub + o3Tax + o3Deliv);
  const jeO3Rev = postJournalEntry(slice, {
    entryDate: dateDaysAgo(1),
    referenceType: 'Order',
    referenceId: 'FS-2026-1003',
    dedupeKey: 'order-rev:ord_1003',
    description: 'Sales revenue recognized for COD Order FS-2026-1003 (awaiting collection)',
    lines: [
      { accountCode: '1100', debit: o3Grand, credit: 0, description: 'COD Receivable — Nadia Rahman' },
      { accountCode: '4010', debit: 0, credit: o3Sub, description: 'Sales Revenue' },
      { accountCode: '2100', debit: 0, credit: o3Tax, description: 'VAT Payable (5%)' },
      { accountCode: '4030', debit: 0, credit: o3Deliv, description: 'Dhaka Delivery Fee' },
    ],
    createdBy: 'system',
  });
  postJournalEntry(slice, {
    entryDate: dateDaysAgo(1),
    referenceType: 'Order',
    referenceId: 'FS-2026-1003',
    dedupeKey: 'order-cogs:ord_1003',
    description: 'COGS recognized for Order FS-2026-1003',
    lines: [
      { accountCode: '5010', debit: 3600, credit: 0, description: 'Cost of Goods Sold — Leather Tote Set' },
      { accountCode: '1200', debit: 0, credit: 3600, description: 'Inventory reduction' },
    ],
    createdBy: 'system',
  });

  // Expense entries
  const jeExp1 = postJournalEntry(slice, {
    entryDate: dateDaysAgo(10),
    referenceType: 'Expense',
    referenceId: 'EXP-2026-0001',
    description: 'Showroom & warehouse rent — Dhanmondi',
    lines: [
      { accountCode: '5100', debit: 28000, credit: 0, description: 'Monthly Rent & Electricity' },
      { accountCode: '1020', debit: 0, credit: 28000, description: 'Paid via DBBL Bank' },
    ],
    createdBy: 'system',
  });
  const jeExp2 = postJournalEntry(slice, {
    entryDate: dateDaysAgo(4),
    referenceType: 'Expense',
    referenceId: 'EXP-2026-0002',
    description: 'Custom kraft packaging boxes & dispatch bags',
    lines: [
      { accountCode: '5400', debit: 4500, credit: 0, description: 'Packaging supplies' },
      { accountCode: '1010', debit: 0, credit: 4500, description: 'Paid in Cash' },
    ],
    createdBy: 'system',
  });

  // Update customer #3 receivable balance since COD order #3 is unpaid
  customers[2].receivableBalance = o3Grand;

  const orders: OrderRecord[] = [
    {
      id: 'ord_1001',
      orderNumber: 'FS-2026-1001',
      customerId: 'cust_01',
      customerName: 'Farhana Yasmin',
      customerPhone: '01712345678',
      customerEmail: 'farhana@example.com',
      shippingAddress: { division: 'Dhaka', district: 'Dhaka', thana: 'Dhanmondi', addressLine: 'House 24, Road 9/A, Dhanmondi', postalCode: '1209' },
      items: [{ productId: 'prod_jamdani', variantId: 'var_jam_std', productNameEn: 'Emerald Dhakai Jamdani Saree', productNameBn: 'এমেরাল্ড ঢাকাই জামদানি শাড়ি', sku: 'FS-JAM-201-STD', size: '12 Haat', color: 'Ivory / Emerald', quantity: 1, returnedQty: 0, unitPrice: 8900, unitCost: 5200, discountAmount: 445, taxAmount: o1Tax, lineTotal: roundMoney(o1Sub - o1Disc + o1Tax) }],
      subtotal: o1Sub,
      discountTotal: o1Disc,
      taxTotal: o1Tax,
      deliveryFee: o1Deliv,
      grandTotal: o1Grand,
      paidAmount: o1Grand,
      refundedAmount: 0,
      paymentMethod: PaymentMethod.BKASH,
      paymentStatus: PaymentStatus.PAID,
      status: OrderStatus.DELIVERED,
      stockState: 'Deducted',
      revenueJournalId: jeO1Rev.id,
      statusHistory: [
        { status: OrderStatus.PENDING, note: 'Order placed online', changedBy: 'customer', at: daysAgo(15) },
        { status: OrderStatus.CONFIRMED, note: 'bKash payment verified', changedBy: 'system', at: daysAgo(14) },
        { status: OrderStatus.DELIVERED, note: 'Delivered in Dhanmondi', changedBy: 'system', at: daysAgo(12) },
      ],
      createdAt: daysAgo(15),
      updatedAt: daysAgo(12),
    },
    {
      id: 'ord_1002',
      orderNumber: 'FS-2026-1002',
      customerId: 'cust_02',
      customerName: 'Mahmudul Hasan',
      customerPhone: '01819876543',
      customerEmail: 'mahmud@example.com',
      shippingAddress: { division: 'Chattogram', district: 'Chattogram', thana: 'Panchlaish', addressLine: 'Flat 4B, Nasirabad Housing', postalCode: '4000' },
      items: [{ productId: 'prod_audio', variantId: 'var_aud_blk', productNameEn: 'Monolith ANC Wireless Headphones', productNameBn: 'মনোলিথ ওয়্যারলেস হেডফোন', sku: 'FS-AUD-501-BLK', size: 'Over-Ear', color: 'Obsidian Black', quantity: 1, returnedQty: 0, unitPrice: 10500, unitCost: 6800, discountAmount: 0, taxAmount: o2Tax, lineTotal: roundMoney(o2Sub + o2Tax) }],
      subtotal: o2Sub,
      discountTotal: 0,
      taxTotal: o2Tax,
      deliveryFee: o2Deliv,
      grandTotal: o2Grand,
      paidAmount: o2Grand,
      refundedAmount: 0,
      paymentMethod: PaymentMethod.BANK_TRANSFER,
      paymentStatus: PaymentStatus.PAID,
      status: OrderStatus.DELIVERED,
      stockState: 'Deducted',
      revenueJournalId: jeO2Rev.id,
      statusHistory: [
        { status: OrderStatus.PENDING, note: 'Order placed online', changedBy: 'customer', at: daysAgo(9) },
        { status: OrderStatus.CONFIRMED, note: 'Bank transfer cleared', changedBy: 'system', at: daysAgo(8) },
        { status: OrderStatus.DELIVERED, note: 'Courier completed delivery', changedBy: 'system', at: daysAgo(6) },
      ],
      createdAt: daysAgo(9),
      updatedAt: daysAgo(6),
    },
    {
      id: 'ord_1003',
      orderNumber: 'FS-2026-1003',
      customerId: 'cust_03',
      customerName: 'Nadia Rahman',
      customerPhone: '01911224466',
      customerEmail: 'nadia@example.com',
      shippingAddress: { division: 'Dhaka', district: 'Dhaka', thana: 'Banani', addressLine: 'Road 11, Block H, Banani', postalCode: '1213' },
      items: [{ productId: 'prod_tote', variantId: 'var_tote_esp', productNameEn: 'Espresso Leather Tote & Wallet Set', productNameBn: 'এসপ্রেসো লেদার টোট ও ওয়ালেট সেট', sku: 'FS-LTH-301-ESP', size: 'Standard', color: 'Espresso', quantity: 1, returnedQty: 0, unitPrice: 6400, unitCost: 3600, discountAmount: 0, taxAmount: o3Tax, lineTotal: roundMoney(o3Sub + o3Tax) }],
      subtotal: o3Sub,
      discountTotal: 0,
      taxTotal: o3Tax,
      deliveryFee: o3Deliv,
      grandTotal: o3Grand,
      paidAmount: 0,
      refundedAmount: 0,
      paymentMethod: PaymentMethod.COD,
      paymentStatus: PaymentStatus.UNPAID,
      status: OrderStatus.SHIPPED,
      stockState: 'Deducted',
      revenueJournalId: jeO3Rev.id,
      statusHistory: [
        { status: OrderStatus.PENDING, note: 'COD order placed', changedBy: 'customer', at: daysAgo(2) },
        { status: OrderStatus.CONFIRMED, note: 'Phone verified', changedBy: 'system', at: daysAgo(1) },
        { status: OrderStatus.SHIPPED, note: 'Dispatched with Pathao Courier', changedBy: 'system', at: daysAgo(0) },
      ],
      createdAt: daysAgo(2),
      updatedAt: daysAgo(0),
    },
  ];

  const payments: PaymentRecord[] = [
    { id: 'pay_1001', referenceNumber: 'PAY-2026-1001', direction: 'Inflow', partyType: 'Customer', partyId: 'cust_01', partyName: 'Farhana Yasmin', orderId: 'ord_1001', amount: o1Grand, method: PaymentMethod.BKASH, transactionRef: 'BK9X821M', journalEntryId: jeO1Pay.id, note: 'Order FS-2026-1001 settled via bKash', createdBy: 'system', createdAt: daysAgo(13) },
    { id: 'pay_1002', referenceNumber: 'PAY-2026-1002', direction: 'Inflow', partyType: 'Customer', partyId: 'cust_02', partyName: 'Mahmudul Hasan', orderId: 'ord_1002', amount: o2Grand, method: PaymentMethod.BANK_TRANSFER, transactionRef: 'FT-29104', journalEntryId: jeO2Pay.id, note: 'Order FS-2026-1002 settled via DBBL', createdBy: 'system', createdAt: daysAgo(7) },
  ];

  const expenses: ExpenseRecord[] = [
    { id: 'exp_1', expenseNumber: 'EXP-2026-0001', category: 'Rent & Utilities', accountId: 'acc_5100', paidFromAccountId: 'acc_1020', amount: 28000, paymentMethod: PaymentMethod.BANK_TRANSFER, description: 'Showroom & warehouse rent — Dhanmondi', expenseDate: dateDaysAgo(10), journalEntryId: jeExp1.id, createdBy: 'system', createdAt: daysAgo(10) },
    { id: 'exp_2', expenseNumber: 'EXP-2026-0002', category: 'Packaging & Logistics', accountId: 'acc_5400', paidFromAccountId: 'acc_1010', amount: 4500, paymentMethod: PaymentMethod.CASH, description: 'Custom kraft packaging boxes & dispatch bags', expenseDate: dateDaysAgo(4), journalEntryId: jeExp2.id, createdBy: 'system', createdAt: daysAgo(4) },
  ];

  const reviews: ReviewRecord[] = [
    { id: 'rev_1', productId: 'prod_panjabi', customerName: 'Imran Chowdhury', rating: 5, comment: 'Crisp cotton fabric and subtle stitching. Delivery inside Dhaka took 24 hours.', createdAt: daysAgo(11) },
    { id: 'rev_2', productId: 'prod_panjabi', customerName: 'Ashikur Rahman', rating: 5, comment: 'True to size (L 42) and stays cool all evening.', createdAt: daysAgo(6) },
    { id: 'rev_3', productId: 'prod_jamdani', customerName: 'Farhana Yasmin', rating: 5, comment: 'Exceptional weave quality and the emerald border looks refined in natural light.', createdAt: daysAgo(10) },
    { id: 'rev_4', productId: 'prod_jamdani', customerName: 'Taslima Begum', rating: 5, comment: 'Packaged cleanly in muslin cloth wrap. Worth every taka.', createdAt: daysAgo(5) },
    { id: 'rev_5', productId: 'prod_tote', customerName: 'Sadia Afrin', rating: 5, comment: 'Fits my 14-inch laptop, charger, and notebook without losing shape.', createdAt: daysAgo(8) },
    { id: 'rev_6', productId: 'prod_teaset', customerName: 'Kazi Noman', rating: 5, comment: 'Substantial brass tray weight and lovely matte glaze on the stoneware.', createdAt: daysAgo(4) },
    { id: 'rev_7', productId: 'prod_audio', customerName: 'Mahmudul Hasan', rating: 5, comment: 'Clean balanced soundstage and solid noise cancellation during commutes.', createdAt: daysAgo(3) },
  ];

  const notifications: NotificationRecord[] = [
    {
      id: 'ntf_1',
      titleEn: 'Low stock alert',
      titleBn: 'কম স্টকের সতর্কতা',
      messageEn: 'Monolith ANC Wireless Headphones (FS-AUD-501-BLK) has 3 units left (threshold 5).',
      messageBn: 'মনোলিথ ওয়্যারলেস হেডফোনের মাত্র ৩টি ইউনিট অবশিষ্ট আছে।',
      read: false,
      type: 'stock',
      createdAt: daysAgo(2),
    },
    {
      id: 'ntf_2',
      titleEn: 'Low stock alert',
      titleBn: 'কম স্টকের সতর্কতা',
      messageEn: 'Ivory Organic Cotton Panjabi XL (FS-PAN-101-XL) has 4 units left (threshold 6).',
      messageBn: 'আইভরি কটন পাঞ্জাবি XL এর মাত্র ৪টি ইউনিট অবশিষ্ট আছে।',
      read: false,
      type: 'stock',
      createdAt: daysAgo(1),
    },
  ];

  const settings: StoreSettings = {
    companyNameEn: 'Four Stars Online Store',
    companyNameBn: 'ফোর স্টারস অনলাইন স্টোর',
    taglineEn: 'Curated Heritage Craft, Leather & Modern Living',
    taglineBn: 'ঐতিহ্যবাহী কারুশিল্প, চামড়াজাত পণ্য ও আধুনিক লাইফস্টাইল',
    email: 'support@fourstarsbd.example',
    phone: '01700000000',
    address: 'House 18, Road 27, Dhanmondi, Dhaka 1209, Bangladesh',
    binNumber: '004921843-0102',
    invoicePrefix: 'FS',
    invoiceFooter: 'Thank you for shopping with Four Stars Online Store. Goods can be returned within 7 days in original condition.',
    taxPercent: 5,
    deliveryFeeDhaka: 60,
    deliveryFeeOutsideDhaka: 130,
    freeDeliveryThreshold: 12000,
    currency: 'BDT',
    currencySymbol: '৳',
    defaultLanguage: 'en',
    timezone: 'Asia/Dhaka',
    dateFormat: 'DD-MM-YYYY',
    enabledPaymentMethods: [
      PaymentMethod.COD,
      PaymentMethod.BKASH,
      PaymentMethod.NAGAD,
      PaymentMethod.ROCKET,
      PaymentMethod.BANK_TRANSFER,
      PaymentMethod.CASH,
    ],
    bkashNumber: '01711-000000 (Merchant)',
    nagadNumber: '01811-000000 (Merchant)',
    bankDetails: 'Dutch-Bangla Bank Ltd · Dhanmondi Branch · A/C: 110.120.449210',
    notifyOnLowStock: true,
    notifyOnNewOrder: true,
  };

  return {
    version: 1,
    users: [], // Super Admin is claimed via first-run inline setup form (or ADMIN_SETUP_PASSWORD env var)
    customers,
    categories,
    suppliers,
    products,
    warehouseInventory,
    stockMovements,
    purchases: [],
    orders,
    payments,
    returns: [],
    accounts,
    journalEntries,
    expenses,
    incomes: [],
    reviews,
    wishlists: {},
    notifications,
    settings,
    auditLogs: [
      {
        id: 'aud_init',
        userId: 'system',
        userEmail: 'system',
        userRole: 'System',
        action: 'SYSTEM_INITIALIZED',
        entity: 'Database',
        entityId: 'v1',
        details: 'Initialized Four Stars ERP chart of accounts, opening balances, and catalog.',
        createdAt: daysAgo(30),
      },
    ],
    loginHistory: [],
  };
}

let cachedState: DatabaseState | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function persistSync(state: DatabaseState): void {
  ensureDir();
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function loadDatabase(): DatabaseState {
  if (cachedState) return cachedState;
  ensureDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      cachedState = JSON.parse(raw) as DatabaseState;
      return cachedState;
    } catch (err) {
      console.error('Failed to read database file, rebuilding clean seed:', err);
    }
  }
  const seeded = buildInitialSeed();
  persistSync(seeded);
  cachedState = seeded;
  return cachedState;
}

/**
 * Serialized atomic transaction wrapper with snapshot rollback.
 * Prevents race conditions, overselling, and partial accounting commits.
 */
export async function runTransaction<T>(fn: (db: DatabaseState) => T | Promise<T>): Promise<T> {
  let result!: T;
  let caughtErr: unknown = null;

  const task = writeQueue.then(async () => {
    const db = loadDatabase();
    const snapshot = JSON.stringify(db);
    try {
      result = await fn(db);
      persistSync(db);
    } catch (err) {
      cachedState = JSON.parse(snapshot) as DatabaseState;
      caughtErr = err;
    }
  });

  writeQueue = task.catch(() => {});
  await task;

  if (caughtErr) {
    throw caughtErr;
  }
  return result;
}

export function logAudit(
  db: DatabaseState,
  actor: { id?: string; email?: string; role?: string } | undefined,
  action: string,
  entity: string,
  entityId: string,
  details: string,
  ipAddress?: string,
) {
  db.auditLogs.unshift({
    id: newId('aud'),
    userId: actor?.id || 'system',
    userEmail: actor?.email || 'anonymous',
    userRole: actor?.role || 'Guest',
    action,
    entity,
    entityId,
    details,
    ipAddress,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
}

export function findVariant(db: DatabaseState, variantId: string) {
  for (const product of db.products) {
    const variant = product.variants.find((v) => v.id === variantId);
    if (variant) {
      return { product, variant };
    }
  }
  return null;
}

export function hasSuperAdmin(db: DatabaseState): boolean {
  return db.users.some((u) => u.role === RoleName.SUPER_ADMIN);
}
