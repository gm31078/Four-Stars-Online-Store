import React, { useEffect, useState } from 'react';
import { Archive, Plus } from 'lucide-react';
import { CategoryRecord, formatBDT, ProductRecord, SupplierRecord } from '../../../shared/types.ts';
import { apiRequest } from '../../lib/api.ts';
import { Modal } from '../CommonUI.tsx';

interface Props {
  notify: (type: 'success' | 'error' | 'info', msg: string) => void;
  onMutated: () => void;
}

export const ProductsModule: React.FC<Props> = ({ notify, onMutated }) => {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [openCreate, setOpenCreate] = useState(false);

  const [sku, setSku] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameBn, setNameBn] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('1000');
  const [sellingPrice, setSellingPrice] = useState('1900');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [taxPercent, setTaxPercent] = useState('5');
  const [stockQty, setStockQty] = useState('10');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [size, setSize] = useState('Standard');
  const [color, setColor] = useState('Default');

  const load = async () => {
    try {
      const res = await apiRequest<{ products: ProductRecord[]; categories: CategoryRecord[]; suppliers: SupplierRecord[] }>('/api/admin/products');
      setProducts(res.products || []);
      setCategories(res.categories || []);
      setSuppliers(res.suppliers || []);
      if (!categoryId && res.categories?.[0]) setCategoryId(res.categories[0].id);
      if (!supplierId && res.suppliers?.[0]) setSupplierId(res.suppliers[0].id);
    } catch (err: any) {
      notify('error', err?.message || 'Could not load products.');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          sku,
          nameEn,
          nameBn: nameBn || nameEn,
          descriptionEn,
          categoryId,
          supplierId,
          purchasePrice: Number(purchasePrice),
          sellingPrice: Number(sellingPrice),
          discountPercent: Number(discountPercent),
          taxPercent: Number(taxPercent),
          stockQty: Number(stockQty),
          lowStockThreshold: Number(lowStockThreshold),
          size,
          color,
        }),
      });
      notify('success', `Product ${sku} created.`);
      setOpenCreate(false);
      setSku('');
      setNameEn('');
      setNameBn('');
      setDescriptionEn('');
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Product creation failed.');
    }
  };

  const toggleActive = async (p: ProductRecord) => {
    try {
      await apiRequest(`/api/admin/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !p.active }),
      });
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Update failed.');
    }
  };

  const toggleArchive = async (p: ProductRecord) => {
    try {
      await apiRequest(`/api/admin/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: !p.archived, active: p.archived ? true : false }),
      });
      notify('info', p.archived ? 'Product restored.' : 'Product archived.');
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Archive failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-slate-600">{products.length} catalog records</p>
        <button
          type="button"
          onClick={() => setOpenCreate(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Product
        </button>
      </div>

      <div className="bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-500">
              <th className="px-4 py-3 font-medium">Product / SKU</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium text-right">Cost</th>
              <th className="px-4 py-3 font-medium text-right">Price</th>
              <th className="px-4 py-3 font-medium text-right">Stock</th>
              <th className="px-4 py-3 font-medium text-right">Reserved</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {products.map((p) => {
              const totalStock = p.variants.reduce((s, v) => s + v.stockQty, 0);
              const totalRes = p.variants.reduce((s, v) => s + v.reservedQty, 0);
              const cat = categories.find((c) => c.id === p.categoryId)?.nameEn || '—';
              return (
                <tr key={p.id} className={`hover:bg-slate-50/70 ${p.archived ? 'opacity-50' : ''}`}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{p.nameEn}</p>
                    <p className="text-slate-500 font-mono">{p.sku} · {p.barcode}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{cat}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">{formatBDT(p.purchasePrice)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                    {formatBDT(p.sellingPrice)}
                    {p.discountPercent > 0 && <span className="text-emerald-700 ml-1">(-{p.discountPercent}%)</span>}
                  </td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums ${totalStock - totalRes <= p.lowStockThreshold ? 'text-amber-700 font-semibold' : 'text-slate-900'}`}>
                    {totalStock}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{totalRes}</td>
                  <td className="px-4 py-3">
                    <span className={`font-medium ${p.archived ? 'text-slate-500' : p.active ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {p.archived ? 'Archived' : p.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button type="button" onClick={() => toggleActive(p)} className="text-slate-700 hover:underline cursor-pointer">
                        {p.active ? 'Pause' : 'Enable'}
                      </button>
                      <button type="button" onClick={() => toggleArchive(p)} title="Archive / Restore" className="text-slate-500 hover:text-slate-900 cursor-pointer">
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal open={openCreate} onClose={() => setOpenCreate(false)} title="Create Product" size="lg">
        <form onSubmit={handleCreate} className="grid sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">SKU</label>
            <input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="FS-NEW-601" className="w-full px-3 py-2 border border-slate-300 font-mono" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Product Name (English)</label>
            <input required value={nameEn} onChange={(e) => setNameEn(e.target.value)} className="w-full px-3 py-2 border border-slate-300" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Product Name (Bengali)</label>
            <input value={nameBn} onChange={(e) => setNameBn(e.target.value)} className="w-full px-3 py-2 border border-slate-300" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Category</label>
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
              {categories.map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Supplier</label>
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Size</label>
              <input value={size} onChange={(e) => setSize(e.target.value)} className="w-full px-3 py-2 border border-slate-300" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Color</label>
              <input value={color} onChange={(e) => setColor(e.target.value)} className="w-full px-3 py-2 border border-slate-300" />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Purchase Cost (BDT)</label>
            <input required type="number" min="0" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} className="w-full px-3 py-2 border border-slate-300 font-mono" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Selling Price (BDT)</label>
            <input required type="number" min="0" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="w-full px-3 py-2 border border-slate-300 font-mono" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Discount (%)</label>
            <input type="number" min="0" max="100" value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)} className="w-full px-3 py-2 border border-slate-300 font-mono" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">VAT / Tax (%)</label>
            <input type="number" min="0" max="50" value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} className="w-full px-3 py-2 border border-slate-300 font-mono" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Opening Stock Qty</label>
            <input type="number" min="0" value={stockQty} onChange={(e) => setStockQty(e.target.value)} className="w-full px-3 py-2 border border-slate-300 font-mono" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Low-Stock Threshold</label>
            <input type="number" min="0" value={lowStockThreshold} onChange={(e) => setLowStockThreshold(e.target.value)} className="w-full px-3 py-2 border border-slate-300 font-mono" />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">Description</label>
            <textarea rows={2} value={descriptionEn} onChange={(e) => setDescriptionEn(e.target.value)} className="w-full px-3 py-2 border border-slate-300" />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenCreate(false)} className="px-4 py-2 border border-slate-300 cursor-pointer">Cancel</button>
            <button type="submit" className="px-5 py-2 text-white bg-emerald-700 font-medium cursor-pointer">Save Product</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
