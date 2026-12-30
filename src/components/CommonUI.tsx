import React, { useState } from 'react';
import { Package, X } from 'lucide-react';
import { OrderStatus, PaymentStatus, safeImageUrl } from '../../shared/types.ts';

export const ImageWithFallback: React.FC<{
  src?: string;
  alt: string;
  className?: string;
  aspectClass?: string;
}> = ({ src, alt, className = '', aspectClass = 'aspect-[4/3]' }) => {
  const [failed, setFailed] = useState(false);
  const clean = safeImageUrl(src);

  if (!clean || failed) {
    return (
      <div className={`relative w-full ${aspectClass} bg-slate-100 flex flex-col items-center justify-center p-4 text-slate-400 ${className}`}>
        <Package className="w-8 h-8 stroke-[1.5]" />
        <span className="mt-2 text-xs font-medium text-slate-500 text-center line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={clean}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
};

// Clean unboxed semantic text labels (zero pill clutter)
export const OrderStatusLabel: React.FC<{ status: OrderStatus }> = ({ status }) => {
  const colorMap: Record<OrderStatus, string> = {
    [OrderStatus.PENDING]: 'text-amber-700',
    [OrderStatus.CONFIRMED]: 'text-slate-900',
    [OrderStatus.PROCESSING]: 'text-slate-800',
    [OrderStatus.SHIPPED]: 'text-sky-800',
    [OrderStatus.DELIVERED]: 'text-emerald-700',
    [OrderStatus.CANCELLED]: 'text-red-700',
    [OrderStatus.RETURNED]: 'text-rose-700',
  };
  return <span className={`text-xs font-semibold whitespace-nowrap ${colorMap[status] || 'text-slate-700'}`}>{status}</span>;
};

export const PaymentStatusLabel: React.FC<{ status: PaymentStatus }> = ({ status }) => {
  const colorMap: Record<PaymentStatus, string> = {
    [PaymentStatus.PAID]: 'text-emerald-700',
    [PaymentStatus.PARTIAL]: 'text-amber-700',
    [PaymentStatus.UNPAID]: 'text-slate-600',
    [PaymentStatus.REFUNDED]: 'text-red-700',
  };
  return <span className={`text-xs font-medium whitespace-nowrap ${colorMap[status]}`}>{status}</span>;
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}> = ({ open, onClose, title, size = 'md', children }) => {
  if (!open) return null;
  const maxW =
    size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-3xl' : size === 'xl' ? 'max-w-5xl' : 'max-w-xl';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6 overflow-y-auto no-print"
      onClick={onClose}
    >
      <div
        className={`relative w-full ${maxW} bg-white border border-slate-200 max-h-[92vh] flex flex-col animate-fade-in`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 shrink-0">
          <h2 className="text-base font-semibold text-slate-900 font-display truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="py-16 px-6 text-center border border-dashed border-slate-300 bg-white">
    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
    <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const ToastBar: React.FC<{
  toast: { type: 'success' | 'error' | 'info'; message: string } | null;
  onDismiss: () => void;
}> = ({ toast, onDismiss }) => {
  if (!toast) return null;
  const bg =
    toast.type === 'success'
      ? 'bg-emerald-800 text-white'
      : toast.type === 'error'
        ? 'bg-red-800 text-white'
        : 'bg-slate-900 text-white';

  return (
    <div className={`fixed top-5 right-5 z-[60] flex items-center gap-3 px-4 py-3 text-sm font-medium ${bg} animate-fade-in max-w-md no-print`}>
      <span className="leading-snug">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="opacity-80 hover:opacity-100 cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
