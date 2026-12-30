import React, { useEffect, useState } from 'react';
import { Banknote, Printer, RotateCcw, Search } from 'lucide-react';
import {
  formatBDT,
  formatDhakaDate,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  StoreSettings,
} from '../../../shared/types.ts';
import { apiRequest } from '../../lib/api.ts';
import { Modal, OrderStatusLabel, PaymentStatusLabel } from '../CommonUI.tsx';
import { InvoiceModal } from '../InvoiceModal.tsx';

interface Props {
  settings: Partial<StoreSettings>;
  notify: (type: 'success' | 'error' | 'info', msg: string) => void;
  onMutated: () => void;
}

export const OrdersModule: React.FC<Props> = ({ settings, notify, onMutated }) => {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const [invoiceOrder, setInvoiceOrder] = useState<OrderRecord | null>(null);
  const [payOrder, setPayOrder] = useState<OrderRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>(PaymentMethod.COD);
  const [payRef, setPayRef] = useState('');

  const [returnOrder, setReturnOrder] = useState<OrderRecord | null>(null);
  const [retVariantId, setRetVariantId] = useState('');
  const [retQty, setRetQty] = useState(1);
  const [retRestock, setRetRestock] = useState(true);
  const [retMethod, setRetMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [retReason, setRetReason] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status: statusFilter });
      if (q.trim()) params.set('q', q.trim());
      const res = await apiRequest<{ orders: OrderRecord[] }>(`/api/admin/orders?${params.toString()}`);
      setOrders(res.orders || []);
    } catch (err: any) {
      notify('error', err?.message || 'Failed to load orders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify('success', `Order updated to ${status}.`);
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Status update failed.');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payOrder) return;
    try {
      await apiRequest(`/api/admin/orders/${payOrder.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          method: payMethod,
          transactionRef: payRef.trim() || undefined,
        }),
      });
      notify('success', 'Payment posted to accounting ledger.');
      setPayOrder(null);
      setPayRef('');
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Failed to record payment.');
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnOrder || !retVariantId) return;
    try {
      await apiRequest(`/api/admin/orders/${returnOrder.id}/returns`, {
        method: 'POST',
        body: JSON.stringify({
          items: [{ variantId: retVariantId, quantity: Number(retQty), restock: retRestock }],
          refundMethod: retMethod,
          reason: retReason,
        }),
      });
      notify('success', 'Return processed and journal entry posted.');
      setReturnOrder(null);
      setRetReason('');
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Return failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {['all', ...Object.values(OrderStatus)].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                statusFilter === st ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {st === 'all' ? 'All Orders' : st}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Search order #, name, phone"
            className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 w-56"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500 bg-slate-50">
              <th className="px-4 py-3 font-medium">Order / Date</th>
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Method / Stock</th>
              <th className="px-4 py-3 font-medium text-right">Total</th>
              <th className="px-4 py-3 font-medium text-right">Paid</th>
              <th className="px-4 py-3 font-medium">Payment</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">Loading orders...</td></tr>
            ) : orders.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No orders match this filter.</td></tr>
            ) : (
              orders.map((o) => {
                const due = Math.max(0, o.grandTotal - o.paidAmount - o.refundedAmount);
                return (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-slate-900">{o.orderNumber}</p>
                      <p className="text-slate-500">{formatDhakaDate(o.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{o.customerName}</p>
                      <p className="text-slate-500 font-mono">{o.customerPhone}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-800">{o.paymentMethod}</p>
                      <p className="text-slate-500">{o.stockState}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium tabular-nums">{formatBDT(o.grandTotal)}</td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">{formatBDT(o.paidAmount)}</td>
                    <td className="px-4 py-3"><PaymentStatusLabel status={o.paymentStatus} /></td>
                    <td className="px-4 py-3">
                      {o.status === OrderStatus.CANCELLED ? (
                        <OrderStatusLabel status={o.status} />
                      ) : (
                        <select
                          value={o.status}
                          onChange={(e) => handleStatusChange(o.id, e.target.value as OrderStatus)}
                          className="text-xs border border-slate-300 bg-white px-2 py-1"
                        >
                          {Object.values(OrderStatus).map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {due > 0.01 && o.status !== OrderStatus.CANCELLED && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayOrder(o);
                              setPayAmount(String(due));
                              setPayMethod(o.paymentMethod);
                            }}
                            title="Record Payment"
                            className="p-1.5 text-emerald-700 border border-slate-200 hover:bg-emerald-50 cursor-pointer"
                          >
                            <Banknote className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {o.stockState !== 'Reserved' && o.status !== OrderStatus.CANCELLED && (
                          <button
                            type="button"
                            onClick={() => {
                              setReturnOrder(o);
                              setRetVariantId(o.items[0]?.variantId || '');
                              setRetQty(1);
                              setRetMethod(o.paymentMethod === PaymentMethod.COD ? PaymentMethod.CASH : o.paymentMethod);
                            }}
                            title="Process Return / Refund"
                            className="p-1.5 text-amber-700 border border-slate-200 hover:bg-amber-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setInvoiceOrder(o)}
                          title="Print Invoice"
                          className="p-1.5 text-slate-700 border border-slate-200 hover:bg-slate-100 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Collect Payment Modal */}
      <Modal open={Boolean(payOrder)} onClose={() => setPayOrder(null)} title={`Collect Payment · ${payOrder?.orderNumber || ''}`} size="sm">
        {payOrder && (
          <form onSubmit={handleRecordPayment} className="space-y-4 text-xs">
            <p className="text-slate-600">
              Unpaid Balance Due: <strong className="font-mono text-slate-900">{formatBDT(payOrder.grandTotal - payOrder.paidAmount - payOrder.refundedAmount)}</strong>
            </p>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Amount (BDT)</label>
              <input required type="number" step="0.01" min="1" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full px-3 py-2 border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Collection Method</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className="w-full px-3 py-2 border border-slate-300 bg-white">
                {Object.values(PaymentMethod).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Transaction Ref (prevents duplicates)</label>
              <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="e.g. BK8291XJ / Bank Ref" className="w-full px-3 py-2 border border-slate-300 font-mono" />
            </div>
            <button type="submit" className="w-full py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer">
              Post Payment to Ledger
            </button>
          </form>
        )}
      </Modal>

      {/* Partial/Full Return Modal */}
      <Modal open={Boolean(returnOrder)} onClose={() => setReturnOrder(null)} title={`Process Return · ${returnOrder?.orderNumber || ''}`} size="sm">
        {returnOrder && (
          <form onSubmit={handleReturnSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Item to Return</label>
              <select value={retVariantId} onChange={(e) => setRetVariantId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
                {returnOrder.items.map((it) => (
                  <option key={it.variantId} value={it.variantId}>
                    {it.productNameEn} ({it.sku}) — max {it.quantity - it.returnedQty}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Quantity</label>
                <input required type="number" min="1" value={retQty} onChange={(e) => setRetQty(Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 font-mono" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Refund Method</label>
                <select value={retMethod} onChange={(e) => setRetMethod(e.target.value as PaymentMethod)} className="w-full px-3 py-2 border border-slate-300 bg-white">
                  {Object.values(PaymentMethod).map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
              <input type="checkbox" checked={retRestock} onChange={(e) => setRetRestock(e.target.checked)} />
              <span>Restock item back into sellable inventory</span>
            </label>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Return Reason</label>
              <input required value={retReason} onChange={(e) => setRetReason(e.target.value)} placeholder="Size exchange / damaged packaging" className="w-full px-3 py-2 border border-slate-300" />
            </div>
            <button type="submit" className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 cursor-pointer">
              Confirm Return & Post Entry
            </button>
          </form>
        )}
      </Modal>

      <InvoiceModal order={invoiceOrder} settings={settings} onClose={() => setInvoiceOrder(null)} />
    </div>
  );
};
