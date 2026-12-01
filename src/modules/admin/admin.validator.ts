import { z } from 'zod';
import { objectIdSchema, paginationSchema } from '../../common/middlewares/validate.middleware';
import {
  OrderCategory,
  OrderStatus,
  PaymentProvider,
  TransactionStatus,
  TransactionType,
  UserRole,
} from '../../common/types';
import { AdminAction } from './adminLog.model';
import { ReviewTarget } from '../review/review.model';
import { MAX_TOP_UP, MIN_TOP_UP } from '../wallet/wallet.service';

const search = z.string().trim().max(120).optional();

/** `?flag=true` arrives as a string; `z.coerce.boolean()` would read `"false"` as true. */
const booleanish = z.union([
  z.boolean(),
  z.enum(['true', 'false']).transform((value) => value === 'true'),
]);

export const timeseriesSchema = z.object({
  days: z.coerce.number().int().min(7).max(365).default(30),
});

export const listUsersSchema = paginationSchema.extend({
  search,
  role: z.nativeEnum(UserRole).optional(),
  status: z.enum(['all', 'active', 'blocked', 'inactive']).default('all'),
  sort: z.enum(['new', 'old', 'balance', 'seen']).default('new'),
});

export const updateUserStatusSchema = z
  .object({
    isBlocked: z.boolean().optional(),
    blockReason: z.string().trim().max(300).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => value.isBlocked !== undefined || value.isActive !== undefined, {
    message: 'Nothing to change',
  });

/** A message from the team to one person: the same bounds as a broadcast. */
export const notifyUserSchema = z.object({
  title: z.string().trim().min(2).max(140),
  body: z.string().trim().min(2).max(500),
});

export const adjustBalanceSchema = z.object({
  /** Signed so'm: positive credits the wallet, negative debits it. */
  amount: z
    .number()
    .int()
    .refine((value) => value !== 0, 'Amount cannot be zero')
    .refine((value) => Math.abs(value) <= 100_000_000, 'Amount is too large'),
  note: z.string().trim().min(3).max(300),
});

export const listOrdersSchema = paginationSchema.extend({
  search,
  status: z.nativeEnum(OrderStatus).optional(),
  category: z.nativeEnum(OrderCategory).optional(),
  user: objectIdSchema.optional(),
});

export const adminCancelOrderSchema = z.object({
  reason: z.string().trim().min(3).max(300),
  refundFee: z.boolean().default(false),
});

export const listChatsSchema = paginationSchema.extend({
  search,
  user: objectIdSchema.optional(),
  status: z.enum(['all', 'open', 'closed']).default('all'),
});

export const messagesSchema = paginationSchema.extend({
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const updateChatSchema = z.object({ isClosed: z.boolean() });

export const listProductsSchema = paginationSchema.extend({
  search,
  status: z.enum(['all', 'active', 'hidden']).default('all'),
  seller: objectIdSchema.optional(),
});

export const updateProductSchema = z.object({ isActive: z.boolean() });

export const listReviewsSchema = paginationSchema.extend({
  targetType: z.nativeEnum(ReviewTarget).optional(),
  visible: booleanish.optional(),
  stars: z.coerce.number().int().min(1).max(5).optional(),
  author: objectIdSchema.optional(),
});

export const updateReviewSchema = z.object({ isVisible: z.boolean() });

export const listTransactionsSchema = paginationSchema.extend({
  type: z.nativeEnum(TransactionType).optional(),
  status: z.nativeEnum(TransactionStatus).optional(),
  provider: z.nativeEnum(PaymentProvider).optional(),
  user: objectIdSchema.optional(),
});

export const broadcastSchema = z.object({
  audience: z.enum(['all', UserRole.CLIENT, UserRole.MASTER, UserRole.SELLER]),
  title: z.string().trim().min(2).max(140),
  body: z.string().trim().min(2).max(500),
});

/* — manual payments: the same bounds a pro's request is held to — */
export const listPaymentsSchema = paginationSchema.extend({
  status: z.enum(['pending', 'success', 'failed', 'all']).default('pending'),
  search,
});

export const approvePaymentSchema = z
  .object({
    /** Credit a different figure than requested — e.g. the transfer that actually arrived. */
    amount: z.number().int().min(MIN_TOP_UP).max(MAX_TOP_UP).optional(),
  })
  .default({});

export const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});

export const resetPasswordSchema = z.object({
  password: z.string().min(6).max(128),
});

/** Deleting for good is the one user action that cannot be undone, so it says why. */
export const deleteUserSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});

export const listLogsSchema = paginationSchema.extend({
  action: z.nativeEnum(AdminAction).optional(),
  admin: objectIdSchema.optional(),
});

/* — the AI assistant — */
export const assistantSchema = z
  .object({
    messages: z
      .array(
        z
          .object({
            role: z.enum(['user', 'assistant']),
            content: z.string().trim().min(1).max(8000),
          })
          .strict()
          .refine((message) => message.role !== 'user' || message.content.length <= 2000, {
            message: 'User messages must be at most 2000 characters',
          }),
      )
      .min(1)
      .max(12)
      .refine((messages) => messages[messages.length - 1]?.role === 'user', {
        message: 'The final message must be from the user',
      }),
    includeStats: z.boolean().default(false),
  })
  .strict();

export type TimeseriesQuery = z.infer<typeof timeseriesSchema>;
export type MessagesQuery = z.infer<typeof messagesSchema>;
export type UpdateChatInput = z.infer<typeof updateChatSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;
export type AssistantInput = z.infer<typeof assistantSchema>;
export type ListUsersInput = z.infer<typeof listUsersSchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type AdjustBalanceInput = z.infer<typeof adjustBalanceSchema>;
export type ListOrdersInput = z.infer<typeof listOrdersSchema>;
export type AdminCancelOrderInput = z.infer<typeof adminCancelOrderSchema>;
export type ListChatsInput = z.infer<typeof listChatsSchema>;
export type ListProductsInput = z.infer<typeof listProductsSchema>;
export type ListReviewsInput = z.infer<typeof listReviewsSchema>;
export type ListTransactionsInput = z.infer<typeof listTransactionsSchema>;
export type BroadcastInput = z.infer<typeof broadcastSchema>;
export type NotifyUserInput = z.infer<typeof notifyUserSchema>;
export type ListLogsInput = z.infer<typeof listLogsSchema>;
export const createFinanceSchema = z.object({
  kind: z.enum(['expense', 'income']),
  amount: z.number().int().min(1).max(100_000_000_000),
  category: z.string().trim().min(1).max(60),
  note: z.string().trim().max(300).default(''),
  date: z.coerce.date(),
});

export const updateFinanceSchema = createFinanceSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export type CreateFinanceInput = z.infer<typeof createFinanceSchema>;
export type UpdateFinanceInput = z.infer<typeof updateFinanceSchema>;
export type ListPaymentsInput = z.infer<typeof listPaymentsSchema>;
export type ApprovePaymentInput = z.infer<typeof approvePaymentSchema>;
export type RejectPaymentInput = z.infer<typeof rejectPaymentSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type DeleteUserInput = z.infer<typeof deleteUserSchema>;
