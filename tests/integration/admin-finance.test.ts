import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../src/app';
import { User } from '../../src/modules/user/user.model';
import { Transaction } from '../../src/modules/wallet/transaction.model';
import {
  PaymentProvider,
  TransactionStatus,
  TransactionType,
  UserRole,
} from '../../src/common/types';
import { issueTokenPair } from '../../src/common/utils/token';
import { makeMaster, nextPhone } from '../helpers/factories';

const PREFIX = '/api/v1';

const bearer = (id: string, role: UserRole): string =>
  `Bearer ${issueTokenPair(id, role).accessToken}`;

describe('admin finance ledger', () => {
  let app: Express;
  let auth: string;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(async () => {
    const admin = await User.create({
      phone: nextPhone(),
      passwordHash: 'admin-secret',
      firstName: 'Bosh',
      lastName: 'Admin',
      role: UserRole.ADMIN,
      acceptedRulesAt: new Date(),
    });
    auth = bearer(admin.id as string, UserRole.ADMIN);
  });

  const add = (body: Record<string, unknown>) =>
    request(app).post(`${PREFIX}/admin/finance`).set('Authorization', auth).send(body);

  it('adds, edits and deletes entries, and works out the profit with app fees', async () => {
    const hosting = await add({ kind: 'expense', amount: 120_000, category: 'Server', date: '2026-10-05' });
    expect(hosting.status).toBe(201);
    await add({ kind: 'expense', amount: 80_000, category: 'Reklama', date: '2026-11-10' });
    await add({ kind: 'income', amount: 50_000, category: 'Hamkorlik', date: '2026-11-12' });

    const master = await makeMaster();
    await Transaction.create({
      user: master._id,
      type: TransactionType.ORDER_FEE,
      status: TransactionStatus.SUCCESS,
      provider: PaymentProvider.BALANCE,
      amount: -30_000,
    });

    const report = await request(app).get(`${PREFIX}/admin/finance`).set('Authorization', auth);
    expect(report.status).toBe(200);
    expect(report.body.data.totals).toEqual({
      expense: 200_000,
      income: 50_000,
      platform: 30_000,
      profit: -120_000,
    });
    expect(report.body.data.entries).toHaveLength(3);
    expect(report.body.data.months[0]).toMatchObject({ month: '2026-10', expense: 120_000, profit: -120_000 });

    const id = hosting.body.data.id as string;
    const edited = await request(app)
      .patch(`${PREFIX}/admin/finance/${id}`)
      .set('Authorization', auth)
      .send({ amount: 100_000 });
    expect(edited.status).toBe(200);
    expect(edited.body.data.amount).toBe(100_000);

    const removed = await request(app).delete(`${PREFIX}/admin/finance/${id}`).set('Authorization', auth);
    expect(removed.status).toBe(204);

    const after = await request(app).get(`${PREFIX}/admin/finance`).set('Authorization', auth);
    expect(after.body.data.totals.expense).toBe(80_000);
  });

  it('rejects bad input and non-admins', async () => {
    expect((await add({ kind: 'expense', amount: -5, category: 'X', date: '2026-11-01' })).status).toBe(422);
    expect((await add({ kind: 'gift', amount: 5, category: 'X', date: '2026-11-01' })).status).toBe(422);

    const master = await makeMaster();
    const denied = await request(app)
      .get(`${PREFIX}/admin/finance`)
      .set('Authorization', bearer(master.id as string, UserRole.MASTER));
    expect(denied.status).toBe(403);
  });
});
