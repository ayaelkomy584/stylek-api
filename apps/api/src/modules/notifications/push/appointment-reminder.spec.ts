import { AppointmentReminderService } from './appointment-reminder.service';

/**
 * The appointment path claims its moment by inserting the row, so the claim is
 * the row's existence. That makes the failure mode the mirror image of a double
 * send: if the push fails and the claim stays, the customer never hears that
 * moment and nothing anywhere says so. These tests hold the claim to that.
 */
describe('appointment reminder claim', () => {
  const booking = {
    id: 'bk1',
    customerUserId: 'u1',
    scheduledAt: new Date(Date.now() + 3_600_000),
    status: 'confirmed',
    businessId: 'b1',
    branchId: 'br1',
    service: { nameAr: 'service' },
    branch: { nameAr: 'branch', timezone: 'Africa/Cairo', business: { nameAr: 'centre' } },
    employee: { user: { fullName: 'employee' } },
  };

  function harness() {
    const rows: any[] = [];
    const prisma = {
      booking: {
        // Only the day-before moment is inside the window for this test, so each
        // run touches one moment and the assertions stay about one row.
        findMany: async ({ where }: any) =>
          where.appointmentReminders.none.kind === 'd1' && !rows.some((r) => r.kind === 'd1') ? [booking] : [],
      },
      appointmentReminder: {
        create: async ({ data }: any) => {
          if (rows.some((r) => r.bookingId === data.bookingId && r.kind === data.kind)) throw new Error('unique');
          rows.push({ ...data, sentAt: null, createdAt: new Date() });
          return data;
        },
        deleteMany: async ({ where }: any) => {
          const before = rows.length;
          for (let i = rows.length - 1; i >= 0; i -= 1) {
            const row = rows[i];
            // The reaper asks by state and age, never by booking.
            if (where.state !== undefined && where.bookingId === undefined) {
              if (row.state === where.state && row.createdAt < where.createdAt.lt) rows.splice(i, 1);
              continue;
            }
            const sentMatches = where.sentAt === undefined || row.sentAt === where.sentAt;
            if (row.bookingId === where.bookingId && row.kind === where.kind && sentMatches) rows.splice(i, 1);
          }
          return { count: before - rows.length };
        },
        update: async ({ where, data }: any) => {
          const row = rows.find(
            (r) => r.bookingId === where.bookingId_kind.bookingId && r.kind === where.bookingId_kind.kind,
          );
          if (!row) throw new Error('not found');
          Object.assign(row, data);
          return row;
        },
      },
    };
    const push = { isConfigured: () => true, appointmentReminder: jest.fn(async () => undefined) };
    const service = new AppointmentReminderService(prisma as any, push as any);
    return { service, push, rows };
  }

  it('releases the claim when the push fails, so the next scan tries again', async () => {
    const { service, push, rows } = harness();
    push.appointmentReminder.mockRejectedValueOnce(new Error('fcm down'));

    const first = await service.run(new Date());
    expect(first.failed).toBe(1);
    expect(first.sent).toBe(0);
    // The claim is gone, which is what makes the moment claimable again.
    expect(rows.filter((r) => r.kind === 'd1')).toHaveLength(0);

    const second = await service.run(new Date());
    expect(second.failed).toBe(0);
    expect(second.sent).toBe(1);
    expect(push.appointmentReminder).toHaveBeenCalledTimes(2);
    const row = rows.find((r) => r.kind === 'd1');
    expect(row).toBeDefined();
    expect(row!.sentAt).not.toBeNull();
  });

  it('keeps the claim when the push went out but the row could not be marked', async () => {
    const { service, rows } = harness();
    const update = jest
      .spyOn((service as any).prisma.appointmentReminder, 'update')
      .mockRejectedValueOnce(new Error('write failed'));

    const first = await service.run(new Date());
    expect(first.sent).toBe(1);
    expect(first.failed).toBe(0);
    expect(update).toHaveBeenCalledTimes(1);
    // Still claimed on purpose: releasing it here would send the same push twice.
    expect(rows.filter((r) => r.kind === 'd1')).toHaveLength(1);

    const second = await service.run(new Date());
    expect(second.sent).toBe(0);
    expect(second.due).toBe(0);
  });

  // The claim is the row, so a process that dies between the insert and the push
  // leaves that moment taken forever and the customer never hears it. The reaper
  // gives back exactly those rows, and only those.
  it('releases a claim left behind by a crash, and sends that moment on the same run', async () => {
    const { service, push, rows } = harness();
    rows.push({
      bookingId: booking.id,
      kind: 'd1',
      state: 'claimed',
      sentAt: null,
      createdAt: new Date(Date.now() - 20 * 60_000),
    });

    const result = await service.run(new Date());

    expect(result.reaped).toBe(1);
    expect(push.appointmentReminder).toHaveBeenCalledTimes(1);
    expect(result.sent).toBe(1);
    const row = rows.find((r) => r.kind === 'd1');
    expect(row).toBeDefined();
    expect(row!.state).toBe('sent');
    expect(row!.sentAt).not.toBeNull();
  });

  it('does not release a claim whose push went out, so nothing is sent twice', async () => {
    const { service, push, rows } = harness();
    rows.push({
      bookingId: booking.id,
      kind: 'd1',
      state: 'sent',
      sentAt: new Date(Date.now() - 20 * 60_000),
      createdAt: new Date(Date.now() - 20 * 60_000),
    });

    const result = await service.run(new Date());

    expect(result.reaped).toBe(0);
    expect(push.appointmentReminder).not.toHaveBeenCalled();
    expect(rows.filter((r) => r.kind === 'd1')).toHaveLength(1);
  });

  it('sends nothing and claims nothing when push is not configured', async () => {
    const { service, push, rows } = harness();
    push.isConfigured = () => false;

    const result = await service.run(new Date());
    expect(result.pushConfigured).toBe(false);
    expect(push.appointmentReminder).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });
});
