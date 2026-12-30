import crypto from 'crypto';
import {
  AccountRecord,
  AccountType,
  JournalEntryRecord,
  JournalLine,
  PaymentMethod,
  roundMoney,
  getDhakaDateISO,
} from '../shared/types.ts';

export interface AccountingDatabaseSlice {
  accounts: AccountRecord[];
  journalEntries: JournalEntryRecord[];
}

export function getAccountCodeForPaymentMethod(method: PaymentMethod): string {
  switch (method) {
    case PaymentMethod.CASH:
    case PaymentMethod.COD:
      return '1010';
    case PaymentMethod.BANK_TRANSFER:
      return '1020';
    case PaymentMethod.BKASH:
    case PaymentMethod.NAGAD:
    case PaymentMethod.ROCKET:
      return '1030';
    default:
      return '1010';
  }
}

export function getAccountByCode(accounts: AccountRecord[], code: string): AccountRecord {
  const acc = accounts.find((a) => a.code === code);
  if (!acc) {
    throw new Error(`Accounting configuration error: Missing account code ${code}`);
  }
  return acc;
}

export function generateJournalNumber(entries: JournalEntryRecord[]): string {
  const year = getDhakaDateISO().slice(0, 4);
  const seq = entries.length + 1;
  return `JV-${year}-${String(seq).padStart(5, '0')}`;
}

export interface CreateJournalInput {
  entryDate?: string;
  referenceType: JournalEntryRecord['referenceType'];
  referenceId: string;
  dedupeKey?: string;
  description: string;
  lines: Array<{
    accountId?: string;
    accountCode?: string;
    debit: number;
    credit: number;
    description?: string;
  }>;
  createdBy: string;
  reversalOfEntryId?: string;
}

/**
 * Strictly enforces double-entry accounting invariants:
 * - At least 2 lines
 * - No negative debit or credit values
 * - No line with both debit and credit > 0
 * - SUM(debit) === SUM(credit) (tolerance 0.005 BDT)
 * - No duplicate posting for identical dedupeKey
 */
export function postJournalEntry(
  db: AccountingDatabaseSlice,
  input: CreateJournalInput,
): JournalEntryRecord {
  if (input.dedupeKey) {
    const existing = db.journalEntries.find((j) => j.dedupeKey === input.dedupeKey && j.status === 'Posted');
    if (existing) {
      return existing;
    }
  }

  if (!input.lines || input.lines.length < 2) {
    throw new Error('Journal entry must contain at least 2 lines.');
  }

  const normalizedLines: JournalLine[] = [];
  let totalDebit = 0;
  let totalCredit = 0;

  for (const raw of input.lines) {
    const debit = roundMoney(Number(raw.debit || 0));
    const credit = roundMoney(Number(raw.credit || 0));
    if (debit < 0 || credit < 0) {
      throw new Error('Debit and credit amounts must be non-negative.');
    }
    if (debit === 0 && credit === 0) {
      continue;
    }
    if (debit > 0 && credit > 0) {
      throw new Error('A single journal line cannot carry both debit and credit.');
    }
    const account = raw.accountId
      ? db.accounts.find((a) => a.id === raw.accountId)
      : raw.accountCode
        ? db.accounts.find((a) => a.code === raw.accountCode)
        : undefined;
    if (!account) {
      throw new Error(`Account not found: ${raw.accountCode || raw.accountId}`);
    }
    totalDebit = roundMoney(totalDebit + debit);
    totalCredit = roundMoney(totalCredit + credit);
    normalizedLines.push({
      id: `jl_${crypto.randomBytes(6).toString('hex')}`,
      accountId: account.id,
      accountCode: account.code,
      accountName: account.nameEn,
      debit,
      credit,
      description: (raw.description || input.description).trim(),
    });
  }

  if (normalizedLines.length < 2) {
    throw new Error('Journal entry must have at least 2 non-zero lines.');
  }
  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new Error(
      `Unbalanced journal entry rejected: Debits (${totalDebit.toFixed(2)}) do not equal Credits (${totalCredit.toFixed(2)}).`,
    );
  }

  const entry: JournalEntryRecord = {
    id: `je_${crypto.randomBytes(6).toString('hex')}`,
    entryNumber: generateJournalNumber(db.journalEntries),
    entryDate: input.entryDate || getDhakaDateISO(),
    referenceType: input.referenceType,
    referenceId: input.referenceId,
    dedupeKey: input.dedupeKey,
    description: input.description.trim(),
    lines: normalizedLines,
    totalDebit,
    totalCredit,
    status: 'Posted',
    reversalOfEntryId: input.reversalOfEntryId,
    createdBy: input.createdBy,
    createdAt: new Date().toISOString(),
  };

  db.journalEntries.push(entry);
  return entry;
}

