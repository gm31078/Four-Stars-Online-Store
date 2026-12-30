import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Heart,
  Home,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import {
  BD_DIVISIONS,
  CategoryRecord,
  computeEffectiveUnitPrice,
  CustomerRecord,
  formatBDT,
  formatDhakaDate,
  formatDhakaDateTime,
  isValidBangladeshPhone,
  Language,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  ProductRecord,
  ProductVariant,
  PublicUser,
  ReviewRecord,
  roundMoney,
  StoreSettings,
} from '../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { EmptyState, ImageWithFallback, Modal, OrderStatusLabel } from './CommonUI.tsx';
import { InvoiceModal } from './InvoiceModal.tsx';
import { PWAInstallButton } from './PWAComponents.tsx';

export interface CartItem {
  productId: string;
  variantId: string;
  nameEn: string;
  nameBn: string;
  sku: string;
  size: string;
  color: string;
  image: string;
  unitPrice: number;
  discountPercent: number;
  taxPercent: number;
  maxStock: number;
  quantity: number;
}

interface StorefrontProps {
  lang: Language;
  onLangChange: (lang: Language) => void;
  user: PublicUser | null;
  customer: CustomerRecord | null;
  wishlist: string[];
  onAuthSuccess: (token: string, user: PublicUser) => void;
  onLogout: () => void;
  onRefreshAccount: () => Promise<void>;
  onOpenAdmin: () => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const HERO_IMG = '/src/assets/images/hero_four_stars_1798620447974.jpg';

export const Storefront: React.FC<StorefrontProps> = ({
  lang,
  onLangChange,
  user,
  customer,
  wishlist,
  onAuthSuccess,
  onLogout,
  onRefreshAccount,
  onOpenAdmin,
  notify,
}) => {
  const [section, setSection] = useState<'home' | 'shop' | 'track' | 'wishlist'>('home');
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [settings, setSettings] = useState<Partial<StoreSettings>>({
    companyNameEn: 'Four Stars Online Store',
    companyNameBn: 'ফোর স্টারস অনলাইন স্টোর',
    deliveryFeeDhaka: 60,
    deliveryFeeOutsideDhaka: 130,
    freeDeliveryThreshold: 12000,
    taxPercent: 5,
    enabledPaymentMethods: [PaymentMethod.COD, PaymentMethod.BKASH, PaymentMethod.NAGAD, PaymentMethod.BANK_TRANSFER],
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Filter / search / sort
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [sortBy, setSortBy] = useState('featured');

  // Cart & checkout
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [placedOrder, setPlacedOrder] = useState<OrderRecord | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<OrderRecord | null>(null);

  // Checkout form state
  const [coName, setCoName] = useState('');
  const [coPhone, setCoPhone] = useState('');
  const [coEmail, setCoEmail] = useState('');
  const [coDivision, setCoDivision] = useState<string>('Dhaka');
  const [coDistrict, setCoDistrict] = useState('Dhaka');
  const [coThana, setCoThana] = useState('');
  const [coAddress, setCoAddress] = useState('');
  const [coPostal, setCoPostal] = useState('');
  const [coMethod, setCoMethod] = useState<PaymentMethod>(PaymentMethod.COD);
  const [coPayRef, setCoPayRef] = useState('');
  const [coNotes, setCoNotes] = useState('');

  // PDP & Reviews
  const [activeProduct, setActiveProduct] = useState<ProductRecord | null>(null);
  const [activeVariant, setActiveVariant] = useState<ProductVariant | null>(null);
  const [pdpQty, setPdpQty] = useState(1);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [revName, setRevName] = useState('');
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');

  // Tracking
  const [trackOrderNo, setTrackOrderNo] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<OrderRecord | null>(null);
  const [trackLoading, setTrackLoading] = useState(false);

  // Account Modal
  const [accountOpen, setAccountOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profDivision, setProfDivision] = useState('Dhaka');
  const [profDistrict, setProfDistrict] = useState('Dhaka');
  const [profThana, setProfThana] = useState('');
  const [profAddress, setProfAddress] = useState('');

  const loadCatalog = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (selectedCategory !== 'all') params.set('category', selectedCategory);
      params.set('sort', sortBy);
      const data = await apiRequest(`/api/storefront/catalog?${params.toString()}`);
      setProducts(data.products || []);
      setCategories(data.categories || []);
      if (data.settings) setSettings(data.settings);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory, sortBy]);

  useEffect(() => {
    if (user) {
      setCoName(user.name);
      setCoPhone(user.phone);
      setCoEmail(user.email);
      setProfName(user.name);
      setProfPhone(user.phone);
    }
    if (customer) {
      setCoDivision(customer.division || 'Dhaka');
      setCoDistrict(customer.district || 'Dhaka');
      setCoThana(customer.thana || '');
      setCoAddress(customer.addressLine || '');
      setCoPostal(customer.postalCode || '');
      setProfDivision(customer.division || 'Dhaka');
      setProfDistrict(customer.district || 'Dhaka');
      setProfThana(customer.thana || '');
      setProfAddress(customer.addressLine || '');
    }
  }, [user, customer]);

  const openProduct = async (product: ProductRecord) => {
    setActiveProduct(product);
    setActiveVariant(product.variants[0] || null);
    setPdpQty(1);
    setRevName(user?.name || '');
    setRevComment('');
    setRevRating(5);
    try {
      const data = await apiRequest(`/api/products/${product.id}/reviews`);
      setReviews(data.reviews || []);
    } catch {
      setReviews([]);
    }
  };

  const addToCart = (product: ProductRecord, variant: ProductVariant, qty = 1) => {
    if (variant.stockQty <= 0) {
      notify('error', lang === 'bn' ? 'এই পণ্যটি স্টকে নেই।' : 'This variant is currently out of stock.');
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.variantId === variant.id);
      if (idx >= 0) {
        const nextQty = Math.min(variant.stockQty, prev[idx].quantity + qty);
        const clone = prev.slice();
        clone[idx] = { ...clone[idx], quantity: nextQty };
        return clone;
      }
      return [
        ...prev,
        {
          productId: product.id,
          variantId: variant.id,
          nameEn: product.nameEn,
          nameBn: product.nameBn,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          image: product.images[0] || '',
          unitPrice: variant.sellingPrice,
          discountPercent: variant.discountPercent,
          taxPercent: product.taxPercent,
          maxStock: variant.stockQty,
          quantity: Math.min(variant.stockQty, qty),
        },
      ];
    });
    notify('success', `${lang === 'bn' ? product.nameBn : product.nameEn} — ${t(lang, 'added')}`);
  };

  const updateCartQty = (variantId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.variantId === variantId ? { ...c, quantity: Math.min(c.maxStock, c.quantity + delta) } : c))
        .filter((c) => c.quantity > 0),
    );
  };

  const cartCount = useMemo(() => cart.reduce((s, c) => s + c.quantity, 0), [cart]);

  const cartTotals = useMemo(() => {
    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    for (const c of cart) {
      const gross = roundMoney(c.unitPrice * c.quantity);
      const disc = roundMoney(gross * (c.discountPercent / 100));
      const taxable = roundMoney(gross - disc);
      const tax = roundMoney(taxable * (c.taxPercent / 100));
      subtotal = roundMoney(subtotal + gross);
      discountTotal = roundMoney(discountTotal + disc);
      taxTotal = roundMoney(taxTotal + tax);
    }
    const netGoods = roundMoney(subtotal - discountTotal);
    const threshold = settings.freeDeliveryThreshold ?? 12000;
    const deliveryFee =
      cart.length === 0
        ? 0
        : netGoods >= threshold
          ? 0
          : coDivision === 'Dhaka'
            ? (settings.deliveryFeeDhaka ?? 60)
            : (settings.deliveryFeeOutsideDhaka ?? 130);
    const grandTotal = roundMoney(netGoods + taxTotal + deliveryFee);
    return { subtotal, discountTotal, taxTotal, deliveryFee, grandTotal };
  }, [cart, coDivision, settings]);

  const openCheckout = () => {
    setIdempotencyKey(`chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidBangladeshPhone(coPhone)) {
      notify('error', 'Enter a valid Bangladesh phone number (e.g. 017XXXXXXXX).');
      return;
    }
    if (cart.length === 0) return;

    setCheckoutSubmitting(true);
    try {
      const res = await apiRequest<{ order: OrderRecord }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey,
          customerName: coName,
          customerPhone: coPhone,
          customerEmail: coEmail,
          shippingAddress: {
            division: coDivision,
            district: coDistrict,
            thana: coThana,
            addressLine: coAddress,
            postalCode: coPostal,
          },
          paymentMethod: coMethod,
          paymentReference: coPayRef,
          notes: coNotes,
          items: cart.map((c) => ({ variantId: c.variantId, quantity: c.quantity })),
        }),
      });
      setPlacedOrder(res.order);
      setCart([]);
      setCheckoutOpen(false);
      setCoPayRef('');
      setCoNotes('');
      await loadCatalog();
      notify('success', `Order ${res.order.orderNumber} confirmed.`);
    } catch (err: any) {
      notify('error', err?.message || 'Could not place order.');
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const handleTrackOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackLoading(true);
    setTrackedOrder(null);
    try {
      const data = await apiRequest<{ order: OrderRecord }>(
        `/api/orders/track?orderNumber=${encodeURIComponent(trackOrderNo.trim())}&phone=${encodeURIComponent(trackPhone.trim())}`,
      );
      setTrackedOrder(data.order);
    } catch (err: any) {
      notify('error', err?.message || 'Order not found.');
    } finally {
      setTrackLoading(false);
    }
  };

  const handleToggleWishlist = async (productId: string) => {
    if (!user) {
      setAccountOpen(true);
      notify('info', 'Please sign in to save items to your wishlist.');
      return;
    }
    try {
      await apiRequest('/api/wishlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ productId }),
      });
      await onRefreshAccount();
    } catch (err: any) {
      notify('error', err?.message || 'Could not update wishlist.');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    try {
      const res = await apiRequest<{ review: ReviewRecord }>(`/api/products/${activeProduct.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({
          customerName: revName,
          rating: revRating,
          comment: revComment,
        }),
      });
      setReviews((prev) => [res.review, ...prev]);
      setRevComment('');
      notify('success', 'Thank you for your review.');
      await loadCatalog();
    } catch (err: any) {
      notify('error', err?.message || 'Review submission failed.');
    }
  };

  const openAccountModal = async () => {
    setAccountOpen(true);
    if (user) {
      try {
        const res = await apiRequest<{ orders: OrderRecord[] }>('/api/my/orders');
        setMyOrders(res.orders || []);
      } catch {
        setMyOrders([]);
      }
    }
  };

  const handleCustomerAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    try {
      if (authTab === 'login') {
        const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: authEmail, password: authPassword }),
        });
        onAuthSuccess(res.token, res.user);
        setAuthPassword('');
        notify('success', `Welcome back, ${res.user.name}.`);
      } else {
        const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: authName,
            email: authEmail,
            phone: authPhone,
            password: authPassword,
          }),
        });
        onAuthSuccess(res.token, res.user);
        setAuthPassword('');
        notify('success', 'Account created successfully.');
      }
    } catch (err: any) {
      notify('error', err?.message || 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: profName,
          phone: profPhone,
          division: profDivision,
          district: profDistrict,
          thana: profThana,
          addressLine: profAddress,
        }),
      });
      await onRefreshAccount();
      notify('success', 'Profile saved.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not update profile.');
    }
  };

  const wishlistProducts = useMemo(
    () => products.filter((p) => wishlist.includes(p.id)),
    [products, wishlist],
  );

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, lang === 'bn' ? c.nameBn : c.nameEn);
    }
    return map;
  }, [categories, lang]);

  const displayedProducts = section === 'wishlist' ? wishlistProducts : products;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16 md:pb-0">
      {/* Top Bar Contract: strictly 3 zones, gap-8, single-line controls */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setSection('home')}
            className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t(lang, 'brand')}
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setSection('home')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                section === 'home' ? 'text-slate-900 underline underline-offset-8 decoration-emerald-700 decoration-2' : 'hover:text-slate-900'
              }`}
            >
              {t(lang, 'navHome')}
            </button>
            <button
              type="button"
              onClick={() => setSection('shop')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                section === 'shop' ? 'text-slate-900 underline underline-offset-8 decoration-emerald-700 decoration-2' : 'hover:text-slate-900'
              }`}
            >
              {t(lang, 'navShop')}
            </button>
            <button
              type="button"
              onClick={() => setSection('wishlist')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                section === 'wishlist' ? 'text-slate-900 underline underline-offset-8 decoration-emerald-700 decoration-2' : 'hover:text-slate-900'
              }`}
            >
              {t(lang, 'navWishlist')}
            </button>
            <button
              type="button"
              onClick={() => setSection('track')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                section === 'track' ? 'text-slate-900 underline underline-offset-8 decoration-emerald-700 decoration-2' : 'hover:text-slate-900'
              }`}
            >
              {t(lang, 'navTrack')}
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="whitespace-nowrap shrink-0 text-slate-600 hover:text-emerald-800 transition-colors cursor-pointer"
            >
              {t(lang, 'navAdmin')}
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>
              {t(lang, 'bag')} ({cartCount})
            </span>
          </button>
        </div>
      </header>

      {/* Quiet Sub-Toolbar: Language, PWA Install, Account */}
      <div className="bg-white border-b border-slate-100 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-10 flex items-center justify-between gap-4 text-xs text-slate-600">
          <div className="flex items-center gap-2 truncate">
            <span>{t(lang, 'codAvailable')}</span>
            <span aria-hidden="true">·</span>
            <span className="hidden sm:inline">
              {t(lang, 'freeDeliveryNote')} {formatBDT(settings.freeDeliveryThreshold ?? 12000)}
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
            <div className="flex items-center border border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => onLangChange('en')}
                className={`px-2 py-0.5 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  lang === 'en' ? 'bg-white text-slate-900' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onLangChange('bn')}
                className={`px-2 py-0.5 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  lang === 'bn' ? 'bg-white text-slate-900' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                বাংলা
              </button>
            </div>
            <button
              type="button"
              onClick={openAccountModal}
              className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium whitespace-nowrap cursor-pointer"
            >
              <User className="w-3.5 h-3.5" />
              <span>{user ? user.name.split(' ')[0] : t(lang, 'myAccount')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-14 no-print">
        {/* HOME HERO */}
        {section === 'home' && (
          <section className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center py-4 lg:py-8">
              <p className="text-xs text-slate-500 tracking-wide">
                Dhaka · Chattogram · 64 Districts
              </p>
              <h1
                className="mt-4 font-display font-semibold tracking-tight text-slate-900 leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.5rem)', textWrap: 'balance' }}
              >
                {t(lang, 'heroTitle')}
              </h1>
              <p className="mt-5 text-[15px] leading-relaxed text-slate-600 max-w-md">
                {t(lang, 'heroSubtitle')}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSection('shop')}
                  className="px-6 py-3 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {t(lang, 'shopCollection')}
                </button>
                <button
                  type="button"
                  onClick={() => setSection('track')}
                  className="px-6 py-3 text-sm font-medium text-slate-800 border border-slate-300 bg-white hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {t(lang, 'trackYourOrder')}
                </button>
              </div>
              <div className="mt-10 pt-6 border-t border-slate-200 grid grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="font-mono font-semibold text-slate-900 text-sm tabular-nums">64</p>
                  <p className="text-slate-500 mt-0.5">Districts Served</p>
                </div>
                <div>
                  <p className="font-mono font-semibold text-slate-900 text-sm tabular-nums">24–48h</p>
                  <p className="text-slate-500 mt-0.5">Dhaka Delivery</p>
                </div>
                <div>
                  <p className="font-mono font-semibold text-slate-900 text-sm tabular-nums">7 Days</p>
                  <p className="text-slate-500 mt-0.5">Return Policy</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 relative overflow-hidden bg-slate-200 min-h-[280px] sm:min-h-[380px] lg:min-h-[460px]">
              <img
                src={HERO_IMG}
                alt="Four Stars curated collection"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </section>
        )}

        {/* TRACK ORDER VIEW */}
        {section === 'track' && (
          <section className="max-w-2xl mx-auto space-y-8">
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold font-display text-slate-900">
                {t(lang, 'trackYourOrder')}
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Enter your order number (e.g. <span className="font-mono">FS-2026-1003</span>) and Bangladesh phone number (<span className="font-mono">01911224466</span>).
              </p>
            </div>

            <form onSubmit={handleTrackOrder} className="bg-white border border-slate-200 p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Order Number</label>
                  <input
                    required
                    value={trackOrderNo}
                    onChange={(e) => setTrackOrderNo(e.target.value)}
                    placeholder="FS-2026-1003"
                    className="w-full px-3 py-2 text-sm border border-slate-300 font-mono focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">{t(lang, 'phone')}</label>
                  <input
                    required
                    value={trackPhone}
                    onChange={(e) => setTrackPhone(e.target.value)}
                    placeholder="01911224466"
                    className="w-full px-3 py-2 text-sm border border-slate-300 font-mono focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={trackLoading}
                className="px-6 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-60"
              >
                {trackLoading ? 'Searching...' : 'Check Status'}
              </button>
            </form>

            {trackedOrder && (
              <div className="bg-white border border-slate-200 p-6 space-y-6 animate-fade-in">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-xs text-slate-500">Order Reference</p>
                    <p className="text-lg font-mono font-semibold text-slate-900">{trackedOrder.orderNumber}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{formatDhakaDateTime(trackedOrder.createdAt)}</p>
                  </div>
                  <div className="text-right">
                    <OrderStatusLabel status={trackedOrder.status} />
                    <p className="text-sm font-mono font-semibold text-slate-900 mt-1 tabular-nums">
                      {formatBDT(trackedOrder.grandTotal)}
                    </p>
                    <p className="text-xs text-slate-500">{trackedOrder.paymentMethod} · {trackedOrder.paymentStatus}</p>
                  </div>
                </div>

                {/* Progress Steps */}
                <div className="grid grid-cols-5 gap-2 text-center">
                  {[OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED].map((step, idx) => {
                    const orderFlow = [OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED];
                    const curIdx = orderFlow.indexOf(trackedOrder.status);
                    const reached = curIdx >= idx;
                    return (
                      <div key={step} className="space-y-1.5">
                        <div className={`h-1.5 ${reached ? 'bg-emerald-700' : 'bg-slate-200'}`} />
                        <p className={`text-[11px] font-medium ${reached ? 'text-slate-900' : 'text-slate-400'}`}>{step}</p>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <p className="text-xs font-semibold text-slate-900">Timeline</p>
                  {trackedOrder.statusHistory.map((h, i) => (
                    <div key={i} className="flex justify-between gap-4 text-xs text-slate-600">
                      <span>
                        <strong className="text-slate-900">{h.status}</strong> — {h.note}
                      </span>
                      <span className="font-mono text-slate-400 shrink-0">{formatDhakaDate(h.at)}</span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setInvoiceOrder(trackedOrder)}
                  className="px-4 py-2 text-xs font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 cursor-pointer"
                >
                  {t(lang, 'printInvoice')}
                </button>
              </div>
            )}
          </section>
        )}

        {/* CATALOG / FEATURED / WISHLIST */}
        {section !== 'track' && (
          <section className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-5">
              <div>
                <h2 className="text-2xl font-semibold font-display text-slate-900">
                  {section === 'wishlist' ? t(lang, 'navWishlist') : t(lang, 'featuredTitle')}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {displayedProducts.length} {displayedProducts.length === 1 ? 'item' : 'items'}
                </p>
              </div>

              {section !== 'wishlist' && (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && loadCatalog()}
                      placeholder={t(lang, 'searchPlaceholder')}
                      className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 w-52 sm:w-64 focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="px-3 py-2 text-sm bg-white border border-slate-300 focus:outline-none focus:border-emerald-700"
                  >
                    <option value="featured">{t(lang, 'sortFeatured')}</option>
                    <option value="price_asc">{t(lang, 'sortPriceAsc')}</option>
                    <option value="price_desc">{t(lang, 'sortPriceDesc')}</option>
                    <option value="newest">{t(lang, 'sortNewest')}</option>
                  </select>
                </div>
              )}
            </div>

            {section !== 'wishlist' && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {t(lang, 'allCategories')}
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selectedCategory === cat.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {lang === 'bn' ? cat.nameBn : cat.nameEn}
                  </button>
                ))}
              </div>
            )}

            {loadError && (
              <div className="p-4 border border-red-200 bg-red-50 text-sm text-red-800">{loadError}</div>
            )}

            {loading ? (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="space-y-3 animate-pulse">
                    <div className="aspect-[4/3] bg-slate-200" />
                    <div className="h-4 bg-slate-200 w-2/3" />
                    <div className="h-4 bg-slate-200 w-1/3" />
                  </div>
                ))}
              </div>
            ) : displayedProducts.length === 0 ? (
              <EmptyState
                title={section === 'wishlist' ? 'Your wishlist is empty' : 'No matching products'}
                description={
                  section === 'wishlist'
                    ? 'Save your favorite pieces while browsing to revisit them anytime.'
                    : 'Try clearing your search filter or choosing another category.'
                }
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setSection('shop');
                      setSelectedCategory('all');
                      setSearchQuery('');
                    }}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 cursor-pointer"
                  >
                    Show All Products
                  </button>
                }
              />
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
                {displayedProducts.map((product) => {
                  const defaultVariant = product.variants[0];
                  const effectivePrice = computeEffectiveUnitPrice(
                    defaultVariant?.sellingPrice ?? product.sellingPrice,
                    defaultVariant?.discountPercent ?? product.discountPercent,
                  );
                  const totalAvail = product.variants.reduce((s, v) => s + v.stockQty, 0);
                  const isWished = wishlist.includes(product.id);

                  return (
                    <article
                      key={product.id}
                      className="group flex flex-col bg-white border border-slate-200 transition-transform duration-200 hover:-translate-y-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => openProduct(product)}
                        className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 cursor-pointer text-left"
                      >
                        <ImageWithFallback src={product.images[0]} alt={product.nameEn} />
                      </button>

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <span>
                              {categoryNameById.get(product.categoryId) || 'Collection'} ·{' '}
                              <span className="font-mono">{product.sku}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleWishlist(product.id)}
                              aria-label="Toggle wishlist"
                              className={`p-1 cursor-pointer transition-colors ${isWished ? 'text-red-600' : 'text-slate-400 hover:text-slate-900'}`}
                            >
                              <Heart className={`w-4 h-4 ${isWished ? 'fill-current' : ''}`} />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => openProduct(product)}
                            className="mt-1.5 text-left cursor-pointer"
                          >
                            <h3 className="text-base font-semibold text-slate-900 group-hover:text-emerald-800 transition-colors">
                              {lang === 'bn' ? product.nameBn : product.nameEn}
                            </h3>
                          </button>
                          <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                            {lang === 'bn' ? product.descriptionBn : product.descriptionEn}
                          </p>
                        </div>

                        <div className="flex items-end justify-between gap-3 pt-3 border-t border-slate-100">
                          <div>
                            <div className="flex items-baseline gap-2">
                              <span className="text-base font-mono font-semibold text-slate-900 tabular-nums">
                                {formatBDT(effectivePrice)}
                              </span>
                              {product.discountPercent > 0 && (
                                <span className="text-xs font-mono text-slate-400 line-through tabular-nums">
                                  {formatBDT(product.sellingPrice)}
                                </span>
                              )}
                            </div>
                            <p className={`text-[11px] mt-0.5 ${totalAvail > 0 ? 'text-slate-500' : 'text-red-700 font-medium'}`}>
                              {totalAvail > 0 ? `${totalAvail} ${t(lang, 'inStock')}` : t(lang, 'outOfStock')}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={!defaultVariant || defaultVariant.stockQty <= 0}
                            onClick={() => defaultVariant && addToCart(product, defaultVariant, 1)}
                            className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                          >
                            {t(lang, 'addToBag')}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Quiet Craftsmanship / Guarantee Strip on Home */}
        {section === 'home' && (
          <section className="grid md:grid-cols-3 gap-8 pt-10 border-t border-slate-200 text-sm">
            <div>
              <h3 className="font-semibold text-slate-900 font-display">01. Verified Artisans</h3>
              <p className="mt-2 text-slate-600 leading-relaxed">
                Every Jamdani, stoneware piece, and leather tote is sourced directly from workshops in Rupganj, Dhamrai, and Savar.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 font-display">02. Flexible Local Payments</h3>
              <p className="mt-2 text-slate-600 leading-relaxed">
                Pay securely with Cash on Delivery, bKash, Nagad, Rocket, or Bank Transfer with transparent VAT invoices.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 font-display">03. 7-Day Returns</h3>
              <p className="mt-2 text-slate-600 leading-relaxed">
                Easy size exchanges and full or partial returns for unused items in original packaging anywhere in Bangladesh.
              </p>
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 mt-16 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row justify-between gap-6 text-xs text-slate-500">
          <div>
            <p className="text-sm font-semibold text-slate-900 font-display">
              {lang === 'bn' ? settings.companyNameBn : settings.companyNameEn}
            </p>
            <p className="mt-1">{settings.address}</p>
            <p className="mt-0.5 font-mono">
              {settings.phone} · {settings.email}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <button type="button" onClick={() => setSection('shop')} className="hover:text-slate-900 cursor-pointer">
              {t(lang, 'navShop')}
            </button>
            <button type="button" onClick={() => setSection('track')} className="hover:text-slate-900 cursor-pointer">
              {t(lang, 'navTrack')}
            </button>
            <button type="button" onClick={onOpenAdmin} className="hover:text-slate-900 cursor-pointer">
              {t(lang, 'navAdmin')}
            </button>
            <span>© 2026 Four Stars Online Store</span>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white border-t border-slate-200 grid grid-cols-5 text-[11px] font-medium text-slate-600 no-print">
        <button
          type="button"
          onClick={() => setSection('home')}
          className={`flex flex-col items-center justify-center gap-0.5 ${section === 'home' ? 'text-emerald-700' : ''}`}
        >
          <Home className="w-4 h-4" />
          <span>{t(lang, 'navHome')}</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('shop')}
          className={`flex flex-col items-center justify-center gap-0.5 ${section === 'shop' ? 'text-emerald-700' : ''}`}
        >
          <Search className="w-4 h-4" />
          <span>{t(lang, 'navShop')}</span>
        </button>
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5"
        >
          <ShoppingBag className="w-4 h-4" />
          <span>{t(lang, 'bag')} ({cartCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('track')}
          className={`flex flex-col items-center justify-center gap-0.5 ${section === 'track' ? 'text-emerald-700' : ''}`}
        >
          <Truck className="w-4 h-4" />
          <span>Track</span>
        </button>
        <button
          type="button"
          onClick={openAccountModal}
          className="flex flex-col items-center justify-center gap-0.5"
        >
          <User className="w-4 h-4" />
          <span>{t(lang, 'myAccount')}</span>
        </button>
      </nav>

      {/* Product Detail Modal */}
      <Modal
        open={Boolean(activeProduct)}
        onClose={() => setActiveProduct(null)}
        title={activeProduct ? (lang === 'bn' ? activeProduct.nameBn : activeProduct.nameEn) : ''}
        size="lg"
      >
        {activeProduct && activeVariant && (
          <div className="space-y-8">
            <div className="grid md:grid-cols-2 gap-6 items-start">
              <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                <ImageWithFallback src={activeProduct.images[0]} alt={activeProduct.nameEn} />
              </div>
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  {categoryNameById.get(activeProduct.categoryId)} · <span className="font-mono">{activeVariant.sku}</span>
                </p>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                    {formatBDT(computeEffectiveUnitPrice(activeVariant.sellingPrice, activeVariant.discountPercent))}
                  </span>
                  {activeVariant.discountPercent > 0 && (
                    <span className="text-sm font-mono text-slate-400 line-through tabular-nums">
                      {formatBDT(activeVariant.sellingPrice)}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {lang === 'bn' ? activeProduct.descriptionBn : activeProduct.descriptionEn}
                </p>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-2">{t(lang, 'selectVariant')}</label>
                  <div className="flex flex-wrap gap-2">
                    {activeProduct.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setActiveVariant(v);
                          setPdpQty(1);
                        }}
                        className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                          activeVariant.id === v.id
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        {v.size} · {v.color}
                      </button>
                    ))}
                  </div>
                </div>

                <p className={`text-xs font-medium ${activeVariant.stockQty > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {activeVariant.stockQty > 0 ? `${activeVariant.stockQty} ${t(lang, 'inStock')}` : t(lang, 'outOfStock')}
                </p>

                <div className="flex items-center gap-3 pt-2">
                  <div className="flex items-center border border-slate-300">
                    <button
                      type="button"
                      onClick={() => setPdpQty((q) => Math.max(1, q - 1))}
                      className="p-2.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-10 text-center text-sm font-mono tabular-nums">{pdpQty}</span>
                    <button
                      type="button"
                      onClick={() => setPdpQty((q) => Math.min(Math.max(1, activeVariant.stockQty), q + 1))}
                      className="p-2.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={activeVariant.stockQty <= 0}
                    onClick={() => {
                      addToCart(activeProduct, activeVariant, pdpQty);
                      setActiveProduct(null);
                    }}
                    className="flex-1 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    {t(lang, 'addToBag')}
                  </button>
                </div>
              </div>
            </div>

            {/* Customer Reviews */}
            <div className="border-t border-slate-200 pt-6 space-y-5">
              <h3 className="text-sm font-semibold text-slate-900">
                {t(lang, 'reviews')} ({reviews.length})
              </h3>
              <div className="space-y-3">
                {reviews.length === 0 ? (
                  <p className="text-xs text-slate-500">No reviews yet. Be the first to review this item.</p>
                ) : (
                  reviews.map((r) => (
                    <div key={r.id} className="pb-3 border-b border-slate-100 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">{r.customerName}</span>
                        <span className="text-slate-400 font-mono">{formatDhakaDate(r.createdAt)}</span>
                      </div>
                      <div className="flex items-center gap-0.5 text-amber-600 mt-0.5">
                        {Array.from({ length: r.rating }).map((_, idx) => (
                          <Star key={idx} className="w-3 h-3 fill-current" />
                        ))}
                      </div>
                      <p className="mt-1.5 text-slate-600">{r.comment}</p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSubmitReview} className="bg-slate-50 border border-slate-200 p-4 space-y-3">
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    required
                    value={revName}
                    onChange={(e) => setRevName(e.target.value)}
                    placeholder="Your name"
                    className="px-3 py-2 text-xs bg-white border border-slate-300"
                  />
                  <select
                    value={revRating}
                    onChange={(e) => setRevRating(Number(e.target.value))}
                    className="px-3 py-2 text-xs bg-white border border-slate-300"
                  >
                    <option value={5}>5 Stars — Excellent</option>
                    <option value={4}>4 Stars — Good</option>
                    <option value={3}>3 Stars — Average</option>
                    <option value={2}>2 Stars — Fair</option>
                    <option value={1}>1 Star — Poor</option>
                  </select>
                </div>
                <textarea
                  required
                  rows={2}
                  value={revComment}
                  onChange={(e) => setRevComment(e.target.value)}
                  placeholder="Share your experience..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300"
                />
                <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-slate-900 cursor-pointer">
                  {t(lang, 'writeReview')}
                </button>
              </form>
            </div>
          </div>
        )}
      </Modal>

      {/* Cart Slide-Over Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 no-print" onClick={() => setCartOpen(false)}>
          <div
            className="w-full max-w-md bg-white h-full flex flex-col border-l border-slate-200 animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold font-display text-slate-900">
                {t(lang, 'bag')} ({cartCount})
              </h2>
              <button type="button" onClick={() => setCartOpen(false)} className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {cart.length === 0 ? (
                <p className="text-sm text-slate-500 py-12 text-center">{t(lang, 'cartEmpty')}</p>
              ) : (
                cart.map((item) => (
                  <div key={item.variantId} className="flex gap-3 pb-4 border-b border-slate-100">
                    <div className="w-20 h-16 bg-slate-100 shrink-0 overflow-hidden">
                      <ImageWithFallback src={item.image} alt={item.nameEn} aspectClass="aspect-[5/4]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {lang === 'bn' ? item.nameBn : item.nameEn}
                      </p>
                      <p className="text-xs text-slate-500 font-mono">
                        {item.size} · {item.color}
                      </p>
                      <div className="mt-2 flex items-center justify-between">
                        <div className="flex items-center border border-slate-200">
                          <button type="button" onClick={() => updateCartQty(item.variantId, -1)} className="px-2 py-1 text-slate-600 cursor-pointer">
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2 text-xs font-mono tabular-nums">{item.quantity}</span>
                          <button type="button" onClick={() => updateCartQty(item.variantId, 1)} className="px-2 py-1 text-slate-600 cursor-pointer">
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-semibold tabular-nums">
                            {formatBDT(computeEffectiveUnitPrice(item.unitPrice, item.discountPercent) * item.quantity)}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.variantId, -item.quantity)}
                            className="text-slate-400 hover:text-red-700 cursor-pointer"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>{t(lang, 'subtotal')}</span>
                  <span className="font-mono tabular-nums">{formatBDT(cartTotals.subtotal)}</span>
                </div>
                {cartTotals.discountTotal > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>{t(lang, 'discount')}</span>
                    <span className="font-mono tabular-nums">-{formatBDT(cartTotals.discountTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>{t(lang, 'vat')}</span>
                  <span className="font-mono tabular-nums">{formatBDT(cartTotals.taxTotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{t(lang, 'deliveryFee')}</span>
                  <span className="font-mono tabular-nums">{cartTotals.deliveryFee === 0 ? 'Free' : formatBDT(cartTotals.deliveryFee)}</span>
                </div>
                <div className="flex justify-between text-sm font-semibold text-slate-900 pt-2 border-t border-slate-200">
                  <span>{t(lang, 'grandTotal')}</span>
                  <span className="font-mono tabular-nums">{formatBDT(cartTotals.grandTotal)}</span>
                </div>
                <button
                  type="button"
                  onClick={openCheckout}
                  className="mt-3 w-full py-3 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 transition-colors cursor-pointer"
                >
                  {t(lang, 'checkout')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Checkout Modal */}
      <Modal open={checkoutOpen} onClose={() => setCheckoutOpen(false)} title={t(lang, 'checkout')} size="lg">
        <form onSubmit={handleCheckoutSubmit} className="space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'fullName')}</label>
              <input required value={coName} onChange={(e) => setCoName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'phone')}</label>
              <input required value={coPhone} onChange={(e) => setCoPhone(e.target.value)} placeholder="017XXXXXXXX" className="w-full px-3 py-2 text-sm border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'emailOptional')}</label>
              <input type="email" value={coEmail} onChange={(e) => setCoEmail(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'division')}</label>
              <select value={coDivision} onChange={(e) => setCoDivision(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 bg-white">
                {BD_DIVISIONS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'district')}</label>
              <input required value={coDistrict} onChange={(e) => setCoDistrict(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'thana')}</label>
              <input required value={coThana} onChange={(e) => setCoThana(e.target.value)} placeholder="e.g. Dhanmondi" className="w-full px-3 py-2 text-sm border border-slate-300" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'addressLine')}</label>
              <input required value={coAddress} onChange={(e) => setCoAddress(e.target.value)} placeholder="House 12, Road 4, Block A" className="w-full px-3 py-2 text-sm border border-slate-300" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'postalCode')}</label>
              <input value={coPostal} onChange={(e) => setCoPostal(e.target.value)} placeholder="1209" className="w-full px-3 py-2 text-sm border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'paymentMethod')}</label>
              <select value={coMethod} onChange={(e) => setCoMethod(e.target.value as PaymentMethod)} className="w-full px-3 py-2 text-sm border border-slate-300 bg-white">
                {(settings.enabledPaymentMethods || [PaymentMethod.COD, PaymentMethod.BKASH, PaymentMethod.NAGAD, PaymentMethod.BANK_TRANSFER]).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>

          {coMethod !== PaymentMethod.COD && coMethod !== PaymentMethod.CASH && (
            <div className="bg-slate-50 border border-slate-200 p-4 text-xs space-y-2">
              <p className="font-semibold text-slate-900">Payment Instructions ({coMethod})</p>
              {coMethod === PaymentMethod.BKASH && <p className="text-slate-600">Send to bKash: <span className="font-mono">{settings.bkashNumber}</span></p>}
              {coMethod === PaymentMethod.NAGAD && <p className="text-slate-600">Send to Nagad: <span className="font-mono">{settings.nagadNumber}</span></p>}
              {coMethod === PaymentMethod.BANK_TRANSFER && <p className="text-slate-600">{settings.bankDetails}</p>}
              <input
                value={coPayRef}
                onChange={(e) => setCoPayRef(e.target.value)}
                placeholder="Transaction ID / Reference (verified by staff)"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 font-mono"
              />
            </div>
          )}

          <textarea
            rows={2}
            value={coNotes}
            onChange={(e) => setCoNotes(e.target.value)}
            placeholder="Delivery notes (optional)"
            className="w-full px-3 py-2 text-sm border border-slate-300"
          />

          <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm">
              <span className="text-slate-500">{t(lang, 'grandTotal')}: </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">{formatBDT(cartTotals.grandTotal)}</span>
              <p className="text-xs text-slate-500">
                Delivery ({coDivision === 'Dhaka' ? 'Dhaka' : 'Outside Dhaka'}): {cartTotals.deliveryFee === 0 ? 'Free' : formatBDT(cartTotals.deliveryFee)}
              </p>
            </div>
            <button
              type="submit"
              disabled={checkoutSubmitting}
              className="px-6 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-60"
            >
              {checkoutSubmitting ? 'Submitting...' : t(lang, 'placeOrder')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Order Confirmation Modal */}
      <Modal open={Boolean(placedOrder)} onClose={() => setPlacedOrder(null)} title={t(lang, 'orderConfirmed')} size="md">
        {placedOrder && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-3 text-emerald-800">
              <Check className="w-5 h-5" />
              <p className="font-semibold">
                Order <span className="font-mono">{placedOrder.orderNumber}</span> received
              </p>
            </div>
            <p className="text-slate-600 text-xs leading-relaxed">
              Stock has been reserved for your order. Payment method: <strong>{placedOrder.paymentMethod}</strong> ({placedOrder.paymentStatus}).
              Unpaid orders remain pending until verified by our team.
            </p>
            <div className="bg-slate-50 border border-slate-200 p-4 text-xs space-y-1">
              <p><strong>Customer:</strong> {placedOrder.customerName} ({placedOrder.customerPhone})</p>
              <p><strong>Total Payable:</strong> <span className="font-mono font-semibold tabular-nums">{formatBDT(placedOrder.grandTotal)}</span></p>
              <p><strong>Delivery:</strong> {placedOrder.shippingAddress.addressLine}, {placedOrder.shippingAddress.thana}, {placedOrder.shippingAddress.division}</p>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  const o = placedOrder;
                  setPlacedOrder(null);
                  setInvoiceOrder(o);
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 cursor-pointer"
              >
                {t(lang, 'printInvoice')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrackOrderNo(placedOrder.orderNumber);
                  setTrackPhone(placedOrder.customerPhone);
                  setTrackedOrder(placedOrder);
                  setPlacedOrder(null);
                  setSection('track');
                }}
                className="px-4 py-2 text-xs font-medium text-slate-800 border border-slate-300 cursor-pointer"
              >
                {t(lang, 'trackYourOrder')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Customer Account Modal */}
      <Modal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        title={user ? `${user.name} · ${user.role}` : t(lang, 'myAccount')}
        size="md"
      >
        {!user ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setAuthTab('login')}
                className={`py-2 text-xs font-medium cursor-pointer ${authTab === 'login' ? 'bg-white text-slate-900' : 'text-slate-500'}`}
              >
                {t(lang, 'signIn')}
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('register')}
                className={`py-2 text-xs font-medium cursor-pointer ${authTab === 'register' ? 'bg-white text-slate-900' : 'text-slate-500'}`}
              >
                {t(lang, 'register')}
              </button>
            </div>

            <form onSubmit={handleCustomerAuth} className="space-y-3">
              {authTab === 'register' && (
                <>
                  <input required value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="Full name" className="w-full px-3 py-2 text-sm border border-slate-300" />
                  <input required value={authPhone} onChange={(e) => setAuthPhone(e.target.value)} placeholder="BD phone (017XXXXXXXX)" className="w-full px-3 py-2 text-sm border border-slate-300 font-mono" />
                </>
              )}
              <input required type="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="Email address" className="w-full px-3 py-2 text-sm border border-slate-300" />
              <input required type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder="Password" className="w-full px-3 py-2 text-sm border border-slate-300" />
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-60"
              >
                {authSubmitting ? 'Please wait...' : authTab === 'login' ? t(lang, 'signIn') : t(lang, 'register')}
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-6">
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <input required value={profName} onChange={(e) => setProfName(e.target.value)} placeholder="Full name" className="px-3 py-2 text-xs border border-slate-300" />
                <input required value={profPhone} onChange={(e) => setProfPhone(e.target.value)} placeholder="BD phone" className="px-3 py-2 text-xs border border-slate-300 font-mono" />
                <select value={profDivision} onChange={(e) => setProfDivision(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 bg-white">
                  {BD_DIVISIONS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <input value={profDistrict} onChange={(e) => setProfDistrict(e.target.value)} placeholder="District" className="px-3 py-2 text-xs border border-slate-300" />
                <input value={profThana} onChange={(e) => setProfThana(e.target.value)} placeholder="Thana" className="px-3 py-2 text-xs border border-slate-300" />
                <input value={profAddress} onChange={(e) => setProfAddress(e.target.value)} placeholder="Street address" className="px-3 py-2 text-xs border border-slate-300" />
              </div>
              <div className="flex items-center justify-between">
                <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 cursor-pointer">
                  {t(lang, 'saveChanges')}
                </button>
                <button type="button" onClick={() => { onLogout(); setAccountOpen(false); }} className="text-xs font-medium text-red-700 hover:underline cursor-pointer">
                  {t(lang, 'signOut')}
                </button>
              </div>
            </form>

            <div className="border-t border-slate-200 pt-4 space-y-2">
              <h3 className="text-xs font-semibold text-slate-900">{t(lang, 'orderHistory')}</h3>
              {myOrders.length === 0 ? (
                <p className="text-xs text-slate-500">No orders linked to this account yet.</p>
              ) : (
                myOrders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between py-2 border-b border-slate-100 text-xs">
                    <div>
                      <p className="font-mono font-semibold text-slate-900">{o.orderNumber}</p>
                      <p className="text-slate-500">{formatDhakaDate(o.createdAt)} · {o.status}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums">{formatBDT(o.grandTotal)}</span>
                      <button type="button" onClick={() => setInvoiceOrder(o)} className="text-emerald-700 hover:underline cursor-pointer">
                        Invoice
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>

      <InvoiceModal order={invoiceOrder} settings={settings} onClose={() => setInvoiceOrder(null)} />
    </div>
  );
};
