import mongoose from 'mongoose';
import { NotFoundError } from '../../common/errors/ApiError';
import { TransactionStatus, TransactionType } from '../../common/types';
import { Transaction } from '../wallet/transaction.model';
import { FinanceEntry, FinanceKind, type IFinanceEntry } from './finance.model';
import type { CreateFinanceInput, UpdateFinanceInput } from './admin.validator';

/** The ledger is one person's book-keeping — a few hundred rows a year at most. */
const MAX_ENTRIES = 5000;

/** Months are Tashkent calendar months, like the dashboard's days. */
const TIMEZONE = 'Asia/Tashkent';

export type FinanceRow = {
  id: string;
  kind: FinanceKind;
  amount: number;
  category: string;
  note: string;
  date: string;
  createdAt: string;
};

export type FinanceMonth = {
  /** "2026-11" */
  month: string;
  expense: number;
  income: number;
  /** App fees kept that month (fees minus refunds). */
  platform: number;
  /** income + platform − expense */
  profit: number;
};

export type FinanceReport = {
  entries: FinanceRow[];
  totals: {
    expense: number;
    income: number;
    platform: number;
    /** Everything earned minus everything spent: above zero means the site has paid for itself. */
    profit: number;
  };
  /** Oldest first, with every month from the first record to now. */
  months: FinanceMonth[];
  byCategory: Array<{ kind: FinanceKind; category: string; total: number; count: number }>;
};

const toRow = (entry: IFinanceEntry): FinanceRow => ({
  id: String(entry._id),
  kind: entry.kind,
  amount: entry.amount,
  category: entry.category,
  note: entry.note ?? '',
  date: entry.date.toISOString(),
  createdAt: entry.createdAt.toISOString(),
});

const monthKey = (at: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit' })
    .format(at)
    .slice(0, 7);

const nextMonth = (key: string): string => {
  const [year = 0, month = 0] = key.split('-').map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
};

/** App fees per month, refunds already taken off. Fees are debits, so amounts are summed as absolutes. */
const platformByMonth = async (): Promise<Map<string, number>> => {
  const rows = await Transaction.aggregate<{ _id: { month: string; type: string }; total: number }>([
    {
      $match: {
        type: { $in: [TransactionType.ORDER_FEE, TransactionType.REFUND] },
        status: TransactionStatus.SUCCESS,
      },
    },
    {
      $group: {
        _id: {
          month: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: TIMEZONE } },
          type: '$type',
        },
        total: { $sum: { $abs: '$amount' } },
      },
    },
  ]);
  const result = new Map<string, number>();
  rows.forEach((row) => {
    const sign = row._id.type === TransactionType.ORDER_FEE ? 1 : -1;
    result.set(row._id.month, (result.get(row._id.month) ?? 0) + sign * row.total);
  });
  return result;
};

export const report = async (): Promise<FinanceReport> => {
  const [docs, platform] = await Promise.all([
    FinanceEntry.find().sort({ date: -1, createdAt: -1 }).limit(MAX_ENTRIES).lean<IFinanceEntry[]>(),
    platformByMonth(),
  ]);
  const entries = docs.map(toRow);

  const months = new Map<string, FinanceMonth>();
  const month = (key: string): FinanceMonth => {
    let row = months.get(key);
    if (!row) {
      row = { month: key, expense: 0, income: 0, platform: 0, profit: 0 };
      months.set(key, row);
    }
    return row;
  };

  const categories = new Map<string, FinanceReport['byCategory'][number]>();
  docs.forEach((entry) => {
    const row = month(monthKey(entry.date));
    if (entry.kind === FinanceKind.EXPENSE) row.expense += entry.amount;
    else row.income += entry.amount;

    const key = `${entry.kind}|${entry.category}`;
    const category = categories.get(key) ?? { kind: entry.kind, category: entry.category, total: 0, count: 0 };
    category.total += entry.amount;
    category.count += 1;
    categories.set(key, category);
  });
  platform.forEach((value, key) => {
    month(key).platform += value;
  });

  // Fill the gaps, so a quiet month shows as a zero instead of disappearing.
  const [first] = [...months.keys()].sort();
  const now = monthKey(new Date());
  if (first) {
    for (let key = first; key <= now; key = nextMonth(key)) month(key);
  }

  const ordered = [...months.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((row) => ({ ...row, profit: row.income + row.platform - row.expense }));

  const totals = ordered.reduce(
    (sum, row) => ({
      expense: sum.expense + row.expense,
      income: sum.income + row.income,
      platform: sum.platform + row.platform,
      profit: sum.profit + row.profit,
    }),
    { expense: 0, income: 0, platform: 0, profit: 0 },
  );

  return {
    entries,
    totals,
    months: ordered,
    byCategory: [...categories.values()].sort((a, b) => b.total - a.total),
  };
};

export const createEntry = async (adminId: string, input: CreateFinanceInput): Promise<FinanceRow> => {
  const entry = await FinanceEntry.create({ ...input, admin: new mongoose.Types.ObjectId(adminId) });
  return toRow(entry.toObject());
};

export const updateEntry = async (id: string, input: UpdateFinanceInput): Promise<FinanceRow> => {
  const entry = await FinanceEntry.findByIdAndUpdate(id, { $set: input }, { new: true, runValidators: true }).lean<IFinanceEntry>();
  if (!entry) throw new NotFoundError('Finance entry');
  return toRow(entry);
};

export const deleteEntry = async (id: string): Promise<void> => {
  const result = await FinanceEntry.deleteOne({ _id: id });
  if (result.deletedCount === 0) throw new NotFoundError('Finance entry');
};