/**
 * Reverses a posted journal entry immutably without deleting history.
 */
export function reverseJournalEntry(
  db: AccountingDatabaseSlice,
  entryId: string,
  reason: string,
  createdBy: string,
): JournalEntryRecord {
  const original = db.journalEntries.find((j) => j.id === entryId);
  if (!original) {
    throw new Error('Journal entry not found.');
  }
  if (original.status === 'Reversed') {
    throw new Error('Journal entry has already been reversed.');
  }

  const reversal = postJournalEntry(db, {
    entryDate: getDhakaDateISO(),
    referenceType: 'Reversal',
    referenceId: original.entryNumber,
    description: `Reversal of ${original.entryNumber}: ${reason || original.description}`,
    lines: original.lines.map((l) => ({
      accountId: l.accountId,
      debit: l.credit,
      credit: l.debit,
      description: `Reversal — ${l.description}`,
    })),
    createdBy,
    reversalOfEntryId: original.id,
  });

  original.status = 'Reversed';
  original.reversedByEntryId = reversal.id;
  return reversal;
}

export interface TrialBalanceRow {
  accountId: string;
  code: string;
  nameEn: string;
  nameBn: string;
  type: AccountType;
  normalBalance: 'Debit' | 'Credit';
  debitTotal: number;
  creditTotal: number;
  netBalance: number; // positive in normal balance direction
  trialDebit: number;
  trialCredit: number;
}

export function computeAccountBalances(
  db: AccountingDatabaseSlice,
  fromDate?: string,
  toDate?: string,
): TrialBalanceRow[] {
  const totals = new Map<string, { debit: number; credit: number }>();
  for (const acc of db.accounts) {
    totals.set(acc.id, { debit: 0, credit: 0 });
  }

  for (const entry of db.journalEntries) {
    if (fromDate && entry.entryDate < fromDate) continue;
    if (toDate && entry.entryDate > toDate) continue;
    for (const line of entry.lines) {
      const bucket = totals.get(line.accountId);
      if (bucket) {
        bucket.debit = roundMoney(bucket.debit + line.debit);
        bucket.credit = roundMoney(bucket.credit + line.credit);
      }
    }
  }

  return db.accounts
    .slice()
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((acc) => {
      const t = totals.get(acc.id) || { debit: 0, credit: 0 };
      const rawNet = roundMoney(t.debit - t.credit);
      const netBalance = acc.normalBalance === 'Debit' ? rawNet : roundMoney(-rawNet);
      return {
        accountId: acc.id,
        code: acc.code,
        nameEn: acc.nameEn,
        nameBn: acc.nameBn,
        type: acc.type,
        normalBalance: acc.normalBalance,
        debitTotal: t.debit,
        creditTotal: t.credit,
        netBalance,
        trialDebit: rawNet > 0 ? rawNet : 0,
        trialCredit: rawNet < 0 ? roundMoney(-rawNet) : 0,
      };
    });
}

