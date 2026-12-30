import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  formatBDT,
  formatDhakaDateTime,
  PaymentMethod,
  ProductRecord,
  PurchaseRecord,
  StockMovementRecord,
  SupplierRecord,
} from '../../../shared/types.ts';
import { apiRequest } from '../../lib/api.ts';
import { Modal } from '../CommonUI.tsx';

interface Props {
  notify: (type: 'success' | 'error' | 'info', msg: string) => void;
  onMutated: () => void;
}

export const InventoryModule: React.FC<Props> = ({ notify, onMutated }) => {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [movements, setMovements] = useState<StockMovementRecord[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [tab, setTab] = useState<'movements' | 'purchases' | 'suppliers'>('movements');

  const [adjOpen, setAdjOpen] = useState(false);
  const [adjVariantId, setAdjVariantId] = useState('');
  const [adjDir, setAdjDir] = useState<'in' | 'out'>('in');
  const [adjQty, setAdjQty] = useState('5');
  const [adjNote, setAdjNote] = useState('');

  const [poOpen, setPoOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poVariantId, setPoVariantId] = useState('');
  const [poQty, setPoQty] = useState('10');
  const [poCost, setPoCost] = useState('1500');
  const [poPaid, setPoPaid] = useState('0');
  const [poMethod, setPoMethod] = useState<PaymentMethod>(PaymentMethod.BANK_TRANSFER);

  const [supOpen, setSupOpen] = useState(false);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');

  const allVariants = products.flatMap((p) =>
    p.variants.map((v) => ({ ...v, productName: p.nameEn })),
  );

  const load = async () => {
    try {
      const res = await apiRequest<{
        products: ProductRecord[];
        suppliers: SupplierRecord[];
        stockMovements: StockMovementRecord[];
        purchases: PurchaseRecord[];
      }>('/api/admin/inventory');
      setProducts(res.products || []);
      setSuppliers(res.suppliers || []);
      setMovements(res.stockMovements || []);
      setPurchases(res.purchases || []);
      const firstVar = res.products?.[0]?.variants?.[0]?.id;
      if (!adjVariantId && firstVar) setAdjVariantId(firstVar);
      if (!poVariantId && firstVar) setPoVariantId(firstVar);
      if (!poSupplierId && res.suppliers?.[0]) setPoSupplierId(res.suppliers[0].id);
    } catch (err: any) {
      notify('error', err?.message || 'Could not load inventory.');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          variantId: adjVariantId,
          direction: adjDir,
          quantity: Number(adjQty),
          note: adjNote,
        }),
      });
      notify('success', 'Stock adjusted & accounting updated.');
      setAdjOpen(false);
      setAdjNote('');
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Adjustment failed.');
    }
  };

  const handlePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: poSupplierId,
          variantId: poVariantId,
          quantity: Number(poQty),
          unitCost: Number(poCost),
          paidAmount: Number(poPaid),
          paymentMethod: poMethod,
        }),
      });
      notify('success', 'Purchase order received & journal entry posted.');
      setPoOpen(false);
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Purchase entry failed.');
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          name: supName,
          contactPerson: supContact,
          phone: supPhone,
          address: supAddress,
        }),
      });
      notify('success', 'Supplier added.');
      setSupOpen(false);
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupAddress('');
      await load();
    } catch (err: any) {
      notify('error', err?.message || 'Could not add supplier.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(['movements', 'purchases', 'suppliers'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                tab === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              {k === 'movements' ? 'Stock Movements' : k}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setAdjOpen(true)} className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer">
            Stock Adjustment
          </button>
          <button type="button" onClick={() => setPoOpen(true)} className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            New Purchase
          </button>
          <button type="button" onClick={() => setSupOpen(true)} className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer">
            Add Supplier
          </button>
        </div>
      </div>

      {tab === 'movements' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Item / SKU</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium text-right">Qty Δ</th>
                <th className="px-4 py-3 font-medium text-right">Reserved Δ</th>
                <th className="px-4 py-3 font-medium text-right">Balance</th>
                <th className="px-4 py-3 font-medium">Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movements.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 text-slate-500 font-mono whitespace-nowrap">{formatDhakaDateTime(m.createdAt)}</td>
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-slate-900">{m.productName}</p>
                    <p className="font-mono text-slate-500">{m.sku} · {m.warehouse}</p>
                  </td>
                  <td className="px-4 py-2.5 text-slate-800">{m.type}</td>
                  <td className={`px-4 py-2.5 text-right font-mono tabular-nums font-medium ${m.quantityDelta > 0 ? 'text-emerald-700' : m.quantityDelta < 0 ? 'text-red-700' : 'text-slate-400'}`}>
                    {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                    {m.reservedDelta > 0 ? `+${m.reservedDelta}` : m.reservedDelta}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">{m.balanceAfter}</td>
                  <td className="px-4 py-2.5 text-slate-600 font-mono">{m.referenceId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'purchases' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">PO Number</th>
                <th className="px-4 py-3 font-medium">Supplier</th>
                <th className="px-4 py-3 font-medium">Items</th>
                <th className="px-4 py-3 font-medium text-right">Total</th>
                <th className="px-4 py-3 font-medium text-right">Paid</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {purchases.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No purchase orders recorded yet.</td></tr>
              ) : (
                purchases.map((po) => (
                  <tr key={po.id}>
                    <td className="px-4 py-3 font-mono font-semibold">{po.purchaseNumber}</td>
                    <td className="px-4 py-3">{po.supplierName}</td>
                    <td className="px-4 py-3">{po.items.map((i) => `${i.sku} × ${i.quantity}`).join(', ')}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatBDT(po.totalAmount)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">{formatBDT(po.paidAmount)}</td>
                    <td className="px-4 py-3 font-medium">{po.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">Supplier</th>
                <th className="px-4 py-3 font-medium">Contact</th>
                <th className="px-4 py-3 font-medium">Address</th>
                <th className="px-4 py-3 font-medium text-right">Payable Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">{s.name}</td>
                  <td className="px-4 py-3">{s.contactPerson} · <span className="font-mono text-slate-500">{s.phone}</span></td>
                  <td className="px-4 py-3 text-slate-600">{s.address}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-700">{formatBDT(s.payableBalance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={adjOpen} onClose={() => setAdjOpen(false)} title="Stock Adjustment" size="sm">
        <form onSubmit={handleAdjust} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Product Variant</label>
            <select value={adjVariantId} onChange={(e) => setAdjVariantId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
              {allVariants.map((v) => <option key={v.id} value={v.id}>{v.productName} — {v.sku} (Stock: {v.stockQty})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select value={adjDir} onChange={(e) => setAdjDir(e.target.value as 'in' | 'out')} className="px-3 py-2 border border-slate-300 bg-white">
              <option value="in">Increase (+)</option>
              <option value="out">Decrease (-)</option>
            </select>
            <input required type="number" min="1" value={adjQty} onChange={(e) => setAdjQty(e.target.value)} className="px-3 py-2 border border-slate-300 font-mono" />
          </div>
          <input required value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="Reason (physical audit, damaged item, etc.)" className="w-full px-3 py-2 border border-slate-300" />
          <button type="submit" className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 cursor-pointer">Apply Adjustment</button>
        </form>
      </Modal>

      <Modal open={poOpen} onClose={() => setPoOpen(false)} title="Record Purchase Entry" size="sm">
        <form onSubmit={handlePurchase} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Supplier</label>
            <select value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Item Variant</label>
            <select value={poVariantId} onChange={(e) => setPoVariantId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
              {allVariants.map((v) => <option key={v.id} value={v.id}>{v.productName} ({v.sku})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Qty</label>
              <input required type="number" min="1" value={poQty} onChange={(e) => setPoQty(e.target.value)} className="w-full px-3 py-2 border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Unit Cost (৳)</label>
              <input required type="number" min="1" value={poCost} onChange={(e) => setPoCost(e.target.value)} className="w-full px-3 py-2 border border-slate-300 font-mono" />
            </div>
          </div>
          <p className="text-slate-600">Total Cost: <strong className="font-mono text-slate-900">{formatBDT(Number(poQty) * Number(poCost))}</strong></p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Paid Now (৳)</label>
              <input required type="number" min="0" value={poPaid} onChange={(e) => setPoPaid(e.target.value)} className="w-full px-3 py-2 border border-slate-300 font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Method</label>
              <select value={poMethod} onChange={(e) => setPoMethod(e.target.value as PaymentMethod)} className="w-full px-3 py-2 border border-slate-300 bg-white">
                <option value={PaymentMethod.BANK_TRANSFER}>Bank Transfer</option>
                <option value={PaymentMethod.CASH}>Cash</option>
                <option value={PaymentMethod.BKASH}>bKash</option>
              </select>
            </div>
          </div>
          <button type="submit" className="w-full py-2.5 text-sm font-medium text-white bg-emerald-700 cursor-pointer">Receive Stock & Post Entry</button>
        </form>
      </Modal>

      <Modal open={supOpen} onClose={() => setSupOpen(false)} title="Add Supplier" size="sm">
        <form onSubmit={handleCreateSupplier} className="space-y-3 text-xs">
          <input required value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Supplier name" className="w-full px-3 py-2 border border-slate-300" />
          <input required value={supContact} onChange={(e) => setSupContact(e.target.value)} placeholder="Contact person" className="w-full px-3 py-2 border border-slate-300" />
          <input required value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="BD phone (017XXXXXXXX)" className="w-full px-3 py-2 border border-slate-300 font-mono" />
          <input required value={supAddress} onChange={(e) => setSupAddress(e.target.value)} placeholder="Address" className="w-full px-3 py-2 border border-slate-300" />
          <button type="submit" className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 cursor-pointer">Save Supplier</button>
        </form>
      </Modal>
    </div>
  );
};
