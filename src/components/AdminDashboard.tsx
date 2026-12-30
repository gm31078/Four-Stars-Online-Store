import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Box,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingCart,
  Store,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatBDT,
  formatDhakaDate,
  Language,
  PublicUser,
  StoreSettings,
} from '../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { OrderStatusLabel } from './CommonUI.tsx';
import { AccountingModule } from './admin/AccountingModule.tsx';
import { InventoryModule } from './admin/InventoryModule.tsx';
import { OrdersModule } from './admin/OrdersModule.tsx';
import { ProductsModule } from './admin/ProductsModule.tsx';
import { ReportsModule } from './admin/ReportsModule.tsx';
import { SettingsModule, UsersRolesModule } from './admin/UsersSettingsModule.tsx';

type AdminView =
  | 'overview'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'accounting'
  | 'reports'
  | 'users'
  | 'settings';

interface Props {
  lang: Language;
  onLangChange: (l: Language) => void;
  user: PublicUser;
  onBackToStore: () => void;
  onLogout: () => void;
  notify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const AdminDashboard: React.FC<Props> = ({
  lang,
  onLangChange,
  user,
  onBackToStore,
  onLogout,
  notify,
}) => {
  const [view, setView] = useState<AdminView>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [range, setRange] = useState<'today' | '7d' | '30d' | '365d' | 'all'>('30d');
  const [dash, setDash] = useState<any>(null);
  const [settings, setSettings] = useState<Partial<StoreSettings>>({});
  const [refreshTick, setRefreshTick] = useState(0);

  const loadDashboard = async () => {
    try {
      const [d, s] = await Promise.all([
        apiRequest(`/api/admin/dashboard?range=${range}`),
        apiRequest<{ settings: StoreSettings }>('/api/admin/settings'),
      ]);
      setDash(d);
      setSettings(s.settings || {});
    } catch (err: any) {
      notify('error', err?.message || 'Failed to load dashboard.');
    }
  };

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, refreshTick]);

  const navItems: Array<{ id: AdminView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: t(lang, 'dashboard'), icon: LayoutDashboard },
    { id: 'orders', label: t(lang, 'orders'), icon: ShoppingCart },
    { id: 'products', label: t(lang, 'products'), icon: Package },
    { id: 'inventory', label: t(lang, 'inventory'), icon: Box },
    { id: 'accounting', label: t(lang, 'accounting'), icon: BookOpen },
    { id: 'reports', label: t(lang, 'reports'), icon: BarChart3 },
    { id: 'users', label: t(lang, 'usersRoles'), icon: Users },
    { id: 'settings', label: t(lang, 'settings'), icon: Settings },
  ];

  const activeLabel = navItems.find((n) => n.id === view)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Desktop Fixed Sidebar / Mobile Drawer */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-60 bg-slate-950 text-slate-200 flex flex-col transition-transform duration-200 shrink-0 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <span className="text-base font-bold tracking-tight text-white font-display">Four Stars ERP</span>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active ? 'bg-emerald-700 text-white' : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2 text-xs">
          <div className="pb-2 border-b border-slate-800">
            <p className="font-semibold text-white truncate">{user.name}</p>
            <p className="text-slate-400 truncate">{user.role}</p>
          </div>
          <button
            type="button"
            onClick={onBackToStore}
            className="w-full flex items-center gap-2 py-2 text-slate-300 hover:text-white cursor-pointer"
          >
            <Store className="w-3.5 h-3.5" />
            <span>{t(lang, 'backToStore')}</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2 py-2 text-slate-400 hover:text-red-400 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t(lang, 'signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-700"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Four Stars</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 font-display truncate">{activeLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center border border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => onLangChange('en')}
                className={`px-2 py-1 text-[11px] font-medium cursor-pointer ${lang === 'en' ? 'bg-white text-slate-900' : 'text-slate-500'}`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onLangChange('bn')}
                className={`px-2 py-1 text-[11px] font-medium cursor-pointer ${lang === 'bn' ? 'bg-white text-slate-900' : 'text-slate-500'}`}
              >
                বাংলা
              </button>
            </div>
            <button
              type="button"
              onClick={onBackToStore}
              className="hidden sm:inline-flex px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              {t(lang, 'backToStore')}
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl w-full mx-auto">
          {view === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Currency: BDT (৳) · Timezone: Asia/Dhaka · Date: DD-MM-YYYY
                </p>
                <div className="flex items-center border border-slate-200 bg-white p-0.5 text-xs">
                  {([
                    ['today', 'Today'],
                    ['7d', '7 Days'],
                    ['30d', '30 Days'],
                    ['365d', 'Year'],
                    ['all', 'All'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRange(key)}
                      className={`px-3 py-1 font-medium cursor-pointer whitespace-nowrap ${
                        range === key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {!dash ? (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
                  {[1, 2, 3, 4].map((i) => <div key={i} className="h-24 bg-white border border-slate-200" />)}
                </div>
              ) : (
                <>
                  {/* Primary KPI Grid */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { label: 'Total Sales (Period)', val: formatBDT(dash.kpis.totalSales), sub: `Today: ${formatBDT(dash.kpis.todaySales)}` },
                      { label: 'Net Profit', val: formatBDT(dash.kpis.netProfit), sub: `Expenses: ${formatBDT(dash.kpis.totalExpenses)}` },
                      { label: 'Liquid Cash & Bank', val: formatBDT(dash.kpis.totalLiquid), sub: `Cash ${formatBDT(dash.kpis.cashBalance)} · Bank ${formatBDT(dash.kpis.bankBalance)}` },
                      { label: 'Receivables (COD/Due)', val: formatBDT(dash.kpis.outstandingReceivables), sub: `Payables: ${formatBDT(dash.kpis.outstandingPayables)}` },
                      { label: 'Total Orders', val: String(dash.kpis.totalOrders), sub: `Pending: ${dash.kpis.pendingOrders} · Delivered: ${dash.kpis.deliveredOrders}` },
                      { label: 'MFS Wallet (bKash/Nagad)', val: formatBDT(dash.kpis.mfsBalance), sub: 'Verified collections only' },
                      { label: 'Inventory Valuation', val: formatBDT(dash.kpis.inventoryValue), sub: `${dash.kpis.totalProducts} active products` },
                      { label: 'Low-Stock Alerts', val: String(dash.kpis.lowStockCount), sub: 'Variants at or below threshold', alert: dash.kpis.lowStockCount > 0 },
                    ].map((kpi) => (
                      <div key={kpi.label} className="bg-white border border-slate-200 p-4">
                        <p className="text-xs text-slate-500">{kpi.label}</p>
                        <p className={`mt-1.5 text-xl font-mono font-semibold tabular-nums ${kpi.alert ? 'text-amber-700' : 'text-slate-900'}`}>
                          {kpi.val}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500 truncate">{kpi.sub}</p>
                      </div>
                    ))}
                  </div>

                  {/* Sales vs Collections vs Expenses Chart */}
                  <div className="bg-white border border-slate-200 p-5">
                    <h2 className="text-sm font-semibold text-slate-900 font-display mb-4">
                      14-Day Sales, Verified Cash Collections & Expenses (BDT)
                    </h2>
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={dash.chartSeries} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                          <Tooltip
                            formatter={(val: any) => formatBDT(Number(val))}
                            contentStyle={{ fontSize: '12px', borderRadius: '0px', borderColor: '#CBD5E1' }}
                          />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Bar dataKey="sales" name="Orders / Sales" fill="#0F172A" />
                          <Bar dataKey="collections" name="Collected Cash" fill="#047857" />
                          <Bar dataKey="expenses" name="Expenses" fill="#B45309" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Recent Orders & Low Stock Split */}
                  <div className="grid lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 bg-white border border-slate-200">
                      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-sm font-semibold font-display text-slate-900">Recent Orders</h3>
                        <button type="button" onClick={() => setView('orders')} className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer">
                          Manage All
                        </button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <tbody className="divide-y divide-slate-100">
                            {dash.recentOrders.map((o: any) => (
                              <tr key={o.id} className="hover:bg-slate-50/70">
                                <td className="px-5 py-3 font-mono font-semibold text-slate-900">{o.orderNumber}</td>
                                <td className="px-5 py-3 text-slate-700">{o.customerName}</td>
                                <td className="px-5 py-3"><OrderStatusLabel status={o.status} /></td>
                                <td className="px-5 py-3 text-right font-mono tabular-nums">{formatBDT(o.grandTotal)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="lg:col-span-5 bg-white border border-slate-200">
                      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-sm font-semibold font-display text-slate-900">Low-Stock Alerts</h3>
                        <button type="button" onClick={() => setView('inventory')} className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer">
                          Restock
                        </button>
                      </div>
                      <div className="divide-y divide-slate-100 text-xs">
                        {dash.lowStockItems.length === 0 ? (
                          <p className="px-5 py-6 text-slate-500">All variants are above their reorder threshold.</p>
                        ) : (
                          dash.lowStockItems.map((it: any) => (
                            <div key={it.variantId} className="px-5 py-3 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-medium text-slate-900 truncate">{it.productName}</p>
                                <p className="font-mono text-slate-500">{it.sku} · {it.size}</p>
                              </div>
                              <span className="font-mono font-semibold text-amber-700 whitespace-nowrap tabular-nums">
                                {it.available} left
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Audit Activity */}
                  <div className="bg-white border border-slate-200 p-5">
                    <div className="flex items-center gap-2 mb-3">
                      <FileText className="w-4 h-4 text-slate-500" />
                      <h3 className="text-sm font-semibold font-display text-slate-900">Recent Audit Activity</h3>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {dash.recentActivity.slice(0, 5).map((act: any) => (
                        <div key={act.id} className="py-2 flex flex-wrap justify-between gap-2">
                          <span>
                            <strong className="font-mono text-slate-800">{act.action}</strong> — {act.details}
                          </span>
                          <span className="text-slate-400 font-mono">{formatDhakaDate(act.createdAt)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {view === 'orders' && (
            <OrdersModule settings={settings} notify={notify} onMutated={() => setRefreshTick((n) => n + 1)} />
          )}
          {view === 'products' && (
            <ProductsModule notify={notify} onMutated={() => setRefreshTick((n) => n + 1)} />
          )}
          {view === 'inventory' && (
            <InventoryModule notify={notify} onMutated={() => setRefreshTick((n) => n + 1)} />
          )}
          {view === 'accounting' && (
            <AccountingModule notify={notify} onMutated={() => setRefreshTick((n) => n + 1)} />
          )}
          {view === 'reports' && <ReportsModule notify={notify} />}
          {view === 'users' && <UsersRolesModule notify={notify} />}
          {view === 'settings' && (
            <SettingsModule settings={settings} onSaved={setSettings} notify={notify} />
          )}
        </main>
      </div>
    </div>
  );
};