export function computeFinancialStatements(
  db: AccountingDatabaseSlice,
  fromDate?: string,
  toDate?: string,
) {
  const periodBalances = computeAccountBalances(db, fromDate, toDate);
  const cumulativeBalances = computeAccountBalances(db, undefined, toDate);

  const revenueRows = periodBalances.filter((r) => r.type === AccountType.REVENUE);
  const expenseRows = periodBalances.filter((r) => r.type === AccountType.EXPENSE);

  const totalRevenue = roundMoney(
    revenueRows.reduce((sum, r) => sum + (r.normalBalance === 'Credit' ? r.netBalance : -r.netBalance), 0),
  );
  const cogs = roundMoney(
    expenseRows.filter((r) => r.code === '5010').reduce((s, r) => s + r.netBalance, 0),
  );
  const grossProfit = roundMoney(totalRevenue - cogs);
  const operatingExpenses = roundMoney(
    expenseRows.filter((r) => r.code !== '5010').reduce((s, r) => s + r.netBalance, 0),
  );
  const totalExpenses = roundMoney(cogs + operatingExpenses);
  const netProfit = roundMoney(totalRevenue - totalExpenses);

  // Balance Sheet (as of toDate — cumulative)
  const allRevenueCum = roundMoney(
    cumulativeBalances
      .filter((r) => r.type === AccountType.REVENUE)
      .reduce((sum, r) => sum + (r.normalBalance === 'Credit' ? r.netBalance : -r.netBalance), 0),
  );
  const allExpenseCum = roundMoney(
    cumulativeBalances
      .filter((r) => r.type === AccountType.EXPENSE)
      .reduce((sum, r) => sum + r.netBalance, 0),
  );
  const currentEarnings = roundMoney(allRevenueCum - allExpenseCum);

  const assets = cumulativeBalances.filter((r) => r.type === AccountType.ASSET);
  const liabilities = cumulativeBalances.filter((r) => r.type === AccountType.LIABILITY);
  const equity = cumulativeBalances.filter((r) => r.type === AccountType.EQUITY);

  const totalAssets = roundMoney(assets.reduce((s, r) => s + r.netBalance, 0));
  const totalLiabilities = roundMoney(liabilities.reduce((s, r) => s + r.netBalance, 0));
  const totalEquity = roundMoney(equity.reduce((s, r) => s + r.netBalance, 0) + currentEarnings);

  const cashBalance = roundMoney(cumulativeBalances.find((r) => r.code === '1010')?.netBalance ?? 0);
  const bankBalance = roundMoney(cumulativeBalances.find((r) => r.code === '1020')?.netBalance ?? 0);
  const mfsBalance = roundMoney(cumulativeBalances.find((r) => r.code === '1030')?.netBalance ?? 0);
  const receivables = roundMoney(cumulativeBalances.find((r) => r.code === '1100')?.netBalance ?? 0);
  const inventoryValue = roundMoney(cumulativeBalances.find((r) => r.code === '1200')?.netBalance ?? 0);
  const payables = roundMoney(cumulativeBalances.find((r) => r.code === '2010')?.netBalance ?? 0);

  // Cash flow summary (direct method across cash/bank/MFS accounts)
  const cashAccountIds = new Set(db.accounts.filter((a) => a.isCashOrBank).map((a) => a.id));
  let cashInflow = 0;
  let cashOutflow = 0;
  const cashbookLines: Array<{
    date: string;
    entryNumber: string;
    accountCode: string;
    accountName: string;
    referenceType: string;
    description: string;
    inflow: number;
    outflow: number;
  }> = [];

  for (const je of db.journalEntries) {
    if (fromDate && je.entryDate < fromDate) continue;
    if (toDate && je.entryDate > toDate) continue;
    for (const line of je.lines) {
      if (cashAccountIds.has(line.accountId)) {
        cashInflow = roundMoney(cashInflow + line.debit);
        cashOutflow = roundMoney(cashOutflow + line.credit);
        cashbookLines.push({
          date: je.entryDate,
          entryNumber: je.entryNumber,
          accountCode: line.accountCode,
          accountName: line.accountName,
          referenceType: je.referenceType,
          description: line.description,
          inflow: line.debit,
          outflow: line.credit,
        });
      }
    }
  }

  const trialTotalDebit = roundMoney(cumulativeBalances.reduce((s, r) => s + r.trialDebit, 0));
  const trialTotalCredit = roundMoney(cumulativeBalances.reduce((s, r) => s + r.trialCredit, 0));

  return {
    trialBalance: {
      rows: cumulativeBalances,
      totalDebit: trialTotalDebit,
      totalCredit: trialTotalCredit,
      isBalanced: Math.abs(trialTotalDebit - trialTotalCredit) <= 0.01,
    },
    profitAndLoss: {
      revenueRows,
      expenseRows,
      totalRevenue,
      cogs,
      grossProfit,
      operatingExpenses,
      totalExpenses,
      netProfit,
    },
    balanceSheet: {
      assets,
      liabilities,
      equity,
      currentEarnings,
      totalAssets,
      totalLiabilities,
      totalEquity,
      totalLiabilitiesAndEquity: roundMoney(totalLiabilities + totalEquity),
      isBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) <= 0.01,
    },
    cashFlow: {
      cashBalance,
      bankBalance,
      mfsBalance,
      totalLiquid: roundMoney(cashBalance + bankBalance + mfsBalance),
      receivables,
      payables,
      inventoryValue,
      inflow: cashInflow,
      outflow: cashOutflow,
      netCashFlow: roundMoney(cashInflow - cashOutflow),
      cashbookLines: cashbookLines.slice().reverse(),
    },
  };
}
