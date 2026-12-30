import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import {
  computeAccountBalances,
  computeFinancialStatements,
  getAccountCodeForPaymentMethod,
  postJournalEntry,
  reverseJournalEntry,
} from './server/accounting.ts';
import {
  AuthedRequest,
  createRateLimiter,
  hashPassword,
  makeAuthMiddleware,
  signToken,
  stripUser,
  verifyPassword,
} from './server/auth.ts';
import {
  findVariant,
  hasSuperAdmin,
  loadDatabase,
  logAudit,
  newId,
  runTransaction,
} from './server/db.ts';
import {
  AccountType,
  computeEffectiveUnitPrice,
  getDhakaDateISO,
  isValidBangladeshPhone,
  normalizeBangladeshPhone,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  RoleName,
  roundMoney,
  safeImageUrl,
  StockMovementType,
} from './shared/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Baseline security headers (iframe-compatible for preview environments)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Ensure initial DB exists cleanly
  loadDatabase();

  const { attachOptionalUser, requireAuth, requirePermission, requireStaff } = makeAuthMiddleware(
    (id) => loadDatabase().users.find((u) => u.id === id),
  );

  const authLimiter = createRateLimiter(25, 60_000);
  const orderLimiter = createRateLimiter(20, 60_000);

  // =========================================================================
  // HEALTH & AUTH
  // =========================================================================

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timezone: 'Asia/Dhaka', currency: 'BDT' });
  });

  app.get('/api/auth/setup-status', (_req, res) => {
    const db = loadDatabase();
    const envConfigured = Boolean(process.env.ADMIN_SETUP_PASSWORD && process.env.ADMIN_SETUP_PASSWORD.trim().length > 0);
    res.json({
      hasSuperAdmin: hasSuperAdmin(db),
      envPasscodeConfigured: envConfigured,
    });
  });

  app.post('/api/auth/setup-admin', authLimiter, async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(160),
      phone: z.string().trim().refine(isValidBangladeshPhone, 'Enter a valid Bangladesh phone number (01[3-9]XXXXXXXX).'),
      password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
      setupPasscode: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup input.' });
      return;
    }

    try {
      const result = await runTransaction((db) => {
        if (hasSuperAdmin(db)) {
          throw Object.assign(new Error('Super Admin has already been configured. Please sign in.'), { status: 409 });
        }
        const envPass = process.env.ADMIN_SETUP_PASSWORD?.trim();
        if (envPass && envPass.length > 0) {
          if (parsed.data.setupPasscode !== envPass) {
            throw Object.assign(new Error('Invalid setup passcode.'), { status: 403 });
          }
        }
        const emailLower = parsed.data.email.toLowerCase();
        if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
          throw Object.assign(new Error('An account with this email already exists.'), { status: 409 });
        }
        const user = {
          id: newId('usr'),
          name: parsed.data.name,
          email: emailLower,
          phone: normalizeBangladeshPhone(parsed.data.phone),
          role: RoleName.SUPER_ADMIN,
          active: true,
          lastLoginAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          passwordHash: hashPassword(parsed.data.password),
        };
        db.users.push(user);
        db.loginHistory.unshift({
          id: newId('log'),
          userId: user.id,
          email: user.email,
          role: user.role,
          success: true,
          reason: 'Initial Super Admin claimed',
          at: new Date().toISOString(),
        });
        logAudit(db, user, 'ADMIN_CLAIMED', 'User', user.id, 'First-run Super Admin account claimed and locked.', req.ip);
        return { token: signToken(user, 24), user: stripUser(user) };
      });
      res.status(201).json(result);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Setup failed.' });
    }
  });

  app.post('/api/auth/register', authLimiter, async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(160),
      phone: z.string().trim().refine(isValidBangladeshPhone, 'Enter a valid Bangladesh phone number (01[3-9]XXXXXXXX).'),
      password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
      return;
    }

    try {
      const result = await runTransaction((db) => {
        const emailLower = parsed.data.email.toLowerCase();
        if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
          throw Object.assign(new Error('An account with this email already exists.'), { status: 409 });
        }
        const phone = normalizeBangladeshPhone(parsed.data.phone);
        const user = {
          id: newId('usr'),
          name: parsed.data.name,
          email: emailLower,
          phone,
          role: RoleName.CUSTOMER,
          active: true,
          lastLoginAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          passwordHash: hashPassword(parsed.data.password),
        };
        db.users.push(user);

        // Link or create customer profile
        const existingCustomer = db.customers.find((c) => c.phone === phone || c.email?.toLowerCase() === emailLower);
        if (existingCustomer) {
          existingCustomer.userId = user.id;
        } else {
          db.customers.push({
            id: newId('cust'),
            userId: user.id,
            name: user.name,
            phone,
            email: emailLower,
            division: 'Dhaka',
            district: 'Dhaka',
            thana: '',
            addressLine: '',
            totalOrders: 0,
            totalSpent: 0,
            receivableBalance: 0,
            createdAt: new Date().toISOString(),
          });
        }
        logAudit(db, user, 'CUSTOMER_REGISTERED', 'User', user.id, `Customer registered: ${user.email}`, req.ip);
        return { token: signToken(user, 72), user: stripUser(user) };
      });
      res.status(201).json(result);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Registration failed.' });
    }
  });

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const schema = z.object({
      email: z.string().trim().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }

    try {
      const result = await runTransaction((db) => {
        const emailLower = parsed.data.email.toLowerCase();
        const user = db.users.find((u) => u.email.toLowerCase() === emailLower);
        if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
          db.loginHistory.unshift({
            id: newId('log'),
            userId: user?.id || 'unknown',
            email: emailLower,
            role: user?.role || 'Unknown',
            success: false,
            reason: 'Invalid credentials',
            at: new Date().toISOString(),
          });
          throw Object.assign(new Error('Invalid email or password.'), { status: 401 });
        }
        if (!user.active) {
          throw Object.assign(new Error('This account has been deactivated. Contact an administrator.'), { status: 403 });
        }
        user.lastLoginAt = new Date().toISOString();
        db.loginHistory.unshift({
          id: newId('log'),
          userId: user.id,
          email: user.email,
          role: user.role,
          success: true,
          at: new Date().toISOString(),
        });
        if (db.loginHistory.length > 300) db.loginHistory.length = 300;
        return { token: signToken(user, user.role === RoleName.CUSTOMER ? 72 : 24), user: stripUser(user) };
      });
      res.json(result);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Sign in failed.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const customer = db.customers.find((c) => c.userId === req.authUser!.id);
    const wishlist = db.wishlists[req.authUser!.id] || [];
    res.json({ user: req.authUser, customer, wishlist });
  });

  app.patch('/api/auth/profile', requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      phone: z.string().trim().refine(isValidBangladeshPhone, 'Invalid Bangladesh phone number.'),
      division: z.string().trim().max(60).optional(),
      district: z.string().trim().max(60).optional(),
      thana: z.string().trim().max(60).optional(),
      addressLine: z.string().trim().max(240).optional(),
      postalCode: z.string().trim().max(12).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data.' });
      return;
    }

    const result = await runTransaction((db) => {
      const user = db.users.find((u) => u.id === req.authUser!.id);
      if (!user) throw new Error('User not found.');
      const phone = normalizeBangladeshPhone(parsed.data.phone);
      user.name = parsed.data.name;
      user.phone = phone;
      let customer = db.customers.find((c) => c.userId === user.id);
      if (!customer) {
        customer = {
          id: newId('cust'),
          userId: user.id,
          name: user.name,
          phone,
          email: user.email,
          division: parsed.data.division || 'Dhaka',
          district: parsed.data.district || 'Dhaka',
          thana: parsed.data.thana || '',
          addressLine: parsed.data.addressLine || '',
          postalCode: parsed.data.postalCode || '',
          totalOrders: 0,
          totalSpent: 0,
          receivableBalance: 0,
          createdAt: new Date().toISOString(),
        };
        db.customers.push(customer);
      } else {
        customer.name = user.name;
        customer.phone = phone;
        if (parsed.data.division !== undefined) customer.division = parsed.data.division;
        if (parsed.data.district !== undefined) customer.district = parsed.data.district;
        if (parsed.data.thana !== undefined) customer.thana = parsed.data.thana;
        if (parsed.data.addressLine !== undefined) customer.addressLine = parsed.data.addressLine;
        if (parsed.data.postalCode !== undefined) customer.postalCode = parsed.data.postalCode;
      }
      return { user: stripUser(user), customer };
    });
    res.json(result);
  });

  // =========================================================================
  // PUBLIC STOREFRONT ROUTES
  // =========================================================================

  app.get('/api/storefront/catalog', (req, res) => {
    const db = loadDatabase();
    const q = String(req.query.q || '').trim().toLowerCase();
    const categoryId = String(req.query.category || '').trim();
    const sort = String(req.query.sort || 'featured');
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;

    let items = db.products.filter((p) => p.active && !p.archived);
    if (categoryId && categoryId !== 'all') {
      items = items.filter((p) => p.categoryId === categoryId);
    }
    if (q) {
      items = items.filter(
        (p) =>
          p.nameEn.toLowerCase().includes(q) ||
          p.nameBn.toLowerCase().includes(q) ||
          p.descriptionEn.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q),
      );
    }
    if (maxPrice && Number.isFinite(maxPrice)) {
      items = items.filter((p) => computeEffectiveUnitPrice(p.sellingPrice, p.discountPercent) <= maxPrice);
    }

    items = items.slice();
    if (sort === 'price_asc') {
      items.sort((a, b) => computeEffectiveUnitPrice(a.sellingPrice, a.discountPercent) - computeEffectiveUnitPrice(b.sellingPrice, b.discountPercent));
    } else if (sort === 'price_desc') {
      items.sort((a, b) => computeEffectiveUnitPrice(b.sellingPrice, b.discountPercent) - computeEffectiveUnitPrice(a.sellingPrice, a.discountPercent));
    } else if (sort === 'newest') {
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else {
      items.sort((a, b) => Number(b.featured) - Number(a.featured) || b.rating - a.rating);
    }

    // Strip purchasePrice / cost data from public storefront response
    const publicProducts = items.map((p) => ({
      ...p,
      purchasePrice: 0,
      variants: p.variants.map((v) => ({
        id: v.id,
        productId: v.productId,
        sku: v.sku,
        barcode: v.barcode,
        size: v.size,
        color: v.color,
        purchasePrice: 0,
        sellingPrice: v.sellingPrice,
        discountPercent: v.discountPercent,
        stockQty: Math.max(0, v.stockQty - v.reservedQty), // available stock only
        reservedQty: 0,
        lowStockThreshold: v.lowStockThreshold,
      })),
    }));

    const s = db.settings;
    res.json({
      products: publicProducts,
      categories: db.categories.filter((c) => c.active).sort((a, b) => a.sortOrder - b.sortOrder),
      settings: {
        companyNameEn: s.companyNameEn,
        companyNameBn: s.companyNameBn,
        taglineEn: s.taglineEn,
        taglineBn: s.taglineBn,
        email: s.email,
        phone: s.phone,
        address: s.address,
        binNumber: s.binNumber,
        invoicePrefix: s.invoicePrefix,
        invoiceFooter: s.invoiceFooter,
        taxPercent: s.taxPercent,
        deliveryFeeDhaka: s.deliveryFeeDhaka,
        deliveryFeeOutsideDhaka: s.deliveryFeeOutsideDhaka,
        freeDeliveryThreshold: s.freeDeliveryThreshold,
        currency: s.currency,
        currencySymbol: s.currencySymbol,
        defaultLanguage: s.defaultLanguage,
        timezone: s.timezone,
        dateFormat: s.dateFormat,
        enabledPaymentMethods: s.enabledPaymentMethods,
        bkashNumber: s.bkashNumber,
        nagadNumber: s.nagadNumber,
        bankDetails: s.bankDetails,
      },
    });
  });

  app.get('/api/products/:id/reviews', (req, res) => {
    const db = loadDatabase();
    const reviews = db.reviews
      .filter((r) => r.productId === req.params.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ reviews });
  });

  app.post('/api/products/:id/reviews', attachOptionalUser, async (req: AuthedRequest, res) => {
    const schema = z.object({
      customerName: z.string().trim().min(2).max(80),
      rating: z.number().int().min(1).max(5),
      comment: z.string().trim().min(3).max(500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review.' });
      return;
    }
    try {
      const review = await runTransaction((db) => {
        const product = db.products.find((p) => p.id === req.params.id);
        if (!product) throw Object.assign(new Error('Product not found.'), { status: 404 });
        const item = {
          id: newId('rev'),
          productId: product.id,
          customerName: req.authUser?.name || parsed.data.customerName,
          rating: parsed.data.rating,
          comment: parsed.data.comment,
          createdAt: new Date().toISOString(),
        };
        db.reviews.unshift(item);
        const prodReviews = db.reviews.filter((r) => r.productId === product.id);
        product.reviewCount = prodReviews.length;
        product.rating = roundMoney(prodReviews.reduce((s, r) => s + r.rating, 0) / prodReviews.length);
        return item;
      });
      res.status(201).json({ review });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Could not save review.' });
    }
  });

  app.post('/api/wishlist/toggle', requireAuth, async (req: AuthedRequest, res) => {
    const productId = String(req.body?.productId || '').trim();
    if (!productId) {
      res.status(400).json({ error: 'Product ID required.' });
      return;
    }
    const wishlist = await runTransaction((db) => {
      const list = new Set(db.wishlists[req.authUser!.id] || []);
      if (list.has(productId)) list.delete(productId);
      else list.add(productId);
      db.wishlists[req.authUser!.id] = Array.from(list);
      return db.wishlists[req.authUser!.id];
    });
    res.json({ wishlist });
  });

  app.get('/api/my/orders', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const customer = db.customers.find((c) => c.userId === req.authUser!.id);
    const orders = db.orders
      .filter((o) => o.customerId === customer?.id || o.customerEmail?.toLowerCase() === req.authUser!.email.toLowerCase())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ orders });
  });

  app.get('/api/orders/track', (req, res) => {
    const orderNumber = String(req.query.orderNumber || '').trim().toUpperCase();
    const phoneRaw = String(req.query.phone || '').trim();
    if (!orderNumber || !phoneRaw) {
      res.status(400).json({ error: 'Please provide both order number and phone number.' });
      return;
    }
    const phone = normalizeBangladeshPhone(phoneRaw);
    const db = loadDatabase();
    const order = db.orders.find(
      (o) => o.orderNumber.toUpperCase() === orderNumber && normalizeBangladeshPhone(o.customerPhone) === phone,
    );
    if (!order) {
      res.status(404).json({ error: 'No matching order found. Check your order number and phone number.' });
      return;
    }
    res.json({ order });
  });

  // Atomic Order Placement (Prevents Overselling & Duplicate Orders)
  app.post('/api/orders', orderLimiter, attachOptionalUser, async (req: AuthedRequest, res) => {
    const schema = z.object({
      idempotencyKey: z.string().trim().min(6).max(120).optional(),
      customerName: z.string().trim().min(2).max(100),
      customerPhone: z.string().trim().refine(isValidBangladeshPhone, 'Please enter a valid Bangladesh mobile number (e.g. 017XXXXXXXX).'),
      customerEmail: z.string().trim().email().optional().or(z.literal('')),
      shippingAddress: z.object({
        division: z.string().trim().min(2).max(60),
        district: z.string().trim().min(2).max(60),
        thana: z.string().trim().min(2).max(60),
        addressLine: z.string().trim().min(5).max(240),
        postalCode: z.string().trim().max(12).optional(),
      }),
      paymentMethod: z.nativeEnum(PaymentMethod),
      paymentReference: z.string().trim().max(80).optional(),
      notes: z.string().trim().max(300).optional(),
      items: z
        .array(
          z.object({
            variantId: z.string().trim().min(1),
            quantity: z.number().int().min(1).max(100),
          }),
        )
        .min(1),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid checkout information.' });
      return;
    }

    try {
      const order = await runTransaction((db) => {
        if (parsed.data.idempotencyKey) {
          const duplicate = db.orders.find((o) => o.idempotencyKey === parsed.data.idempotencyKey);
          if (duplicate) return duplicate;
        }

        const phone = normalizeBangladeshPhone(parsed.data.customerPhone);
        const orderItems: OrderRecord['items'] = [];
        let subtotal = 0;
        let discountTotal = 0;
        let taxTotal = 0;

        // Validate & reserve stock atomically inside transaction
        for (const reqItem of parsed.data.items) {
          const found = findVariant(db, reqItem.variantId);
          if (!found || !found.product.active || found.product.archived) {
            throw Object.assign(new Error('One or more selected products are no longer available.'), { status: 400 });
          }
          const available = found.variant.stockQty - found.variant.reservedQty;
          if (reqItem.quantity > available) {
            throw Object.assign(
              new Error(`Insufficient stock for ${found.product.nameEn} (${found.variant.size}). Only ${available} available.`),
              { status: 409 },
            );
          }

          const unitPrice = found.variant.sellingPrice;
          const gross = roundMoney(unitPrice * reqItem.quantity);
          const discountAmount = roundMoney(gross * (found.variant.discountPercent / 100));
          const taxable = roundMoney(gross - discountAmount);
          const taxAmount = roundMoney(taxable * (found.product.taxPercent / 100));
          const lineTotal = roundMoney(taxable + taxAmount);

          subtotal = roundMoney(subtotal + gross);
          discountTotal = roundMoney(discountTotal + discountAmount);
          taxTotal = roundMoney(taxTotal + taxAmount);

          orderItems.push({
            productId: found.product.id,
            variantId: found.variant.id,
            productNameEn: found.product.nameEn,
            productNameBn: found.product.nameBn,
            sku: found.variant.sku,
            size: found.variant.size,
            color: found.variant.color,
            quantity: reqItem.quantity,
            returnedQty: 0,
            unitPrice,
            unitCost: found.variant.purchasePrice,
            discountAmount,
            taxAmount,
            lineTotal,
          });
        }

        const netGoods = roundMoney(subtotal - discountTotal);
        const isDhaka = parsed.data.shippingAddress.division.toLowerCase() === 'dhaka';
        const deliveryFee =
          netGoods >= db.settings.freeDeliveryThreshold
            ? 0
            : isDhaka
              ? db.settings.deliveryFeeDhaka
              : db.settings.deliveryFeeOutsideDhaka;
        const grandTotal = roundMoney(netGoods + taxTotal + deliveryFee);

        // Find or create customer
        let customer = db.customers.find(
          (c) => (req.authUser && c.userId === req.authUser.id) || c.phone === phone,
        );
        if (!customer) {
          customer = {
            id: newId('cust'),
            userId: req.authUser?.id,
            name: parsed.data.customerName,
            phone,
            email: parsed.data.customerEmail || req.authUser?.email || '',
            division: parsed.data.shippingAddress.division,
            district: parsed.data.shippingAddress.district,
            thana: parsed.data.shippingAddress.thana,
            addressLine: parsed.data.shippingAddress.addressLine,
            postalCode: parsed.data.shippingAddress.postalCode || '',
            totalOrders: 0,
            totalSpent: 0,
            receivableBalance: 0,
            createdAt: new Date().toISOString(),
          };
          db.customers.push(customer);
        }
        customer.totalOrders += 1;

        const year = getDhakaDateISO().slice(0, 4);
        const orderSeq = db.orders.length + 1001;
        const orderNumber = `${db.settings.invoicePrefix || 'FS'}-${year}-${orderSeq}`;

        // Reserve stock (do NOT deduct permanently until order is confirmed)
        for (const item of orderItems) {
          const found = findVariant(db, item.variantId)!;
          found.variant.reservedQty += item.quantity;
          db.stockMovements.unshift({
            id: newId('sm'),
            variantId: found.variant.id,
            productName: found.product.nameEn,
            sku: found.variant.sku,
            warehouse: 'Main Dhaka',
            type: StockMovementType.RESERVE,
            quantityDelta: 0,
            reservedDelta: item.quantity,
            balanceAfter: found.variant.stockQty - found.variant.reservedQty,
            referenceType: 'Order',
            referenceId: orderNumber,
            note: `Reserved for new order ${orderNumber}`,
            createdBy: req.authUser?.email || 'customer',
            createdAt: new Date().toISOString(),
          });
        }

        // Unpaid COD is NEVER counted as collected cash.
        // Non-COD orders with a customer-submitted transaction reference remain Unpaid until verified by staff!
        const newOrder: OrderRecord = {
          id: newId('ord'),
          orderNumber,
          idempotencyKey: parsed.data.idempotencyKey,
          customerId: customer.id,
          customerName: parsed.data.customerName,
          customerPhone: phone,
          customerEmail: parsed.data.customerEmail || req.authUser?.email || '',
          shippingAddress: parsed.data.shippingAddress,
          items: orderItems,
          subtotal,
          discountTotal,
          taxTotal,
          deliveryFee,
          grandTotal,
          paidAmount: 0,
          refundedAmount: 0,
          paymentMethod: parsed.data.paymentMethod,
          paymentStatus: PaymentStatus.UNPAID,
          status: OrderStatus.PENDING,
          stockState: 'Reserved',
          notes: [
            parsed.data.notes || '',
            parsed.data.paymentReference ? `Customer submitted ref: ${parsed.data.paymentReference}` : '',
          ]
            .filter(Boolean)
            .join(' | '),
          statusHistory: [
            {
              status: OrderStatus.PENDING,
              note:
                parsed.data.paymentMethod === PaymentMethod.COD
                  ? 'Order placed with Cash on Delivery (awaiting confirmation)'
                  : `Order placed via ${parsed.data.paymentMethod} (awaiting payment verification)`,
              changedBy: req.authUser?.email || 'customer',
              at: new Date().toISOString(),
            },
          ],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        db.orders.unshift(newOrder);
        if (db.settings.notifyOnNewOrder) {
          db.notifications.unshift({
            id: newId('ntf'),
            titleEn: `New order ${orderNumber}`,
            titleBn: `নতুন অর্ডার ${orderNumber}`,
            messageEn: `${newOrder.customerName} placed an order of ৳${grandTotal.toFixed(0)} (${newOrder.paymentMethod}).`,
            messageBn: `${newOrder.customerName} ৳${grandTotal.toFixed(0)} টাকার অর্ডার করেছেন।`,
            read: false,
            type: 'order',
            createdAt: new Date().toISOString(),
          });
        }
        logAudit(db, req.authUser, 'ORDER_CREATED', 'Order', newOrder.id, `Order ${orderNumber} placed (${newOrder.paymentMethod})`, req.ip);
        return newOrder;
      });

      res.status(201).json({ order });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Could not place order.' });
    }
  });

  // =========================================================================
  // ADMIN DASHBOARD & ANALYTICS
  // =========================================================================

  app.get('/api/admin/dashboard', requireAuth, requirePermission('dashboard:view'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const range = String(req.query.range || '30d');
    const todayIso = getDhakaDateISO();

    let fromDate: string | undefined;
    const now = new Date();
    if (range === 'today') fromDate = todayIso;
    else if (range === '7d') fromDate = getDhakaDateISO(new Date(now.getTime() - 7 * 86400000));
    else if (range === '30d') fromDate = getDhakaDateISO(new Date(now.getTime() - 30 * 86400000));
    else if (range === '365d') fromDate = getDhakaDateISO(new Date(now.getTime() - 365 * 86400000));

    const statements = computeFinancialStatements(db, fromDate, todayIso);
    const activeOrders = db.orders.filter((o) => {
      if (!fromDate) return true;
      return getDhakaDateISO(o.createdAt) >= fromDate;
    });

    const todaySales = roundMoney(
      db.orders
        .filter((o) => o.status !== OrderStatus.CANCELLED && getDhakaDateISO(o.createdAt) === todayIso)
        .reduce((s, o) => s + o.grandTotal, 0),
    );
    const totalSales = roundMoney(
      activeOrders
        .filter((o) => o.status !== OrderStatus.CANCELLED)
        .reduce((s, o) => s + o.grandTotal, 0),
    );

    const lowStockItems: Array<{
      productId: string;
      variantId: string;
      productName: string;
      sku: string;
      size: string;
      stockQty: number;
      reservedQty: number;
      available: number;
      threshold: number;
    }> = [];
    for (const p of db.products) {
      if (p.archived) continue;
      for (const v of p.variants) {
        const available = v.stockQty - v.reservedQty;
        if (available <= v.lowStockThreshold) {
          lowStockItems.push({
            productId: p.id,
            variantId: v.id,
            productName: p.nameEn,
            sku: v.sku,
            size: v.size,
            stockQty: v.stockQty,
            reservedQty: v.reservedQty,
            available,
            threshold: v.lowStockThreshold,
          });
        }
      }
    }

    // Daily trend chart data (last 14 days)
    const chartMap = new Map<string, { date: string; sales: number; collections: number; expenses: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = getDhakaDateISO(new Date(now.getTime() - i * 86400000));
      const label = `${d.slice(8, 10)}-${d.slice(5, 7)}`;
      chartMap.set(d, { date: label, sales: 0, collections: 0, expenses: 0 });
    }
    for (const o of db.orders) {
      if (o.status === OrderStatus.CANCELLED) continue;
      const d = getDhakaDateISO(o.createdAt);
      const bucket = chartMap.get(d);
      if (bucket) bucket.sales = roundMoney(bucket.sales + o.grandTotal);
    }
    for (const pay of db.payments) {
      if (pay.direction !== 'Inflow' || pay.isRefund) continue;
      const d = getDhakaDateISO(pay.createdAt);
      const bucket = chartMap.get(d);
      if (bucket) bucket.collections = roundMoney(bucket.collections + pay.amount);
    }
    for (const exp of db.expenses) {
      const bucket = chartMap.get(exp.expenseDate);
      if (bucket) bucket.expenses = roundMoney(bucket.expenses + exp.amount);
    }

    res.json({
      kpis: {
        totalSales,
        todaySales,
        totalOrders: activeOrders.length,
        pendingOrders: db.orders.filter((o) => o.status === OrderStatus.PENDING).length,
        deliveredOrders: db.orders.filter((o) => o.status === OrderStatus.DELIVERED).length,
        totalProducts: db.products.filter((p) => !p.archived).length,
        lowStockCount: lowStockItems.length,
        totalExpenses: statements.profitAndLoss.operatingExpenses,
        netProfit: statements.profitAndLoss.netProfit,
        outstandingReceivables: statements.cashFlow.receivables,
        outstandingPayables: statements.cashFlow.payables,
        cashBalance: statements.cashFlow.cashBalance,
        bankBalance: statements.cashFlow.bankBalance,
        mfsBalance: statements.cashFlow.mfsBalance,
        totalLiquid: statements.cashFlow.totalLiquid,
        inventoryValue: statements.cashFlow.inventoryValue,
      },
      chartSeries: Array.from(chartMap.values()),
      lowStockItems,
      recentOrders: db.orders.slice(0, 6),
      recentActivity: db.auditLogs.slice(0, 10),
      unreadNotifications: db.notifications.filter((n) => !n.read).length,
    });
  });

  // =========================================================================
  // ADMIN PRODUCTS, CATEGORIES & SUPPLIERS
  // =========================================================================

  app.get('/api/admin/products', requireAuth, requirePermission('products:view'), (_req, res) => {
    const db = loadDatabase();
    res.json({ products: db.products, categories: db.categories, suppliers: db.suppliers });
  });

  app.post('/api/admin/products', requireAuth, requirePermission('products:manage'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      sku: z.string().trim().min(2).max(40),
      barcode: z.string().trim().max(40).optional(),
      nameEn: z.string().trim().min(2).max(140),
      nameBn: z.string().trim().max(140).optional(),
      descriptionEn: z.string().trim().max(1200).optional(),
      descriptionBn: z.string().trim().max(1200).optional(),
      categoryId: z.string().trim().min(1),
      supplierId: z.string().trim().min(1),
      imageUrl: z.string().trim().optional(),
      purchasePrice: z.number().min(0),
      sellingPrice: z.number().min(0),
      discountPercent: z.number().min(0).max(100).default(0),
      taxPercent: z.number().min(0).max(50).default(5),
      lowStockThreshold: z.number().int().min(0).default(5),
      stockQty: z.number().int().min(0).default(0),
      size: z.string().trim().default('Standard'),
      color: z.string().trim().default('Default'),
      featured: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product fields.' });
      return;
    }

    try {
      const product = await runTransaction((db) => {
        if (db.products.some((p) => p.sku.toLowerCase() === parsed.data.sku.toLowerCase())) {
          throw Object.assign(new Error('A product with this SKU already exists.'), { status: 409 });
        }
        const prodId = newId('prod');
        const varId = newId('var');
        const img = safeImageUrl(parsed.data.imageUrl);
        const newProd = {
          id: prodId,
          sku: parsed.data.sku,
          barcode: parsed.data.barcode || String(Date.now()).slice(0, 13),
          nameEn: parsed.data.nameEn,
          nameBn: parsed.data.nameBn || parsed.data.nameEn,
          descriptionEn: parsed.data.descriptionEn || '',
          descriptionBn: parsed.data.descriptionBn || '',
          categoryId: parsed.data.categoryId,
          supplierId: parsed.data.supplierId,
          images: img ? [img] : [],
          purchasePrice: roundMoney(parsed.data.purchasePrice),
          sellingPrice: roundMoney(parsed.data.sellingPrice),
          discountPercent: parsed.data.discountPercent,
          taxPercent: parsed.data.taxPercent,
          lowStockThreshold: parsed.data.lowStockThreshold,
          active: true,
          archived: false,
          featured: parsed.data.featured,
          rating: 5,
          reviewCount: 0,
          variants: [
            {
              id: varId,
              productId: prodId,
              sku: `${parsed.data.sku}-STD`,
              barcode: parsed.data.barcode || String(Date.now()).slice(0, 13),
              size: parsed.data.size,
              color: parsed.data.color,
              purchasePrice: roundMoney(parsed.data.purchasePrice),
              sellingPrice: roundMoney(parsed.data.sellingPrice),
              discountPercent: parsed.data.discountPercent,
              stockQty: parsed.data.stockQty,
              reservedQty: 0,
              lowStockThreshold: parsed.data.lowStockThreshold,
            },
          ],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        db.products.unshift(newProd);

        if (parsed.data.stockQty > 0) {
          db.warehouseInventory.push({
            id: newId('wh'),
            variantId: varId,
            warehouse: 'Main Dhaka',
            quantity: parsed.data.stockQty,
            reservedQty: 0,
            updatedAt: new Date().toISOString(),
          });
          db.stockMovements.unshift({
            id: newId('sm'),
            variantId: varId,
            productName: newProd.nameEn,
            sku: newProd.variants[0].sku,
            warehouse: 'Main Dhaka',
            type: StockMovementType.OPENING,
            quantityDelta: parsed.data.stockQty,
            reservedDelta: 0,
            balanceAfter: parsed.data.stockQty,
            referenceType: 'Opening',
            referenceId: newProd.sku,
            note: 'Initial product opening stock',
            createdBy: req.authUser!.email,
            createdAt: new Date().toISOString(),
          });
          const openingCost = roundMoney(parsed.data.purchasePrice * parsed.data.stockQty);
          if (openingCost > 0) {
            postJournalEntry(db, {
              referenceType: 'Opening',
              referenceId: newProd.sku,
              description: `Opening stock valuation for ${newProd.nameEn}`,
              lines: [
                { accountCode: '1200', debit: openingCost, credit: 0, description: 'Merchandise Inventory' },
                { accountCode: '3010', debit: 0, credit: openingCost, description: "Owner's Capital Adjustment" },
              ],
              createdBy: req.authUser!.email,
            });
          }
        }
        logAudit(db, req.authUser, 'PRODUCT_CREATED', 'Product', newProd.id, `Created product ${newProd.sku} — ${newProd.nameEn}`, req.ip);
        return newProd;
      });
      res.status(201).json({ product });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Failed to create product.' });
    }
  });

  app.patch('/api/admin/products/:id', requireAuth, requirePermission('products:manage'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      nameEn: z.string().trim().min(2).max(140).optional(),
      nameBn: z.string().trim().max(140).optional(),
      descriptionEn: z.string().trim().max(1200).optional(),
      categoryId: z.string().trim().optional(),
      supplierId: z.string().trim().optional(),
      sellingPrice: z.number().min(0).optional(),
      purchasePrice: z.number().min(0).optional(),
      discountPercent: z.number().min(0).max(100).optional(),
      taxPercent: z.number().min(0).max(50).optional(),
      lowStockThreshold: z.number().int().min(0).optional(),
      active: z.boolean().optional(),
      archived: z.boolean().optional(),
      featured: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update fields.' });
      return;
    }

    try {
      const product = await runTransaction((db) => {
        const p = db.products.find((x) => x.id === req.params.id);
        if (!p) throw Object.assign(new Error('Product not found.'), { status: 404 });
        Object.assign(p, parsed.data, { updatedAt: new Date().toISOString() });
        if (parsed.data.sellingPrice !== undefined || parsed.data.purchasePrice !== undefined || parsed.data.discountPercent !== undefined || parsed.data.lowStockThreshold !== undefined) {
          for (const v of p.variants) {
            if (parsed.data.sellingPrice !== undefined) v.sellingPrice = roundMoney(parsed.data.sellingPrice);
            if (parsed.data.purchasePrice !== undefined) v.purchasePrice = roundMoney(parsed.data.purchasePrice);
            if (parsed.data.discountPercent !== undefined) v.discountPercent = parsed.data.discountPercent;
            if (parsed.data.lowStockThreshold !== undefined) v.lowStockThreshold = parsed.data.lowStockThreshold;
          }
        }
        logAudit(db, req.authUser, 'PRODUCT_UPDATED', 'Product', p.id, `Updated ${p.sku}`, req.ip);
        return p;
      });
      res.json({ product });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Failed to update product.' });
    }
  });

  app.post('/api/admin/suppliers', requireAuth, requirePermission('inventory:manage'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      contactPerson: z.string().trim().min(2).max(100),
      phone: z.string().trim().refine(isValidBangladeshPhone, 'Invalid Bangladesh phone number.'),
      email: z.string().trim().email().optional().or(z.literal('')),
      address: z.string().trim().min(3).max(240),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid supplier info.' });
      return;
    }
    const supplier = await runTransaction((db) => {
      const s = {
        id: newId('sup'),
        name: parsed.data.name,
        contactPerson: parsed.data.contactPerson,
        phone: normalizeBangladeshPhone(parsed.data.phone),
        email: parsed.data.email || '',
        address: parsed.data.address,
        payableBalance: 0,
        active: true,
        createdAt: new Date().toISOString(),
      };
      db.suppliers.push(s);
      logAudit(db, req.authUser, 'SUPPLIER_CREATED', 'Supplier', s.id, `Added supplier ${s.name}`, req.ip);
      return s;
    });
    res.status(201).json({ supplier });
  });

  // =========================================================================
  // ADMIN ORDERS, PAYMENTS & RETURNS
  // =========================================================================

  app.get('/api/admin/orders', requireAuth, requirePermission('orders:view'), (req, res) => {
    const db = loadDatabase();
    const statusFilter = String(req.query.status || 'all');
    const q = String(req.query.q || '').trim().toLowerCase();
    let list = db.orders.slice();
    if (statusFilter !== 'all') list = list.filter((o) => o.status === statusFilter);
    if (q) {
      list = list.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.includes(q),
      );
    }
    res.json({ orders: list, returns: db.returns, payments: db.payments });
  });

  app.patch('/api/admin/orders/:id/status', requireAuth, requirePermission('orders:manage'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.nativeEnum(OrderStatus),
      note: z.string().trim().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status update.' });
      return;
    }

    try {
      const order = await runTransaction((db) => {
        const ord = db.orders.find((o) => o.id === req.params.id);
        if (!ord) throw Object.assign(new Error('Order not found.'), { status: 404 });
        const nextStatus = parsed.data.status;
        if (ord.status === nextStatus) return ord;
        if (ord.status === OrderStatus.CANCELLED) {
          throw Object.assign(new Error('Cancelled orders cannot be re-opened.'), { status: 400 });
        }

        const confirmStatuses: OrderStatus[] = [
          OrderStatus.CONFIRMED,
          OrderStatus.PROCESSING,
          OrderStatus.SHIPPED,
          OrderStatus.DELIVERED,
        ];

        // Transition: Reserved -> Deducted + Post Revenue & COGS
        if (confirmStatuses.includes(nextStatus) && ord.stockState === 'Reserved') {
          let totalCogs = 0;
          for (const item of ord.items) {
            const found = findVariant(db, item.variantId);
            if (!found) continue;
            found.variant.reservedQty = Math.max(0, found.variant.reservedQty - item.quantity);
            found.variant.stockQty = Math.max(0, found.variant.stockQty - item.quantity);
            totalCogs = roundMoney(totalCogs + item.unitCost * item.quantity);

            db.stockMovements.unshift({
              id: newId('sm'),
              variantId: found.variant.id,
              productName: found.product.nameEn,
              sku: found.variant.sku,
              warehouse: 'Main Dhaka',
              type: StockMovementType.SALE,
              quantityDelta: -item.quantity,
              reservedDelta: -item.quantity,
              balanceAfter: found.variant.stockQty,
              referenceType: 'Order',
              referenceId: ord.orderNumber,
              note: `Deducted upon ${nextStatus}`,
              createdBy: req.authUser!.email,
              createdAt: new Date().toISOString(),
            });

            if (found.variant.stockQty - found.variant.reservedQty <= found.variant.lowStockThreshold && db.settings.notifyOnLowStock) {
              db.notifications.unshift({
                id: newId('ntf'),
                titleEn: 'Low stock alert',
                titleBn: 'কম স্টকের সতর্কতা',
                messageEn: `${found.product.nameEn} (${found.variant.sku}) dropped to ${found.variant.stockQty} units.`,
                messageBn: `${found.product.nameBn} এর স্টক কমে ${found.variant.stockQty} টি হয়েছে।`,
                read: false,
                type: 'stock',
                createdAt: new Date().toISOString(),
              });
            }
          }
          ord.stockState = 'Deducted';

          // Revenue Recognition (COD remains Receivable until cash actually collected!)
          const advanceApplied = Math.min(ord.paidAmount, ord.grandTotal);
          const receivablePortion = roundMoney(ord.grandTotal - advanceApplied);
          const revLines = [];
          if (receivablePortion > 0) {
            revLines.push({ accountCode: '1100', debit: receivablePortion, credit: 0, description: `Receivable — ${ord.orderNumber}` });
          }
          if (advanceApplied > 0) {
            revLines.push({ accountCode: '2200', debit: advanceApplied, credit: 0, description: `Apply customer advance — ${ord.orderNumber}` });
          }
          revLines.push({ accountCode: '4010', debit: 0, credit: roundMoney(ord.subtotal - ord.discountTotal), description: `Sales Revenue — ${ord.orderNumber}` });
          if (ord.deliveryFee > 0) {
            revLines.push({ accountCode: '4030', debit: 0, credit: ord.deliveryFee, description: 'Delivery Fee Income' });
          }
          if (ord.taxTotal > 0) {
            revLines.push({ accountCode: '2100', debit: 0, credit: ord.taxTotal, description: 'VAT Payable' });
          }

          const jeRev = postJournalEntry(db, {
            referenceType: 'Order',
            referenceId: ord.orderNumber,
            dedupeKey: `order-rev:${ord.id}`,
            description: `Sales revenue recognized for Order ${ord.orderNumber}`,
            lines: revLines,
            createdBy: req.authUser!.email,
          });
          ord.revenueJournalId = jeRev.id;

          if (totalCogs > 0) {
            postJournalEntry(db, {
              referenceType: 'Order',
              referenceId: ord.orderNumber,
              dedupeKey: `order-cogs:${ord.id}`,
              description: `Cost of goods sold for Order ${ord.orderNumber}`,
              lines: [
                { accountCode: '5010', debit: totalCogs, credit: 0, description: `COGS — ${ord.orderNumber}` },
                { accountCode: '1200', debit: 0, credit: totalCogs, description: 'Inventory reduction' },
              ],
              createdBy: req.authUser!.email,
            });
          }

          const cust = db.customers.find((c) => c.id === ord.customerId);
          if (cust) {
            cust.receivableBalance = roundMoney(cust.receivableBalance + receivablePortion);
            cust.totalSpent = roundMoney(cust.totalSpent + ord.grandTotal);
          }
        }

        // Cancellation handling
        if (nextStatus === OrderStatus.CANCELLED) {
          if (ord.stockState === 'Reserved') {
            for (const item of ord.items) {
              const found = findVariant(db, item.variantId);
              if (!found) continue;
              found.variant.reservedQty = Math.max(0, found.variant.reservedQty - item.quantity);
              db.stockMovements.unshift({
                id: newId('sm'),
                variantId: found.variant.id,
                productName: found.product.nameEn,
                sku: found.variant.sku,
                warehouse: 'Main Dhaka',
                type: StockMovementType.RELEASE,
                quantityDelta: 0,
                reservedDelta: -item.quantity,
                balanceAfter: found.variant.stockQty - found.variant.reservedQty,
                referenceType: 'Order',
                referenceId: ord.orderNumber,
                note: 'Reservation released upon cancellation',
                createdBy: req.authUser!.email,
                createdAt: new Date().toISOString(),
              });
            }
            ord.stockState = 'Released';
          } else if (ord.stockState === 'Deducted') {
            // Restock & post reversal entries (never delete posted journals!)
            for (const item of ord.items) {
              const remainQty = item.quantity - item.returnedQty;
              if (remainQty <= 0) continue;
              const found = findVariant(db, item.variantId);
              if (!found) continue;
              found.variant.stockQty += remainQty;
              db.stockMovements.unshift({
                id: newId('sm'),
                variantId: found.variant.id,
                productName: found.product.nameEn,
                sku: found.variant.sku,
                warehouse: 'Main Dhaka',
                type: StockMovementType.RETURN,
                quantityDelta: remainQty,
                reservedDelta: 0,
                balanceAfter: found.variant.stockQty,
                referenceType: 'Order',
                referenceId: ord.orderNumber,
                note: 'Restocked upon order cancellation',
                createdBy: req.authUser!.email,
                createdAt: new Date().toISOString(),
              });
            }
            ord.stockState = 'Released';

            const revEntry = db.journalEntries.find((j) => j.dedupeKey === `order-rev:${ord.id}` && j.status === 'Posted');
            if (revEntry) reverseJournalEntry(db, revEntry.id, `Order ${ord.orderNumber} cancelled`, req.authUser!.email);
            const cogsEntry = db.journalEntries.find((j) => j.dedupeKey === `order-cogs:${ord.id}` && j.status === 'Posted');
            if (cogsEntry) reverseJournalEntry(db, cogsEntry.id, `Order ${ord.orderNumber} cancelled`, req.authUser!.email);

            const cust = db.customers.find((c) => c.id === ord.customerId);
            if (cust) {
              const unpaid = Math.max(0, ord.grandTotal - ord.paidAmount);
              cust.receivableBalance = Math.max(0, roundMoney(cust.receivableBalance - unpaid));
              cust.totalSpent = Math.max(0, roundMoney(cust.totalSpent - ord.grandTotal));
            }
          }
        }

        ord.status = nextStatus;
        ord.updatedAt = new Date().toISOString();
        ord.statusHistory.push({
          status: nextStatus,
          note: parsed.data.note || `Status updated to ${nextStatus}`,
          changedBy: req.authUser!.email,
          at: new Date().toISOString(),
        });
        logAudit(db, req.authUser, 'ORDER_STATUS_CHANGED', 'Order', ord.id, `${ord.orderNumber} → ${nextStatus}`, req.ip);
        return ord;
      });
      res.json({ order });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Failed to update order status.' });
    }
  });

  // Record Customer Payment (reconciles COD / Bank / MFS / Cash)
  app.post('/api/admin/orders/:id/payments', requireAuth, requirePermission('orders:manage'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      amount: z.number().positive(),
      method: z.nativeEnum(PaymentMethod),
      transactionRef: z.string().trim().max(80).optional(),
      note: z.string().trim().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment amount.' });
      return;
    }

    try {
      const result = await runTransaction((db) => {
        const ord = db.orders.find((o) => o.id === req.params.id);
        if (!ord) throw Object.assign(new Error('Order not found.'), { status: 404 });
        if (ord.status === OrderStatus.CANCELLED) {
          throw Object.assign(new Error('Cannot collect payment for a cancelled order.'), { status: 400 });
        }
        const due = roundMoney(ord.grandTotal - ord.paidAmount - ord.refundedAmount);
        if (parsed.data.amount > due + 0.01) {
          throw Object.assign(new Error(`Payment exceeds remaining due balance (৳${due.toFixed(2)}).`), { status: 400 });
        }
        if (parsed.data.transactionRef) {
          const dup = db.payments.find(
            (p) =>
              p.transactionRef &&
              p.transactionRef.toLowerCase() === parsed.data.transactionRef!.toLowerCase() &&
              p.method === parsed.data.method,
          );
          if (dup) {
            throw Object.assign(new Error(`Duplicate transaction reference detected (${parsed.data.transactionRef}).`), { status: 409 });
          }
        }

        const amount = roundMoney(parsed.data.amount);
        const debitCode = getAccountCodeForPaymentMethod(parsed.data.method);
        const creditCode = ord.stockState === 'Reserved' ? '2200' : '1100'; // Advance if not yet confirmed
        const payRef = `PAY-${getDhakaDateISO().slice(0, 4)}-${String(db.payments.length + 1001).padStart(4, '0')}`;

        const je = postJournalEntry(db, {
          referenceType: 'Payment',
          referenceId: payRef,
          dedupeKey: parsed.data.transactionRef ? `payref:${parsed.data.method}:${parsed.data.transactionRef}` : undefined,
          description: `Customer payment collected for Order ${ord.orderNumber} (${parsed.data.method})`,
          lines: [
            { accountCode: debitCode, debit: amount, credit: 0, description: parsed.data.transactionRef || parsed.data.method },
            { accountCode: creditCode, debit: 0, credit: amount, description: `Settle ${ord.orderNumber}` },
          ],
          createdBy: req.authUser!.email,
        });

        const pay = {
          id: newId('pay'),
          referenceNumber: payRef,
          direction: 'Inflow' as const,
          partyType: 'Customer' as const,
          partyId: ord.customerId,
          partyName: ord.customerName,
          orderId: ord.id,
          amount,
          method: parsed.data.method,
          transactionRef: parsed.data.transactionRef,
          journalEntryId: je.id,
          note: parsed.data.note || `Payment for ${ord.orderNumber}`,
          createdBy: req.authUser!.email,
          createdAt: new Date().toISOString(),
        };
        db.payments.unshift(pay);

        ord.paidAmount = roundMoney(ord.paidAmount + amount);
        ord.paymentStatus =
          ord.paidAmount >= ord.grandTotal - 0.01 ? PaymentStatus.PAID : PaymentStatus.PARTIAL;
        ord.updatedAt = new Date().toISOString();

        if (ord.stockState !== 'Reserved') {
          const cust = db.customers.find((c) => c.id === ord.customerId);
          if (cust) cust.receivableBalance = Math.max(0, roundMoney(cust.receivableBalance - amount));
        }

        logAudit(db, req.authUser, 'PAYMENT_RECORDED', 'Payment', pay.id, `Collected ৳${amount} for ${ord.orderNumber}`, req.ip);
        return { payment: pay, order: ord };
      });
      res.status(201).json(result);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Payment recording failed.' });
    }
  });

  // Partial or Full Order Return & Refund
  app.post('/api/admin/orders/:id/returns', requireAuth, requirePermission('orders:refund'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      items: z
        .array(
          z.object({
            variantId: z.string(),
            quantity: z.number().int().min(1),
            restock: z.boolean().default(true),
          }),
        )
        .min(1),
      refundMethod: z.nativeEnum(PaymentMethod),
      reason: z.string().trim().min(3).max(240),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid return data.' });
      return;
    }

    try {
      const result = await runTransaction((db) => {
        const ord = db.orders.find((o) => o.id === req.params.id);
        if (!ord) throw Object.assign(new Error('Order not found.'), { status: 404 });
        if (ord.stockState === 'Reserved' || ord.status === OrderStatus.CANCELLED) {
          throw Object.assign(new Error('Only confirmed/delivered orders can be returned.'), { status: 400 });
        }

        let totalRefund = 0;
        let totalRestockCost = 0;
        const retItems = [];

        for (const rItem of parsed.data.items) {
          const ordItem = ord.items.find((i) => i.variantId === rItem.variantId);
          if (!ordItem) throw Object.assign(new Error('Variant not in order.'), { status: 400 });
          const maxReturnable = ordItem.quantity - ordItem.returnedQty;
          if (rItem.quantity > maxReturnable) {
            throw Object.assign(new Error(`Cannot return more than ${maxReturnable} of ${ordItem.sku}.`), { status: 400 });
          }

          const unitRefund = roundMoney(ordItem.lineTotal / ordItem.quantity);
          const refundAmount = roundMoney(unitRefund * rItem.quantity);
          const costAmount = roundMoney(ordItem.unitCost * rItem.quantity);
          ordItem.returnedQty += rItem.quantity;
          totalRefund = roundMoney(totalRefund + refundAmount);

          if (rItem.restock) {
            totalRestockCost = roundMoney(totalRestockCost + costAmount);
            const found = findVariant(db, rItem.variantId);
            if (found) {
              found.variant.stockQty += rItem.quantity;
              db.stockMovements.unshift({
                id: newId('sm'),
                variantId: found.variant.id,
                productName: found.product.nameEn,
                sku: found.variant.sku,
                warehouse: 'Main Dhaka',
                type: StockMovementType.RETURN,
                quantityDelta: rItem.quantity,
                reservedDelta: 0,
                balanceAfter: found.variant.stockQty,
                referenceType: 'Return',
                referenceId: ord.orderNumber,
                note: parsed.data.reason,
                createdBy: req.authUser!.email,
                createdAt: new Date().toISOString(),
              });
            }
          }

          retItems.push({
            variantId: ordItem.variantId,
            productName: ordItem.productNameEn,
            sku: ordItem.sku,
            quantity: rItem.quantity,
            refundAmount,
            costAmount,
            restock: rItem.restock,
          });
        }

        const returnNumber = `RET-${getDhakaDateISO().slice(0, 4)}-${String(db.returns.length + 101).padStart(4, '0')}`;
        const unpaidPortion = Math.max(0, roundMoney(ord.grandTotal - ord.paidAmount));
        const arCredit = Math.min(totalRefund, unpaidPortion);
        const cashRefund = roundMoney(totalRefund - arCredit);

        const lines = [{ accountCode: '4020', debit: totalRefund, credit: 0, description: `Sales Return — ${ord.orderNumber}` }];
        if (arCredit > 0) {
          lines.push({ accountCode: '1100', debit: 0, credit: arCredit, description: 'Reduce Accounts Receivable' });
        }
        if (cashRefund > 0) {
          lines.push({
            accountCode: getAccountCodeForPaymentMethod(parsed.data.refundMethod),
            debit: 0,
            credit: cashRefund,
            description: `Refund via ${parsed.data.refundMethod}`,
          });
        }
        if (totalRestockCost > 0) {
          lines.push({ accountCode: '1200', debit: totalRestockCost, credit: 0, description: 'Restock returned inventory' });
          lines.push({ accountCode: '5010', debit: 0, credit: totalRestockCost, description: 'Reverse COGS on return' });
        }

        const je = postJournalEntry(db, {
          referenceType: 'Return',
          referenceId: returnNumber,
          description: `Customer return ${returnNumber} for ${ord.orderNumber}`,
          lines,
          createdBy: req.authUser!.email,
        });

        const ret = {
          id: newId('ret'),
          returnNumber,
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          items: retItems,
          totalRefund,
          refundMethod: parsed.data.refundMethod,
          reason: parsed.data.reason,
          journalEntryId: je.id,
          createdBy: req.authUser!.email,
          createdAt: new Date().toISOString(),
        };
        db.returns.unshift(ret);

        ord.refundedAmount = roundMoney(ord.refundedAmount + cashRefund);
        const allReturned = ord.items.every((i) => i.returnedQty >= i.quantity);
        ord.stockState = allReturned ? 'Returned' : 'Partially Returned';
        if (allReturned) {
          ord.status = OrderStatus.RETURNED;
          ord.paymentStatus = cashRefund > 0 ? PaymentStatus.REFUNDED : ord.paymentStatus;
        }
        ord.updatedAt = new Date().toISOString();
        ord.statusHistory.push({
          status: ord.status,
          note: `Return ${returnNumber}: ৳${totalRefund} (${parsed.data.reason})`,
          changedBy: req.authUser!.email,
          at: new Date().toISOString(),
        });

        const cust = db.customers.find((c) => c.id === ord.customerId);
        if (cust && arCredit > 0) {
          cust.receivableBalance = Math.max(0, roundMoney(cust.receivableBalance - arCredit));
        }

        logAudit(db, req.authUser, 'ORDER_RETURNED', 'Return', ret.id, `${returnNumber} for ${ord.orderNumber} (৳${totalRefund})`, req.ip);
        return { returnRecord: ret, order: ord };
      });
      res.status(201).json(result);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Return failed.' });
    }
  });

  // =========================================================================
  // ADMIN INVENTORY & PURCHASES
  // =========================================================================

  app.get('/api/admin/inventory', requireAuth, requirePermission('inventory:view'), (_req, res) => {
    const db = loadDatabase();
    res.json({
      products: db.products,
      suppliers: db.suppliers,
      warehouseInventory: db.warehouseInventory,
      stockMovements: db.stockMovements.slice(0, 200),
      purchases: db.purchases,
    });
  });

  app.post('/api/admin/inventory/adjust', requireAuth, requirePermission('inventory:manage'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      variantId: z.string(),
      warehouse: z.enum(['Main Dhaka', 'Chattogram Hub', 'Retail Outlet']).default('Main Dhaka'),
      direction: z.enum(['in', 'out']),
      quantity: z.number().int().positive(),
      note: z.string().trim().min(2).max(200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid adjustment.' });
      return;
    }

    try {
      const movement = await runTransaction((db) => {
        const found = findVariant(db, parsed.data.variantId);
        if (!found) throw Object.assign(new Error('Variant not found.'), { status: 404 });
        const delta = parsed.data.direction === 'in' ? parsed.data.quantity : -parsed.data.quantity;
        if (found.variant.stockQty + delta < found.variant.reservedQty) {
          throw Object.assign(
            new Error(`Cannot reduce below reserved quantity (${found.variant.reservedQty}).`),
            { status: 400 },
          );
        }
        found.variant.stockQty += delta;
        let wh = db.warehouseInventory.find((w) => w.variantId === found.variant.id && w.warehouse === parsed.data.warehouse);
        if (!wh) {
          wh = {
            id: newId('wh'),
            variantId: found.variant.id,
            warehouse: parsed.data.warehouse,
            quantity: 0,
            reservedQty: 0,
            updatedAt: new Date().toISOString(),
          };
          db.warehouseInventory.push(wh);
        }
        wh.quantity = Math.max(0, wh.quantity + delta);
        wh.updatedAt = new Date().toISOString();

        const mv = {
          id: newId('sm'),
          variantId: found.variant.id,
          productName: found.product.nameEn,
          sku: found.variant.sku,
          warehouse: parsed.data.warehouse,
          type: parsed.data.direction === 'in' ? StockMovementType.ADJUSTMENT_IN : StockMovementType.ADJUSTMENT_OUT,
          quantityDelta: delta,
          reservedDelta: 0,
          balanceAfter: found.variant.stockQty,
          referenceType: 'Adjustment' as const,
          referenceId: `ADJ-${Date.now().toString().slice(-6)}`,
          note: parsed.data.note,
          createdBy: req.authUser!.email,
          createdAt: new Date().toISOString(),
        };
        db.stockMovements.unshift(mv);

        // Reflect stock adjustment value in double-entry accounting
        const adjVal = roundMoney(Math.abs(delta) * found.variant.purchasePrice);
        if (adjVal > 0) {
          postJournalEntry(db, {
            referenceType: 'Manual',
            referenceId: mv.referenceId,
            description: `Stock adjustment (${parsed.data.direction}) — ${found.variant.sku}: ${parsed.data.note}`,
            lines:
              delta > 0
                ? [
                    { accountCode: '1200', debit: adjVal, credit: 0 },
                    { accountCode: '4090', debit: 0, credit: adjVal, description: 'Inventory gain adjustment' },
                  ]
                : [
                    { accountCode: '5500', debit: adjVal, credit: 0, description: 'Inventory shrinkage/write-off' },
                    { accountCode: '1200', debit: 0, credit: adjVal },
                  ],
            createdBy: req.authUser!.email,
          });
        }
        logAudit(db, req.authUser, 'STOCK_ADJUSTED', 'Variant', found.variant.id, `${found.variant.sku} (${delta > 0 ? '+' : ''}${delta}): ${parsed.data.note}`, req.ip);
        return mv;
      });
      res.status(201).json({ movement });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Stock adjustment failed.' });
    }
  });

  app.post('/api/admin/purchases', requireAuth, requirePermission('purchases:manage'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      supplierId: z.string().min(1),
      warehouse: z.enum(['Main Dhaka', 'Chattogram Hub', 'Retail Outlet']).default('Main Dhaka'),
      variantId: z.string().min(1),
      quantity: z.number().int().positive(),
      unitCost: z.number().positive(),
      paidAmount: z.number().min(0),
      paymentMethod: z.nativeEnum(PaymentMethod),
      note: z.string().trim().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid purchase entry.' });
      return;
    }

    try {
      const purchase = await runTransaction((db) => {
        const sup = db.suppliers.find((s) => s.id === parsed.data.supplierId);
        if (!sup) throw Object.assign(new Error('Supplier not found.'), { status: 404 });
        const found = findVariant(db, parsed.data.variantId);
        if (!found) throw Object.assign(new Error('Variant not found.'), { status: 404 });

        const subtotal = roundMoney(parsed.data.quantity * parsed.data.unitCost);
        const paid = Math.min(subtotal, roundMoney(parsed.data.paidAmount));
        const payable = roundMoney(subtotal - paid);
        const poNumber = `PO-${getDhakaDateISO().slice(0, 4)}-${String(db.purchases.length + 101).padStart(4, '0')}`;

        found.variant.stockQty += parsed.data.quantity;
        found.variant.purchasePrice = roundMoney(parsed.data.unitCost);
        found.product.purchasePrice = roundMoney(parsed.data.unitCost);

        db.stockMovements.unshift({
          id: newId('sm'),
          variantId: found.variant.id,
          productName: found.product.nameEn,
          sku: found.variant.sku,
          warehouse: parsed.data.warehouse,
          type: StockMovementType.PURCHASE,
          quantityDelta: parsed.data.quantity,
          reservedDelta: 0,
          balanceAfter: found.variant.stockQty,
          referenceType: 'Purchase',
          referenceId: poNumber,
          note: `Purchased from ${sup.name}`,
          createdBy: req.authUser!.email,
          createdAt: new Date().toISOString(),
        });

        const lines = [{ accountCode: '1200', debit: subtotal, credit: 0, description: `Purchase ${poNumber} — ${found.variant.sku}` }];
        if (paid > 0) {
          lines.push({ accountCode: getAccountCodeForPaymentMethod(parsed.data.paymentMethod), debit: 0, credit: paid, description: `Paid to ${sup.name}` });
        }
        if (payable > 0) {
          lines.push({ accountCode: '2010', debit: 0, credit: payable, description: `Payable to ${sup.name}` });
          sup.payableBalance = roundMoney(sup.payableBalance + payable);
        }

        const je = postJournalEntry(db, {
          referenceType: 'Purchase',
          referenceId: poNumber,
          dedupeKey: `po:${poNumber}`,
          description: `Inventory purchase ${poNumber} from ${sup.name}`,
          lines,
          createdBy: req.authUser!.email,
        });

        if (paid > 0) {
          db.payments.unshift({
            id: newId('pay'),
            referenceNumber: `PAY-${poNumber}`,
            direction: 'Outflow',
            partyType: 'Supplier',
            partyId: sup.id,
            partyName: sup.name,
            amount: paid,
            method: parsed.data.paymentMethod,
            journalEntryId: je.id,
            note: `Payment for ${poNumber}`,
            createdBy: req.authUser!.email,
            createdAt: new Date().toISOString(),
          });
        }

        const po = {
          id: newId('po'),
          purchaseNumber: poNumber,
          supplierId: sup.id,
          supplierName: sup.name,
          warehouse: parsed.data.warehouse,
          items: [
            {
              variantId: found.variant.id,
              productId: found.product.id,
              productName: found.product.nameEn,
              sku: found.variant.sku,
              quantity: parsed.data.quantity,
              unitCost: roundMoney(parsed.data.unitCost),
              lineTotal: subtotal,
            },
          ],
          subtotal,
          taxAmount: 0,
          totalAmount: subtotal,
          paidAmount: paid,
          paymentMethod: parsed.data.paymentMethod,
          status: payable === 0 ? ('Received' as const) : paid > 0 ? ('Partial' as const) : ('Due' as const),
          note: parsed.data.note || '',
          createdBy: req.authUser!.email,
          createdAt: new Date().toISOString(),
        };
        db.purchases.unshift(po);
        logAudit(db, req.authUser, 'PURCHASE_RECORDED', 'Purchase', po.id, `${poNumber} from ${sup.name} — ৳${subtotal}`, req.ip);
        return po;
      });
      res.status(201).json({ purchase });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Failed to record purchase.' });
    }
  });

  // =========================================================================
  // ADMIN DOUBLE-ENTRY ACCOUNTING & FINANCE
  // =========================================================================

  app.get('/api/admin/accounting', requireAuth, requirePermission('accounting:view'), (req, res) => {
    const db = loadDatabase();
    const fromDate = req.query.from ? String(req.query.from) : undefined;
    const toDate = req.query.to ? String(req.query.to) : undefined;
    const statements = computeFinancialStatements(db, fromDate, toDate);
    res.json({
      accounts: db.accounts,
      journalEntries: db.journalEntries.slice().reverse(),
      expenses: db.expenses,
      incomes: db.incomes,
      statements,
      accountBalances: computeAccountBalances(db, fromDate, toDate),
    });
  });

  app.post('/api/admin/accounting/journals', requireAuth, requirePermission('accounting:post'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      description: z.string().trim().min(3).max(240),
      lines: z
        .array(
          z.object({
            accountCode: z.string().min(1),
            debit: z.number().min(0),
            credit: z.number().min(0),
            description: z.string().max(160).optional(),
          }),
        )
        .min(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid journal entry.' });
      return;
    }

    try {
      const entry = await runTransaction((db) => {
        const je = postJournalEntry(db, {
          entryDate: parsed.data.entryDate,
          referenceType: 'Manual',
          referenceId: `MAN-${Date.now().toString().slice(-6)}`,
          description: parsed.data.description,
          lines: parsed.data.lines,
          createdBy: req.authUser!.email,
        });
        logAudit(db, req.authUser, 'JOURNAL_POSTED', 'JournalEntry', je.id, `${je.entryNumber} — ৳${je.totalDebit}`, req.ip);
        return je;
      });
      res.status(201).json({ entry });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Journal entry rejected.' });
    }
  });

  app.post('/api/admin/accounting/journals/:id/reverse', requireAuth, requirePermission('accounting:reverse'), async (req: AuthedRequest, res) => {
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) {
      res.status(400).json({ error: 'Please provide a reason for reversing this entry.' });
      return;
    }
    try {
      const reversal = await runTransaction((db) => {
        const rev = reverseJournalEntry(db, req.params.id, reason, req.authUser!.email);
        logAudit(db, req.authUser, 'JOURNAL_REVERSED', 'JournalEntry', req.params.id, `Reversed by ${rev.entryNumber}: ${reason}`, req.ip);
        return rev;
      });
      res.status(201).json({ reversal });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to reverse entry.' });
    }
  });

  app.post('/api/admin/accounting/expenses', requireAuth, requirePermission('expenses:manage'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      expenseAccountCode: z.string().min(1),
      amount: z.number().positive(),
      paymentMethod: z.nativeEnum(PaymentMethod),
      description: z.string().trim().min(3).max(240),
      expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense entry.' });
      return;
    }

    try {
      const expense = await runTransaction((db) => {
        const expAcc = db.accounts.find((a) => a.code === parsed.data.expenseAccountCode && a.type === AccountType.EXPENSE);
        if (!expAcc) throw Object.assign(new Error('Invalid expense account.'), { status: 400 });
        const paidCode = getAccountCodeForPaymentMethod(parsed.data.paymentMethod);
        const paidAcc = db.accounts.find((a) => a.code === paidCode)!;
        const expNo = `EXP-${getDhakaDateISO().slice(0, 4)}-${String(db.expenses.length + 1).padStart(4, '0')}`;
        const amount = roundMoney(parsed.data.amount);

        const je = postJournalEntry(db, {
          entryDate: parsed.data.expenseDate || getDhakaDateISO(),
          referenceType: 'Expense',
          referenceId: expNo,
          description: parsed.data.description,
          lines: [
            { accountCode: expAcc.code, debit: amount, credit: 0, description: expAcc.nameEn },
            { accountCode: paidCode, debit: 0, credit: amount, description: `Paid via ${parsed.data.paymentMethod}` },
          ],
          createdBy: req.authUser!.email,
        });

        const rec = {
          id: newId('exp'),
          expenseNumber: expNo,
          category: expAcc.nameEn,
          accountId: expAcc.id,
          paidFromAccountId: paidAcc.id,
          amount,
          paymentMethod: parsed.data.paymentMethod,
          description: parsed.data.description,
          expenseDate: parsed.data.expenseDate || getDhakaDateISO(),
          journalEntryId: je.id,
          createdBy: req.authUser!.email,
          createdAt: new Date().toISOString(),
        };
        db.expenses.unshift(rec);
        logAudit(db, req.authUser, 'EXPENSE_RECORDED', 'Expense', rec.id, `${expNo} — ${expAcc.nameEn} ৳${amount}`, req.ip);
        return rec;
      });
      res.status(201).json({ expense });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Failed to save expense.' });
    }
  });

  app.post('/api/admin/accounting/transfer', requireAuth, requirePermission('accounting:post'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      fromAccountCode: z.string(),
      toAccountCode: z.string(),
      amount: z.number().positive(),
      description: z.string().trim().min(3).max(200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || parsed.data.fromAccountCode === parsed.data.toAccountCode) {
      res.status(400).json({ error: 'Select two different cash/bank/MFS accounts and a valid amount.' });
      return;
    }

    try {
      const entry = await runTransaction((db) => {
        const fromAcc = db.accounts.find((a) => a.code === parsed.data.fromAccountCode && a.isCashOrBank);
        const toAcc = db.accounts.find((a) => a.code === parsed.data.toAccountCode && a.isCashOrBank);
        if (!fromAcc || !toAcc) throw Object.assign(new Error('Invalid cash/bank account selected.'), { status: 400 });
        const je = postJournalEntry(db, {
          referenceType: 'Transfer',
          referenceId: `TRF-${Date.now().toString().slice(-6)}`,
          description: parsed.data.description,
          lines: [
            { accountCode: toAcc.code, debit: roundMoney(parsed.data.amount), credit: 0, description: `Transfer from ${fromAcc.nameEn}` },
            { accountCode: fromAcc.code, debit: 0, credit: roundMoney(parsed.data.amount), description: `Transfer to ${toAcc.nameEn}` },
          ],
          createdBy: req.authUser!.email,
        });
        logAudit(db, req.authUser, 'FUND_TRANSFERRED', 'JournalEntry', je.id, `${fromAcc.code} → ${toAcc.code}: ৳${parsed.data.amount}`, req.ip);
        return je;
      });
      res.status(201).json({ entry });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Transfer failed.' });
    }
  });

  // =========================================================================
  // ADMIN USERS, ROLES, REPORTS, CUSTOMERS, SETTINGS, AUDIT & BACKUP
  // =========================================================================

  app.get('/api/admin/customers', requireAuth, requirePermission('reports:view'), (_req, res) => {
    const db = loadDatabase();
    res.json({ customers: db.customers });
  });

  app.get('/api/admin/users', requireAuth, requirePermission('users:manage'), (_req, res) => {
    const db = loadDatabase();
    res.json({
      users: db.users.map(stripUser),
      loginHistory: db.loginHistory.slice(0, 100),
      auditLogs: db.auditLogs.slice(0, 200),
    });
  });

  app.post('/api/admin/users', requireAuth, requirePermission('users:manage'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email(),
      phone: z.string().trim().refine(isValidBangladeshPhone, 'Invalid Bangladesh phone number.'),
      role: z.nativeEnum(RoleName),
      password: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user data.' });
      return;
    }

    try {
      const user = await runTransaction((db) => {
        if (parsed.data.role === RoleName.SUPER_ADMIN && req.authUser!.role !== RoleName.SUPER_ADMIN) {
          throw Object.assign(new Error('Only a Super Admin can assign the Super Admin role.'), { status: 403 });
        }
        const emailLower = parsed.data.email.toLowerCase();
        if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
          throw Object.assign(new Error('Email already in use.'), { status: 409 });
        }
        const u = {
          id: newId('usr'),
          name: parsed.data.name,
          email: emailLower,
          phone: normalizeBangladeshPhone(parsed.data.phone),
          role: parsed.data.role,
          active: true,
          createdAt: new Date().toISOString(),
          passwordHash: hashPassword(parsed.data.password),
        };
        db.users.push(u);
        logAudit(db, req.authUser, 'USER_CREATED', 'User', u.id, `Created ${u.role}: ${u.email}`, req.ip);
        return stripUser(u);
      });
      res.status(201).json({ user });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || 'Could not create user.' });
    }
  });

  app.get('/api/admin/settings', requireAuth, requireStaff, (_req, res) => {
    res.json({ settings: loadDatabase().settings });
  });

  app.patch('/api/admin/settings', requireAuth, requirePermission('settings:manage'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      companyNameEn: z.string().trim().min(2).max(120).optional(),
      companyNameBn: z.string().trim().max(120).optional(),
      email: z.string().trim().email().optional(),
      phone: z.string().trim().max(24).optional(),
      address: z.string().trim().max(240).optional(),
      binNumber: z.string().trim().max(40).optional(),
      invoicePrefix: z.string().trim().min(2).max(8).optional(),
      invoiceFooter: z.string().trim().max(300).optional(),
      taxPercent: z.number().min(0).max(50).optional(),
      deliveryFeeDhaka: z.number().min(0).max(1000).optional(),
      deliveryFeeOutsideDhaka: z.number().min(0).max(2000).optional(),
      freeDeliveryThreshold: z.number().min(0).optional(),
      bkashNumber: z.string().trim().max(60).optional(),
      nagadNumber: z.string().trim().max(60).optional(),
      bankDetails: z.string().trim().max(240).optional(),
      notifyOnLowStock: z.boolean().optional(),
      notifyOnNewOrder: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
      return;
    }

    const settings = await runTransaction((db) => {
      Object.assign(db.settings, parsed.data);
      logAudit(db, req.authUser, 'SETTINGS_UPDATED', 'Settings', 'global', 'Store & invoice settings updated', req.ip);
      return db.settings;
    });
    res.json({ settings });
  });

  app.get('/api/admin/notifications', requireAuth, requireStaff, (_req, res) => {
    res.json({ notifications: loadDatabase().notifications.slice(0, 50) });
  });

  app.post('/api/admin/notifications/read-all', requireAuth, requireStaff, async (_req, res) => {
    await runTransaction((db) => {
      for (const n of db.notifications) n.read = true;
    });
    res.json({ ok: true });
  });

  app.get('/api/admin/backup', requireAuth, requirePermission('audit:view'), (req: AuthedRequest, res) => {
    if (req.authUser!.role !== RoleName.SUPER_ADMIN) {
      res.status(403).json({ error: 'Only Super Admin can download full system backups.' });
      return;
    }
    const db = loadDatabase();
    const safeCopy = {
      ...db,
      users: db.users.map(stripUser),
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="four-stars-backup-${getDhakaDateISO()}.json"`);
    res.send(JSON.stringify(safeCopy, null, 2));
  });

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING
  // =========================================================================

  if (!isProduction) {
    // Serve a clean WebSocket-free @vite/client stub when HMR is disabled
    // so Vite 8 middlewareMode never throws "WebSocket closed without opened."
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url) {
  return url;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API route not found.' });
          return;
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Four Stars Online Store & ERP running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
