import { useCallback, useEffect, useState } from 'react';
import { CustomerRecord, Language, PublicUser, RoleName } from '../shared/types.ts';
import { AdminAuth } from './components/AdminAuth.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { ToastBar } from './components/CommonUI.tsx';
import { OfflineIndicator } from './components/PWAComponents.tsx';
import { Storefront } from './components/Storefront.tsx';
import { apiRequest, getAuthToken, setAuthToken } from './lib/api.ts';

export default function App() {
  const [mode, setMode] = useState<'store' | 'admin'>('store');
  const [lang, setLang] = useState<Language>('en');
  const [user, setUser] = useState<PublicUser | null>(null);
  const [customer, setCustomer] = useState<CustomerRecord | null>(null);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const refreshAccount = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const res = await apiRequest<{ user: PublicUser; customer: CustomerRecord | null; wishlist: string[] }>('/api/auth/me');
      setUser(res.user);
      setCustomer(res.customer || null);
      setWishlist(res.wishlist || []);
    } catch {
      setAuthToken(null);
      setUser(null);
      setCustomer(null);
      setWishlist([]);
    }
  }, []);

  const handleAuthSuccess = async (token: string, loggedInUser: PublicUser) => {
    setAuthToken(token);
    setUser(loggedInUser);
    await refreshAccount();
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setCustomer(null);
    setWishlist([]);
    setMode('store');
    notify('info', 'You have been signed out.');
  };

  const isStaff = Boolean(user && user.role !== RoleName.CUSTOMER);

  return (
    <>
      {mode === 'admin' ? (
        isStaff && user ? (
          <AdminDashboard
            lang={lang}
            onLangChange={setLang}
            user={user}
            onBackToStore={() => setMode('store')}
            onLogout={handleLogout}
            notify={notify}
          />
        ) : (
          <AdminAuth
            onSuccess={handleAuthSuccess}
            onBackToStore={() => setMode('store')}
            notify={notify}
          />
        )
      ) : (
        <Storefront
          lang={lang}
          onLangChange={setLang}
          user={user}
          customer={customer}
          wishlist={wishlist}
          onAuthSuccess={handleAuthSuccess}
          onLogout={handleLogout}
          onRefreshAccount={refreshAccount}
          onOpenAdmin={() => setMode('admin')}
          notify={notify}
        />
      )}

      <ToastBar toast={toast} onDismiss={() => setToast(null)} />
      <OfflineIndicator />
    </>
  );
}
