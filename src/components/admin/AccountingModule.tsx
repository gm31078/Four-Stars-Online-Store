import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, Plus, RotateCcw } from 'lucide-react';
import {
  AccountRecord,
  formatBDT,
  formatDhakaDate,
  JournalEntryRecord,
  PaymentMethod,
} from '../../../shared/types.ts';
import { apiRequest } from '../../lib/api.ts';
import { Modal } from '../CommonUI.tsx';

interface Props {
  notify: (type: 'success' | 'error' | 'info', msg: string) => void;
  onMutated: () => void;
}

export const AccountingModule: React.FC<Props> = ({ notify, onMutated }) => {
  const [subTab, setSubTab] = useState<'trial' | 'pnl' | 'balance' | 'cashbook' | 'journals' | 'coa'>('trial');
  const [data, setData] = useState<any>(null);

  const [expOpen, setExpOpen] = useState(false);
  const [expCode, setExpCode] = useState('5500');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [expDesc, setExpDesc] = useState('');

  const [trfOpen, setTrfOpen] = useState(false);
  const [trfFrom, setTrfFrom] = useState('1010');
  const [trfTo, setTrfTo] = useState('1020');
  const [trfAmount, setTrfAmount] = useState('');
  const [trfDesc, setTrfDesc] = useState('');

  const [jeOpen, setJeOpen] = useState(false);
  const [jeDesc, setJeDesc] = useState('');
  const [jeDrCode, setJeDrCode] = useState('5500');
  const [jeCrCode, setJeCrCode] = useState('1010');
  const [jeAmount, setJeAmount] = useState('');

  const [revTarget, setRevTarget] = useState<JournalEntryRecord | null>(null);
  const [revReason, setRevReason] = useState('');

  const load = async () => {
    try {
      const res = await apiRequest('/api/admin/accounting');
      setData(res);
    } catch (err: any) {
      notify('error', err?.message || 'Could not load accounting data.');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/accounting/expenses', {
        method: 'POST',
        body: JSON.stringify({
          expenseAccountCode: expCode,
          amount: Number(expAmount),
          paymentMethod: expMethod,
          description: expDesc,
        }),
      });
      notify('success', 'Expense recorded and balanced journal posted.');
      setExpOpen(false);
      setExpAmount('');
      setExpDesc('');
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Expense failed.');
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/accounting/transfer', {
        method: 'POST',
        body: JSON.stringify({
          fromAccountCode: trfFrom,
          toAccountCode: trfTo,
          amount: Number(trfAmount),
          description: trfDesc,
        }),
      });
      notify('success', 'Fund transfer posted.');
      setTrfOpen(false);
      setTrfAmount('');
      setTrfDesc('');
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Transfer failed.');
    }
  };

  const handleManualJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(jeAmount);
    try {
      await apiRequest('/api/admin/accounting/journals', {
        method: 'POST',
        body: JSON.stringify({
          description: jeDesc,
          lines: [
            { accountCode: jeDrCode, debit: amt, credit: 0 },
            { accountCode: jeCrCode, debit: 0, credit: amt },
          ],
        }),
      });
      notify('success', 'Balanced journal entry posted.');
      setJeOpen(false);
      setJeDesc('');
      setJeAmount('');
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Journal entry rejected.');
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTarget) return;
    try {
      await apiRequest(`/api/admin/accounting/journals/${revTarget.id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: revReason }),
      });
      notify('success', `Reversal entry posted for ${revTarget.entryNumber}.`);
      setRevTarget(null);
      setRevReason('');
      await load();
      onMutated();
    } catch (err: any) {
      notify('error', err?.message || 'Reversal failed.');
    }
  };

  if (!data) {
    return <p className="text-sm text-slate-500 py-8">Loading double-entry ledger...</p>;
  }

  const { accounts, journalEntries, statements } = data;
  const { trialBalance, profitAndLoss, balanceSheet, cashFlow } = statements;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ['trial', 'Trial Balance'],
            ['pnl', 'Profit & Loss'],
            ['balance', 'Balance Sheet'],
            ['cashbook', 'Cash & Bankbook'],
            ['journals', 'Journal Entries'],
            ['coa', 'Chart of Accounts'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key as any)}
              className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                subTab === key ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setExpOpen(true)} className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-emerald-700 text-white cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Record Expense
          </button>
          <button type="button" onClick={() => setTrfOpen(true)} className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-slate-300 bg-white cursor-pointer">
            <ArrowRightLeft className="w-3.5 h-3.5" /> Cash/Bank Transfer
          </button>
          <button type="button" onClick={() => setJeOpen(true)} className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white cursor-pointer">
            Manual Journal
          </button>
        </div>
      </div>

      {/* Trial Balance */}
      {subTab === 'trial' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900">Trial Balance (Cumulative)</span>
            <span className={trialBalance.isBalanced ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
              {trialBalance.isBalanced ? 'Balanced (Debits = Credits)' : 'Out of Balance'}
            </span>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-2.5 font-medium">Code</th>
                <th className="px-4 py-2.5 font-medium">Account</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium text-right">Debit</th>
                <th className="px-4 py-2.5 font-medium text-right">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {trialBalance.rows.filter((r: any) => r.trialDebit > 0 || r.trialCredit > 0).map((r: any) => (
                <tr key={r.accountId}>
                  <td className="px-4 py-2.5 font-mono text-slate-500">{r.code}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{r.nameEn}</td>
                  <td className="px-4 py-2.5 text-slate-600">{r.type}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.trialDebit > 0 ? formatBDT(r.trialDebit) : '—'}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.trialCredit > 0 ? formatBDT(r.trialCredit) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 border-t border-slate-200 font-semibold">
                <td colSpan={3} className="px-4 py-3 text-slate-900">Totals</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">{formatBDT(trialBalance.totalDebit)}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">{formatBDT(trialBalance.totalCredit)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Profit & Loss */}
      {subTab === 'pnl' && (
        <div className="bg-white border border-slate-200 p-6 space-y-5 text-sm max-w-3xl">
          <h3 className="font-semibold font-display text-slate-900">Profit & Loss Statement</h3>
          <div className="space-y-2 text-xs">
            <p className="font-semibold text-slate-900">Revenue</p>
            {profitAndLoss.revenueRows.filter((r: any) => r.netBalance !== 0).map((r: any) => (
              <div key={r.accountId} className="flex justify-between py-1 border-b border-slate-100">
                <span>{r.code} · {r.nameEn}</span>
                <span className="font-mono tabular-nums">{formatBDT(r.normalBalance === 'Credit' ? r.netBalance : -r.netBalance)}</span>
              </div>
            ))}
            <div className="flex justify-between font-semibold text-slate-900 pt-1">
              <span>Total Revenue</span>
              <span className="font-mono tabular-nums">{formatBDT(profitAndLoss.totalRevenue)}</span>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <p className="font-semibold text-slate-900">Expenses & COGS</p>
            {profitAndLoss.expenseRows.filter((r: any) => r.netBalance !== 0).map((r: any) => (
              <div key={r.accountId} className="flex justify-between py-1 border-b border-slate-100">
                <span>{r.code} · {r.nameEn}</span>
                <span className="font-mono tabular-nums">{formatBDT(r.netBalance)}</span>
              </div>
            ))}
            <div className="flex justify-between font-semibold text-slate-900 pt-1">
              <span>Gross Profit (Revenue - COGS)</span>
              <span className="font-mono tabular-nums">{formatBDT(profitAndLoss.grossProfit)}</span>
            </div>
            <div className={`flex justify-between text-sm font-bold pt-3 border-t border-slate-200 ${profitAndLoss.netProfit >= 0 ? 'text-emerald-800' : 'text-red-700'}`}>
              <span>Net Profit / (Loss)</span>
              <span className="font-mono tabular-nums">{formatBDT(profitAndLoss.netProfit)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Balance Sheet */}
      {subTab === 'balance' && (
        <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 p-6 space-y-2 text-xs">
            <h3 className="text-sm font-semibold font-display text-slate-900 mb-3">Assets</h3>
            {balanceSheet.assets.map((r: any) => (
              <div key={r.accountId} className="flex justify-between py-1.5 border-b border-slate-100">
                <span>{r.code} · {r.nameEn}</span>
                <span className="font-mono tabular-nums">{formatBDT(r.netBalance)}</span>
              </div>
            ))}
            <div className="flex justify-between text-sm font-semibold pt-3">
              <span>Total Assets</span>
              <span className="font-mono tabular-nums">{formatBDT(balanceSheet.totalAssets)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 p-6 space-y-2 text-xs">
            <h3 className="text-sm font-semibold font-display text-slate-900 mb-3">Liabilities & Equity</h3>
            {balanceSheet.liabilities.filter((r: any) => r.netBalance !== 0).map((r: any) => (
              <div key={r.accountId} className="flex justify-between py-1.5 border-b border-slate-100">
                <span>{r.code} · {r.nameEn}</span>
                <span className="font-mono tabular-nums">{formatBDT(r.netBalance)}</span>
              </div>
            ))}
            {balanceSheet.equity.filter((r: any) => r.netBalance !== 0).map((r: any) => (
              <div key={r.accountId} className="flex justify-between py-1.5 border-b border-slate-100">
                <span>{r.code} · {r.nameEn}</span>
                <span className="font-mono tabular-nums">{formatBDT(r.netBalance)}</span>
              </div>
            ))}
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span>Current Period Earnings</span>
              <span className="font-mono tabular-nums">{formatBDT(balanceSheet.currentEarnings)}</span>
            </div>
            <div className="flex justify-between text-sm font-semibold pt-3">
              <span>Total Liabilities & Equity</span>
              <span className="font-mono tabular-nums">{formatBDT(balanceSheet.totalLiabilitiesAndEquity)}</span>
            </div>
            <p className={`text-[11px] font-medium pt-1 ${balanceSheet.isBalanced ? 'text-emerald-700' : 'text-red-700'}`}>
              {balanceSheet.isBalanced ? 'Equation Verified: Assets = Liabilities + Equity' : 'Warning: Unbalanced'}
            </p>
          </div>
        </div>
      )}

      {/* Cashbook */}
      {subTab === 'cashbook' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4 text-xs">
            <div className="bg-white border border-slate-200 p-4">
              <p className="text-slate-500">Cash in Hand (1010)</p>
              <p className="mt-1 text-lg font-mono font-semibold tabular-nums">{formatBDT(cashFlow.cashBalance)}</p>
            </div>
            <div className="bg-white border border-slate-200 p-4">
              <p className="text-slate-500">Bank — DBBL (1020)</p>
              <p className="mt-1 text-lg font-mono font-semibold tabular-nums">{formatBDT(cashFlow.bankBalance)}</p>
            </div>
            <div className="bg-white border border-slate-200 p-4">
              <p className="text-slate-500">MFS Wallet (1030)</p>
              <p className="mt-1 text-lg font-mono font-semibold tabular-nums">{formatBDT(cashFlow.mfsBalance)}</p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Voucher</th>
                  <th className="px-4 py-2.5 font-medium">Account</th>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                  <th className="px-4 py-2.5 font-medium text-right">Inflow</th>
                  <th className="px-4 py-2.5 font-medium text-right">Outflow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashFlow.cashbookLines.map((row: any, i: number) => (
                  <tr key={i}>
                    <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">{formatDhakaDate(row.date)}</td>
                    <td className="px-4 py-2.5 font-mono">{row.entryNumber}</td>
                    <td className="px-4 py-2.5">{row.accountName}</td>
                    <td className="px-4 py-2.5 text-slate-600">{row.description}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-700 tabular-nums">{row.inflow > 0 ? formatBDT(row.inflow) : '—'}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-red-700 tabular-nums">{row.outflow > 0 ? formatBDT(row.outflow) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Immutable Journal Entries */}
      {subTab === 'journals' && (
        <div className="space-y-3">
          {journalEntries.map((je: JournalEntryRecord) => (
            <div key={je.id} className="bg-white border border-slate-200 p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div>
                  <span className="font-mono font-semibold text-slate-900">{je.entryNumber}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="text-slate-500">{formatDhakaDate(je.entryDate)}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="text-slate-600">{je.referenceType}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`font-medium ${je.status === 'Posted' ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {je.status}
                  </span>
                  {je.status === 'Posted' && je.referenceType !== 'Reversal' && (
                    <button
                      type="button"
                      onClick={() => setRevTarget(je)}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-red-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Reverse
                    </button>
                  )}
                </div>
              </div>
              <p className="text-slate-700">{je.description}</p>
              <table className="w-full text-[11px]">
                <tbody className="divide-y divide-slate-50">
                  {je.lines.map((l) => (
                    <tr key={l.id}>
                      <td className="py-1 font-mono text-slate-500 w-16">{l.accountCode}</td>
                      <td className="py-1 text-slate-800">{l.accountName}</td>
                      <td className="py-1 text-right font-mono tabular-nums w-28">{l.debit > 0 ? formatBDT(l.debit) : ''}</td>
                      <td className="py-1 text-right font-mono tabular-nums w-28">{l.credit > 0 ? formatBDT(l.credit) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* Chart of Accounts */}
      {subTab === 'coa' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                <th className="px-4 py-2.5 font-medium">Code</th>
                <th className="px-4 py-2.5 font-medium">Account Name</th>
                <th className="px-4 py-2.5 font-medium">বাংলা নাম</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Normal Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {accounts.map((a: AccountRecord) => (
                <tr key={a.id}>
                  <td className="px-4 py-2 font-mono">{a.code}</td>
                  <td className="px-4 py-2 font-medium text-slate-900">{a.nameEn}</td>
                  <td className="px-4 py-2 text-slate-600">{a.nameBn}</td>
                  <td className="px-4 py-2 text-slate-600">{a.type}</td>
                  <td className="px-4 py-2 text-slate-600">{a.normalBalance}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      <Modal open={expOpen} onClose={() => setExpOpen(false)} title="Record Business Expense" size="sm">
        <form onSubmit={handleExpense} className="space-y-3 text-xs">
          <select value={expCode} onChange={(e) => setExpCode(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
            {accounts.filter((a: AccountRecord) => a.type === 'Expense' && a.code !== '5010').map((a: AccountRecord) => (
              <option key={a.id} value={a.code}>{a.code} · {a.nameEn}</option>
            ))}
          </select>
          <input required type="number" min="1" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} placeholder="Amount (BDT)" className="w-full px-3 py-2 border border-slate-300 font-mono" />
          <select value={expMethod} onChange={(e) => setExpMethod(e.target.value as PaymentMethod)} className="w-full px-3 py-2 border border-slate-300 bg-white">
            <option value={PaymentMethod.CASH}>Cash in Hand</option>
            <option value={PaymentMethod.BANK_TRANSFER}>Bank (DBBL)</option>
            <option value={PaymentMethod.BKASH}>bKash / MFS</option>
          </select>
          <input required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Expense description" className="w-full px-3 py-2 border border-slate-300" />
          <button type="submit" className="w-full py-2.5 text-sm font-medium text-white bg-emerald-700 cursor-pointer">Post Expense</button>
        </form>
      </Modal>

      <Modal open={trfOpen} onClose={() => setTrfOpen(false)} title="Cash / Bank / MFS Transfer" size="sm">
        <form onSubmit={handleTransfer} className="space-y-3 text-xs">
          <div>
            <label className="block mb-1 font-medium">From Account</label>
            <select value={trfFrom} onChange={(e) => setTrfFrom(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
              {accounts.filter((a: AccountRecord) => a.isCashOrBank).map((a: AccountRecord) => <option key={a.id} value={a.code}>{a.code} · {a.nameEn}</option>)}
            </select>
          </div>
          <div>
            <label className="block mb-1 font-medium">To Account</label>
            <select value={trfTo} onChange={(e) => setTrfTo(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
              {accounts.filter((a: AccountRecord) => a.isCashOrBank).map((a: AccountRecord) => <option key={a.id} value={a.code}>{a.code} · {a.nameEn}</option>)}
            </select>
          </div>
          <input required type="number" min="1" value={trfAmount} onChange={(e) => setTrfAmount(e.target.value)} placeholder="Amount (BDT)" className="w-full px-3 py-2 border border-slate-300 font-mono" />
          <input required value={trfDesc} onChange={(e) => setTrfDesc(e.target.value)} placeholder="Transfer note" className="w-full px-3 py-2 border border-slate-300" />
          <button type="submit" className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 cursor-pointer">Post Transfer</button>
        </form>
      </Modal>

      <Modal open={jeOpen} onClose={() => setJeOpen(false)} title="Post Manual Balanced Journal Entry" size="sm">
        <form onSubmit={handleManualJournal} className="space-y-3 text-xs">
          <div>
            <label className="block mb-1 font-medium">Debit Account</label>
            <select value={jeDrCode} onChange={(e) => setJeDrCode(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
              {accounts.map((a: AccountRecord) => <option key={a.id} value={a.code}>{a.code} · {a.nameEn}</option>)}
            </select>
          </div>
          <div>
            <label className="block mb-1 font-medium">Credit Account</label>
            <select value={jeCrCode} onChange={(e) => setJeCrCode(e.target.value)} className="w-full px-3 py-2 border border-slate-300 bg-white">
              {accounts.map((a: AccountRecord) => <option key={a.id} value={a.code}>{a.code} · {a.nameEn}</option>)}
            </select>
          </div>
          <input required type="number" min="1" value={jeAmount} onChange={(e) => setJeAmount(e.target.value)} placeholder="Balanced Amount (BDT)" className="w-full px-3 py-2 border border-slate-300 font-mono" />
          <input required value={jeDesc} onChange={(e) => setJeDesc(e.target.value)} placeholder="Entry description" className="w-full px-3 py-2 border border-slate-300" />
          <button type="submit" className="w-full py-2.5 text-sm font-medium text-white bg-emerald-700 cursor-pointer">Post Entry</button>
        </form>
      </Modal>

      <Modal open={Boolean(revTarget)} onClose={() => setRevTarget(null)} title={`Reverse ${revTarget?.entryNumber || ''}`} size="sm">
        <form onSubmit={handleReverse} className="space-y-3 text-xs">
          <p className="text-slate-600">Posted entries are never deleted. Reversing creates an exact opposite balanced journal entry for full audit traceability.</p>
          <input required value={revReason} onChange={(e) => setRevReason(e.target.value)} placeholder="Reason for reversal" className="w-full px-3 py-2 border border-slate-300" />
          <button type="submit" className="w-full py-2.5 text-sm font-medium text-white bg-red-700 cursor-pointer">Confirm Reversal</button>
        </form>
      </Modal>
    </div>
  );
};
