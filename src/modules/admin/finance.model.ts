import { Schema, model, type Types } from 'mongoose';
import { serializeOptions } from '../../common/utils/mongoose';

/**
 * The owner's own ledger for the business ("Moliya"): what was spent on the
 * site (hosting, domain, ads, design…) and any money it brought in outside the
 * app's own fees (ad placements, partnerships…). App fees are not stored here —
 * they are read live from the transactions.
 */
export const FinanceKind = { EXPENSE: 'expense', INCOME: 'income' } as const;
export type FinanceKind = (typeof FinanceKind)[keyof typeof FinanceKind];

export interface IFinanceEntry {
  _id: Types.ObjectId;
  kind: FinanceKind;
  /** Whole so'm, always positive; `kind` gives the sign. */
  amount: number;
  category: string;
  note: string;
  /** The day the money moved — not when it was typed in. */
  date: Date;
  admin: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IFinanceEntry>(
  {
    kind: { type: String, enum: Object.values(FinanceKind), required: true },
    amount: { type: Number, required: true, min: 1 },
    category: { type: String, required: true, trim: true, maxlength: 60 },
    note: { type: String, default: '', trim: true, maxlength: 300 },
    date: { type: Date, required: true },
    admin: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, ...serializeOptions() },
);
schema.index({ date: -1 });

export const FinanceEntry = model<IFinanceEntry>('FinanceEntry', schema);
