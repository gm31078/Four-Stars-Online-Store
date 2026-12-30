import React from 'react';
import { Download, Printer } from 'lucide-react';
import { formatDhakaDate } from '../../../shared/types.ts';
import { apiRequest } from '../../lib/api.ts';
import { exportRowsToCsv } from '../../lib/export.ts';

interface Props {
  notify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const ReportsModule: React.FC<Props> = ({ notify }) => {
  const exportOrders = async () => {
    try {
      const res = await apiRequest('/api/admin/orders');
      exportRowsToCsv(
        'four-stars-orders',
        ['Order Number', 'Date', 'Customer', 'Phone', 'Payment Method', 'Payment Status', 'Order Status', 'Subtotal', 'Discount', 'VAT', 'Delivery', 'Grand Total', 'Paid'],
        res.orders.map((o: any) => [
          o.orderNumber, formatDhakaDate(o.createdAt), o.customerName, o.customerPhone,
          o.paymentMethod, o.paymentStatus, o.status, o.subtotal, o.discountTotal,
          o.taxTotal, o.deliveryFee, o.grandTotal, o.paidAmount,
        ]),
      );
      notify('success', 'Orders CSV exported.');
    } catch (err: any) {
      notify('error', err?.message || 'Export failed.');
    }
  };

  const exportProducts = async () => {
    try {
      const res = await apiRequest('/api/admin/products');
      exportRowsToCsv(
        'four-stars-products',
        ['SKU', 'Barcode', 'Name (EN)', 'Name (BN)', 'Cost (BDT)', 'Price (BDT)', 'Discount %', 'VAT %', 'Active'],
        res.products.map((p: any) => [p.sku, p.barcode, p.nameEn, p.nameBn, p.purchasePrice, p.sellingPrice, p.discountPercent, p.taxPercent, p.active ? 'Yes' : 'No']),
      );
      notify('success', 'Products CSV exported.');
    } catch (err: any) {
      notify('error', err?.message || 'Export failed.');
    }
  };

  const exportInventory = async () => {
    try {
      const res = await apiRequest('/api/admin/inventory');
      exportRowsToCsv(
        'four-stars-stock-movements',
        ['Date', 'Product', 'SKU', 'Warehouse', 'Movement Type', 'Qty Delta', 'Reserved Delta', 'Balance After', 'Reference'],
        res.stockMovements.map((m: any) => [
          formatDhakaDate(m.createdAt), m.productName, m.sku, m.warehouse,
          m.type, m.quantityDelta, m.reservedDelta, m.balanceAfter, m.referenceId,
        ]),
      );
      notify('success', 'Inventory movement report exported.');
    } catch (err: any) {
      notify('error', err?.message || 'Export failed.');
    }
  };

  const exportTrialBalance = async () => {
    try {
      const res = await apiRequest('/api/admin/accounting');
      exportRowsToCsv(
        'four-stars-trial-balance',
        ['Account Code', 'Account Name', 'Type', 'Debit Total', 'Credit Total', 'Trial Debit', 'Trial Credit'],
        res.statements.trialBalance.rows.map((r: any) => [
          r.code, r.nameEn, r.type, r.debitTotal, r.creditTotal, r.trialDebit, r.trialCredit,
        ]),
      );
      notify('success', 'Trial Balance CSV exported.');
    } catch (err: any) {
      notify('error', err?.message || 'Export failed.');
    }
  };

  const exportCustomers = async () => {
    try {
      const res = await apiRequest('/api/admin/customers');
      exportRowsToCsv(
        'four-stars-customers',
        ['Name', 'Phone', 'Email', 'Division', 'District', 'Thana', 'Orders', 'Total Spent', 'Receivable Balance'],
        res.customers.map((c: any) => [
          c.name, c.phone, c.email || '', c.division, c.district, c.thana, c.totalOrders, c.totalSpent, c.receivableBalance,
        ]),
      );
      notify('success', 'Customers CSV exported.');
    } catch (err: any) {
      notify('error', err?.message || 'Export failed.');
    }
  };

  const cards = [
    { title: 'Sales & Orders Report', desc: 'Complete order list with VAT, delivery fees, payment status, and COD tracking.', onExport: exportOrders },
    { title: 'Product Catalog Report', desc: 'SKU, barcode, purchase cost, selling price, discounts, and active statuses.', onExport: exportProducts },
    { title: 'Inventory Movement Ledger', desc: 'Auditable stock adjustments, purchases, reservations, deductions, and returns.', onExport: exportInventory },
    { title: 'Trial Balance & Financial CSV', desc: 'Double-entry account balances for accounting review and tax filings.', onExport: exportTrialBalance },
    { title: 'Customer Directory & Receivables', desc: 'Bangladesh addresses, order history totals, and outstanding COD balances.', onExport: exportCustomers },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-600">All CSV exports include UTF-8 BOM for accurate Bengali script rendering in Excel.</p>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer no-print"
        >
          <Printer className="w-3.5 h-3.5" /> Print Page / Save PDF
        </button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {cards.map((c) => (
          <div key={c.title} className="bg-white border border-slate-200 p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 font-display">{c.title}</h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{c.desc}</p>
            </div>
            <button
              type="button"
              onClick={c.onExport}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
