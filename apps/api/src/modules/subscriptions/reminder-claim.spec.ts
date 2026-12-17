import { SubscriptionsService } from './subscriptions.service';

/**
 * Three callers can now fire the reminder scan in the same minute: the
 * repository workflow, the cron service and the agent's own wake. This is the
 * test that says the owner does not get the same mail twice when they collide.
 */
describe('subscription reminder scan with two callers at once', () => {
  function harness() {
    const rows: any[] = [
      {
        id: 'r1',
        businessId: 'b1',
        subscriptionId: 's1',
        kind: 'd3',
        dueAt: new Date(Date.now() - 60_000),
        sentAt: null,
        channel: null,
        business: { id: 'b1', nameAr: 'centre', owner: { id: 'u1', email: 'owner@example.com', fullName: 'owner' } },
      },
    ];
    const prisma = {
      subscriptionReminder: {
        findMany: async () => rows.map((r) => ({ ...r })),
        // Mirrors the conditional update: only a row still unsent can be claimed.
        updateMany: async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id);
          if (!row) return { count: 0 };
          if ('sentAt' in where && where.sentAt === null && row.sentAt !== null) return { count: 0 };
          Object.assign(row, data);
          return { count: 1 };
        },
        update: async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id);
          Object.assign(row, data);
          return row;
        },
      },
      businessSubscription: { findUnique: async () => null },
    };
    const delivery = {
      send: jest.fn(async () => {
        // A real mail takes time; that window is where a second scan used to slip in.
        await new Promise((resolve) => setTimeout(resolve, 25));
        return { delivered: true, channel: 'email' };
      }),
    };
    const push = { subscriptionReminder: async () => undefined };
    const service = new SubscriptionsService(prisma as any, {} as any, {} as any, delivery as any, push as any);
    return { service, delivery, rows };
  }

  it('sends one mail, not two, and leaves the row marked sent once', async () => {
    const { service, delivery, rows } = harness();
    const [first, second] = await Promise.all([service.runReminders(new Date()), service.runReminders(new Date())]);

    expect(delivery.send).toHaveBeenCalledTimes(1);
    expect(first.sent + second.sent).toBe(1);
    expect(rows[0].sentAt).not.toBeNull();
    expect(rows[0].channel).toBe('email');
  });

  it('releases the claim when the send fails, so the next run tries again', async () => {
    const { service, delivery, rows } = harness();
    delivery.send.mockImplementationOnce(async () => ({ delivered: false, channel: 'none' }));
    const result = await service.runReminders(new Date());

    expect(result.failed).toBe(1);
    expect(rows[0].sentAt).toBeNull();
    expect(rows[0].channel).toBeNull();
  });
});
