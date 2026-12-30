import React, { useEffect, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import {
  formatDhakaDateTime,
  PublicUser,
  RoleName,
  StoreSettings,
} from '../../../shared/types.ts';
import { apiRequest, downloadProtectedFile } from '../../lib/api.ts';
import { Modal } from '../CommonUI.tsx';

export const UsersRolesModule: React.FC<{
  notify: (type: 'success' | 'error' | 'info', msg: string) => void;
}> = ({ notify }) => {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loginHistory, setLoginHistory] = useState<any[]>([]);
  const [tab, setTab] = useState<'users' | 'audit' | 'logins'>('users');
  const [openCreate, setOpenCreate] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<RoleName>(RoleName.SALES_STAFF);
  const [password, setPassword] = useState('');

  const load = async () => {
    try {
      const res = await apiRequest('/api/admin/users');
      setUsers(res.users || []);
      setAuditLogs(res.auditLogs || []);
      setLoginHistory(res.loginHistory || []);
    } catch (err: any) {
      notify('error', err?.message || 'Access restricted or failed to load users.');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({ name, email, phone, role, password }),
      });
      notify('success', `Staff account created with role ${role}.`);
      setOpenCreate(false);
      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      await load();
    } catch (err: any) {
      notify('error', err?.message || 'User creation failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(['users', 'audit', 'logins'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                tab === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              {k === 'audit' ? 'Audit Logs' : k === 'logins' ? 'Login History' : 'Users & Roles'}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => downloadProtectedFile('/api/admin/backup', 'four-stars-backup.json').catch((e) => notify('error', e.message))}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Backup JSON
          </button>
          <button
            type="button"
            onClick={() => setOpenCreate(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Staff
          </button>
        </div>
      </div>

      {tab === 'users' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Last Login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">{u.name}</td>
                  <td className="px-4 py-3 text-slate-600">{u.email}</td>
                  <td className="px-4 py-3 font-mono text-slate-600">{u.phone}</td>
                  <td className="px-4 py-3 font-semibold text-emerald-800">{u.role}</td>
                  <td className="px-4 py-3 font-mono text-slate-500">{u.lastLoginAt ? formatDhakaDateTime(u.lastLoginAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-2.5 font-medium">Time</th>
                <th className="px-4 py-2.5 font-medium">Actor</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
                <th className="px-4 py-2.5 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2 font-mono text-slate-500 whitespace-nowrap">{formatDhakaDateTime(a.createdAt)}</td>
                  <td className="px-4 py-2">{a.userEmail} <span className="text-slate-400">({a.userRole})</span></td>
                  <td className="px-4 py-2 font-mono text-slate-800">{a.action}</td>
                  <td className="px-4 py-2 text-slate-600">{a.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'logins' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loginHistory.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 font-mono text-slate-500">{formatDhakaDateTime(l.at)}</td>
                  <td className="px-4 py-2">{l.email}</td>
                  <td className="px-4 py-2">{l.role}</td>
                  <td className={`px-4 py-2 font-medium ${l.success ? 'text-emerald-700' : 'text-red-700'}`}>
                    {l.success ? 'Signed In' : l.reason || 'Denied'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={openCreate} onClose={() => setOpenCreate(false)} title="Create Staff User" size="sm">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className="w-full px-3 py-2 border border-slate-300" />
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Work email" className="w-full px-3 py-2 border border-slate-300" />
          <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="BD phone (017XXXXXXXX)" className="w-full px-3 py-2 border border-slate-300 font-mono" />
          <select value={role} onChange={(e) => setRole(e.target.value as RoleName)} className="w-full px-3 py-2 border border-slate-300 bg-white">
            {Object.values(RoleName).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (min 8 chars)" className="w-full px-3 py-2 border border-slate-300" />
          <button type="submit" className="w-full py-2.5 text-sm font-medium text-white bg-emerald-700 cursor-pointer">Create Account</button>
        </form>
      </Modal>
    </div>
  );
};

export const SettingsModule: React.FC<{
  settings: Partial<StoreSettings>;
  onSaved: (s: StoreSettings) => void;
  notify: (type: 'success' | 'error' | 'info', msg: string) => void;
}> = ({ settings, onSaved, notify }) => {
  const [form, setForm] = useState<Partial<StoreSettings>>(settings);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ settings: StoreSettings }>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          companyNameEn: form.companyNameEn,
          companyNameBn: form.companyNameBn,
          email: form.email,
          phone: form.phone,
          address: form.address,
          binNumber: form.binNumber,
          invoicePrefix: form.invoicePrefix,
          invoiceFooter: form.invoiceFooter,
          taxPercent: Number(form.taxPercent ?? 5),
          deliveryFeeDhaka: Number(form.deliveryFeeDhaka ?? 60),
          deliveryFeeOutsideDhaka: Number(form.deliveryFeeOutsideDhaka ?? 130),
          freeDeliveryThreshold: Number(form.freeDeliveryThreshold ?? 12000),
          bkashNumber: form.bkashNumber,
          nagadNumber: form.nagadNumber,
          bankDetails: form.bankDetails,
          notifyOnLowStock: Boolean(form.notifyOnLowStock),
          notifyOnNewOrder: Boolean(form.notifyOnNewOrder),
        }),
      });
      onSaved(res.settings);
      notify('success', 'Settings saved successfully.');
    } catch (err: any) {
      notify('error', err?.message || 'Failed to save settings.');
    }
  };

  return (
    <form onSubmit={handleSave} className="bg-white border border-slate-200 p-6 max-w-3xl space-y-5 text-xs">
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="block font-medium text-slate-700 mb-1">Company Name (EN)</label>
          <input value={form.companyNameEn || ''} onChange={(e) => setForm({ ...form, companyNameEn: e.target.value })} className="w-full px-3 py-2 border border-slate-300" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Company Name (BN)</label>
          <input value={form.companyNameBn || ''} onChange={(e) => setForm({ ...form, companyNameBn: e.target.value })} className="w-full px-3 py-2 border border-slate-300" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Support Email</label>
          <input type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Phone</label>
          <input value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-300 font-mono" />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-medium text-slate-700 mb-1">Headquarters Address</label>
          <input value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">BIN / Tax Reg.</label>
          <input value={form.binNumber || ''} onChange={(e) => setForm({ ...form, binNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 font-mono" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Invoice Prefix</label>
          <input value={form.invoicePrefix || ''} onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })} className="w-full px-3 py-2 border border-slate-300 font-mono" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">VAT (%)</label>
          <input type="number" min="0" max="50" value={form.taxPercent ?? 5} onChange={(e) => setForm({ ...form, taxPercent: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 font-mono" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Dhaka Delivery (৳)</label>
          <input type="number" min="0" value={form.deliveryFeeDhaka ?? 60} onChange={(e) => setForm({ ...form, deliveryFeeDhaka: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 font-mono" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Outside Dhaka Delivery (৳)</label>
          <input type="number" min="0" value={form.deliveryFeeOutsideDhaka ?? 130} onChange={(e) => setForm({ ...form, deliveryFeeOutsideDhaka: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 font-mono" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Free Delivery Threshold (৳)</label>
          <input type="number" min="0" value={form.freeDeliveryThreshold ?? 12000} onChange={(e) => setForm({ ...form, freeDeliveryThreshold: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 font-mono" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">bKash Merchant</label>
          <input value={form.bkashNumber || ''} onChange={(e) => setForm({ ...form, bkashNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 font-mono" />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1">Nagad Merchant</label>
          <input value={form.nagadNumber || ''} onChange={(e) => setForm({ ...form, nagadNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 font-mono" />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-medium text-slate-700 mb-1">Bank Transfer Details</label>
          <input value={form.bankDetails || ''} onChange={(e) => setForm({ ...form, bankDetails: e.target.value })} className="w-full px-3 py-2 border border-slate-300" />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-medium text-slate-700 mb-1">Invoice Footer Note</label>
          <textarea rows={2} value={form.invoiceFooter || ''} onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })} className="w-full px-3 py-2 border border-slate-300" />
        </div>
      </div>

      <div className="flex flex-wrap gap-6 pt-2">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={Boolean(form.notifyOnLowStock)} onChange={(e) => setForm({ ...form, notifyOnLowStock: e.target.checked })} />
          <span>Low-stock notifications</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={Boolean(form.notifyOnNewOrder)} onChange={(e) => setForm({ ...form, notifyOnNewOrder: e.target.checked })} />
          <span>New order notifications</span>
        </label>
      </div>

      <div className="pt-2">
        <button type="submit" className="px-6 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer">
          Save Settings
        </button>
      </div>
    </form>
  );
};
