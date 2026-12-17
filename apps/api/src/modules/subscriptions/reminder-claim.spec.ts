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
        findMany: async ({ where }: any = {}) =>
          rows
            .filter((r) => !where || !('sentAt' in where) || r.sentAt === where.sentAt)
            .filter((r) => !where?.dueAt?.lte || r.dueAt <= where.dueAt.lte)
            .map((r) => ({ ...r })),
        // Mirrors the conditional update: only a row still unsent can be claimed.
        updateMany: async ({ where, data }: any) => {
          // The reaper's sweep: everything still 'sending' and older than the cutoff.
          if (where.channel === 'sending' && where.sentAt?.lt) {
            let count = 0;
            for (const row of rows) {
              if (row.channel === 'sending' && row.sentAt && row.sentAt < where.sentAt.lt) {
                Object.assign(row, data);
                count += 1;
              }
            }
            return { count };
          }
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

  // A claim is set before the send, so a process that dies mid-send leaves the row
  // claimed and never due again. Without the reaper that reminder is lost in
  // silence, which is worse than a duplicate because nobody finds out.
  it('gives back a claim left in sending by a crash, and sends it on the same run', async () => {
    const { service, delivery, rows } = harness();
    rows[0].sentAt = new Date(Date.now() - 20 * 60_000);
    rows[0].channel = 'sending';

    const result = await service.runReminders(new Date());

    expect(result.reaped).toBe(1);
    expect(delivery.send).toHaveBeenCalledTimes(1);
    expect(result.sent).toBe(1);
    expect(rows[0].channel).toBe('email');
  });

  it('leaves a claim alone while its send could still be in flight', async () => {
    const { service, delivery, rows } = harness();
    rows[0].sentAt = new Date(Date.now() - 60_000);
    rows[0].channel = 'sending';

    const result = await service.runReminders(new Date());

    expect(result.reaped).toBe(0);
    expect(delivery.send).not.toHaveBeenCalled();
    expect(rows[0].channel).toBe('sending');
  });
});
