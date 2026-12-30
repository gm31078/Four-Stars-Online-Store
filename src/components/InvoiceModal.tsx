import React from 'react';
import { Printer, X } from 'lucide-react';
import {
  formatBDT,
  formatDhakaDateTime,
  OrderRecord,
  StoreSettings,
} from '../../shared/types.ts';

export const InvoiceModal: React.FC<{
  order: OrderRecord | null;
  settings: Partial<StoreSettings>;
  onClose: () => void;
}> = ({ order, settings, onClose }) => {
  if (!order) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6 overflow-y-auto" onClick={onClose}>
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 max-h-[92vh] flex flex-col print-container"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 no-print">
          <h2 className="text-base font-semibold text-slate-900 font-display">Invoice · {order.orderNumber}</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-8 overflow-y-auto space-y-6 text-slate-900">
          <div className="flex flex-wrap justify-between gap-4 border-b border-slate-200 pb-6">
            <div>
              <h1 className="text-2xl font-bold tracking-tight font-display">
                {settings.companyNameEn || 'Four Stars Online Store'}
              </h1>
              <p className="text-sm text-slate-600">{settings.companyNameBn || 'ফোর স্টারস অনলাইন স্টোর'}</p>
              <p className="mt-2 text-xs text-slate-500 max-w-xs">{settings.address}</p>
              <p className="text-xs text-slate-500">
                Phone: {settings.phone} · Email: {settings.email}
              </p>
              {settings.binNumber && (
                <p className="text-xs text-slate-500 font-mono">BIN: {settings.binNumber}</p>
              )}
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Tax Invoice / Receipt</p>
              <p className="text-lg font-mono font-semibold text-slate-900">{order.orderNumber}</p>
              <p className="mt-1 text-xs text-slate-600">Date: {formatDhakaDateTime(order.createdAt)}</p>
              <p className="text-xs text-slate-600">Status: {order.status}</p>
              <p className="text-xs text-slate-600">Payment: {order.paymentMethod} ({order.paymentStatus})</p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-6 text-xs">
            <div>
              <p className="font-semibold text-slate-900 mb-1">Billed & Shipped To</p>
              <p className="text-slate-800 font-medium">{order.customerName}</p>
              <p className="text-slate-600 font-mono">{order.customerPhone}</p>
              <p className="text-slate-600 mt-1">
                {order.shippingAddress.addressLine}
                <br />
                {order.shippingAddress.thana}, {order.shippingAddress.district}, {order.shippingAddress.division}
                {order.shippingAddress.postalCode ? ` - ${order.shippingAddress.postalCode}` : ''}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="font-semibold text-slate-900 mb-1">Payment Summary</p>
              <p className="text-slate-600 tabular-nums">Grand Total: {formatBDT(order.grandTotal)}</p>
              <p className="text-emerald-700 font-medium tabular-nums">Paid: {formatBDT(order.paidAmount)}</p>
              {order.refundedAmount > 0 && (
                <p className="text-red-700 tabular-nums">Refunded: {formatBDT(order.refundedAmount)}</p>
              )}
              <p className="text-slate-900 font-semibold tabular-nums mt-1">
                Balance Due: {formatBDT(Math.max(0, order.grandTotal - order.paidAmount - order.refundedAmount))}
              </p>
            </div>
          </div>

          <table className="w-full text-xs border-t border-b border-slate-200">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-2.5 font-medium">Item / SKU</th>
                <th className="py-2.5 font-medium text-right">Qty</th>
                <th className="py-2.5 font-medium text-right">Unit Price</th>
                <th className="py-2.5 font-medium text-right">Disc.</th>
                <th className="py-2.5 font-medium text-right">VAT</th>
                <th className="py-2.5 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.items.map((item) => (
                <tr key={item.variantId}>
                  <td className="py-2.5">
                    <p className="font-medium text-slate-900">{item.productNameEn}</p>
                    <p className="text-slate-500 font-mono">
                      {item.sku} · {item.size} · {item.color}
                    </p>
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{item.quantity}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{formatBDT(item.unitPrice)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{formatBDT(item.discountAmount)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{formatBDT(item.taxAmount)}</td>
                  <td className="py-2.5 text-right font-mono font-medium tabular-nums">{formatBDT(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-end">
            <div className="w-64 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatBDT(order.subtotal)}</span>
              </div>
              {order.discountTotal > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">-{formatBDT(order.discountTotal)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>VAT</span>
                <span className="font-mono tabular-nums">{formatBDT(order.taxTotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Delivery Fee</span>
                <span className="font-mono tabular-nums">{formatBDT(order.deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-slate-900 pt-2 border-t border-slate-200">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">{formatBDT(order.grandTotal)}</span>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 pt-4 border-t border-slate-100">
            {settings.invoiceFooter || 'Thank you for shopping with Four Stars Online Store.'}
          </p>
        </div>
      </div>
    </div>
  );
};
