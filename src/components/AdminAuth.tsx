import React, { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { PublicUser } from '../../shared/types.ts';
import { apiRequest } from '../lib/api.ts';

interface AdminAuthProps {
  onSuccess: (token: string, user: PublicUser) => void;
  onBackToStore: () => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const AdminAuth: React.FC<AdminAuthProps> = ({ onSuccess, onBackToStore, notify }) => {
  const [checking, setChecking] = useState(true);
  const [hasSuperAdmin, setHasSuperAdmin] = useState(true);
  const [envConfigured, setEnvConfigured] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [setupPasscode, setSetupPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest<{ hasSuperAdmin: boolean; envPasscodeConfigured: boolean }>('/api/auth/setup-status')
      .then((res) => {
        setHasSuperAdmin(res.hasSuperAdmin);
        setEnvConfigured(res.envPasscodeConfigured);
      })
      .catch(() => setHasSuperAdmin(true))
      .finally(() => setChecking(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (!hasSuperAdmin) {
        const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/setup-admin', {
          method: 'POST',
          body: JSON.stringify({ name, email, phone, password, setupPasscode }),
        });
        notify('success', 'Super Admin account claimed and locked securely.');
        onSuccess(res.token, res.user);
      } else {
        const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        if (res.user.role === 'Customer') {
          notify('error', 'Staff or administrator role required for ERP access.');
          return;
        }
        onSuccess(res.token, res.user);
      }
    } catch (err: any) {
      notify('error', err?.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 p-8 space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Storefront
          </button>
          <ShieldCheck className="w-5 h-5 text-emerald-700" />
        </div>

        <div>
          <h1 className="text-xl font-semibold font-display text-slate-900">
            {checking ? 'Checking setup...' : hasSuperAdmin ? 'Four Stars ERP Sign In' : 'Claim Super Admin Account'}
          </h1>
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
            {hasSuperAdmin
              ? 'Sign in with your assigned staff, accountant, manager, or administrator credentials.'
              : 'Create the first Super Admin account to initialize access control. This setup form locks permanently once claimed.'}
          </p>
        </div>

        {!checking && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {!hasSuperAdmin && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Emily Sarker" className="w-full px-3 py-2 text-sm border border-slate-300" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Bangladesh Phone</label>
                  <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="017XXXXXXXX" className="w-full px-3 py-2 text-sm border border-slate-300 font-mono" />
                </div>
                {envConfigured && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Admin Setup Passcode</label>
                    <input required type="password" value={setupPasscode} onChange={(e) => setSetupPasscode(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300" />
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Work Email</label>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@fourstarsbd.example" className="w-full px-3 py-2 text-sm border border-slate-300" />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <input
                required
                type="password"
                minLength={hasSuperAdmin ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={hasSuperAdmin ? 'Enter password' : 'Minimum 8 characters'}
                className="w-full px-3 py-2 text-sm border border-slate-300"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Verifying...' : hasSuperAdmin ? 'Sign In to ERP' : 'Create Super Admin & Enter ERP'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
