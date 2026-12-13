#!/usr/bin/env node
/**
 * Removes the demo fixtures from a database: the ten fixture accounts, the two
 * demo businesses with everything under them, and the rows that hang off the
 * fixture users. Built to be read before it is run.
 *
 *   node apps/api/scripts/purge-fixtures.mjs              # plan only, changes nothing
 *   node apps/api/scripts/purge-fixtures.mjs --yes        # run it
 *   node apps/api/scripts/purge-fixtures.mjs --keep +201000000001   # keep one account
 *
 * Order matters and is not cosmetic:
 *   bookings.service_id is ON DELETE RESTRICT, and so are bookings.customer_user_id
 *   and businesses.owner_user_id. So bookings go before services, businesses go
 *   before their owner, and users go last.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Client } = require('pg');

const run = process.argv.includes('--yes');
const keepIdx = process.argv.indexOf('--keep');
const keepPhone = keepIdx > -1 ? process.argv[keepIdx + 1] : null;

const url = process.env.DATABASE_URL ?? readFileSync('/tmp/neon-clean.txt', 'utf8').trim();

const FIXTURE_PHONES = [
  '+201000000001', '+201000000002', '+201000000003', '+201000000004', '+201000000005',
  '+201000000006', '+201000000007', '+201000000008', '+201000000009', '+201000000010',
].filter((p) => p !== keepPhone);

const plan = async (c) => {
  const users = (await c.query(
    `SELECT id, phone, full_name FROM users
     WHERE phone = ANY($1::text[]) OR email LIKE '%@fixture.invalid'
     ORDER BY phone`,
    [FIXTURE_PHONES],
  )).rows;
  const userIds = users.map((u) => u.id);

  const businesses = (await c.query(
    `SELECT id, name_ar FROM businesses
     WHERE owner_user_id = ANY($1::uuid[]) OR name_ar LIKE '[بيانات تجريبية]%'
     ORDER BY name_ar`,
    [userIds.length ? userIds : ['00000000-0000-0000-0000-000000000000']],
  )).rows;
  const businessIds = businesses.map((b) => b.id);

  const branches = (await c.query(
    `SELECT id FROM branches WHERE business_id = ANY($1::uuid[])`,
    [businessIds.length ? businessIds : ['00000000-0000-0000-0000-000000000000']],
  )).rows.map((r) => r.id);

  const count = async (sql, params) => (await c.query(sql, params)).rows[0].count;
  const anyOf = (ids) => (ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);

  return {
    users,
    businesses,
    branches,
    counts: {
      reviews: await count(`SELECT count(*) FROM reviews WHERE branch_id = ANY($1::uuid[]) OR customer_user_id = ANY($2::uuid[])`, [anyOf(branches), anyOf(userIds)]),
      booking_events: await count(`SELECT count(*) FROM booking_events WHERE booking_id IN (SELECT id FROM bookings WHERE branch_id = ANY($1::uuid[]))`, [anyOf(branches)]),
      payments: await count(`SELECT count(*) FROM payments WHERE branch_id = ANY($1::uuid[])`, [anyOf(branches)]),
      queue_entries: await count(`SELECT count(*) FROM queue_entries WHERE branch_id = ANY($1::uuid[])`, [anyOf(branches)]),
      bookings: await count(`SELECT count(*) FROM bookings WHERE branch_id = ANY($1::uuid[]) OR customer_user_id = ANY($2::uuid[])`, [anyOf(branches), anyOf(userIds)]),
      appointment_slots: await count(`SELECT count(*) FROM appointment_slots WHERE branch_id = ANY($1::uuid[])`, [anyOf(branches)]),
      employee_services: await count(`SELECT count(*) FROM employee_services WHERE employee_id IN (SELECT id FROM employees WHERE branch_id = ANY($1::uuid[]))`, [anyOf(branches)]),
      employees: await count(`SELECT count(*) FROM employees WHERE branch_id = ANY($1::uuid[])`, [anyOf(branches)]),
      services: await count(`SELECT count(*) FROM services WHERE branch_id = ANY($1::uuid[])`, [anyOf(branches)]),
      branch_working_hours: await count(`SELECT count(*) FROM branch_working_hours WHERE branch_id = ANY($1::uuid[])`, [anyOf(branches)]),
      branch_holidays: await count(`SELECT count(*) FROM branch_holidays WHERE branch_id = ANY($1::uuid[])`, [anyOf(branches)]),
      branch_payment_details: await count(`SELECT count(*) FROM branch_payment_details WHERE branch_id = ANY($1::uuid[])`, [anyOf(branches)]),
      branch_categories: await count(`SELECT count(*) FROM branch_categories WHERE branch_id = ANY($1::uuid[])`, [anyOf(branches)]),
      branch_subscriptions: await count(`SELECT count(*) FROM branch_subscriptions WHERE branch_id = ANY($1::uuid[])`, [anyOf(branches)]),
      favorites: await count(`SELECT count(*) FROM favorites WHERE branch_id = ANY($1::uuid[]) OR user_id = ANY($2::uuid[])`, [anyOf(branches), anyOf(userIds)]),
      ads: await count(`SELECT count(*) FROM ads WHERE business_id = ANY($1::uuid[])`, [anyOf(businessIds)]),
      user_roles: await count(`SELECT count(*) FROM user_roles WHERE user_id = ANY($1::uuid[]) OR business_id = ANY($2::uuid[]) OR branch_id = ANY($3::uuid[])`, [anyOf(userIds), anyOf(businessIds), anyOf(branches)]),
      business_subscriptions: await count(`SELECT count(*) FROM business_subscriptions WHERE business_id = ANY($1::uuid[])`, [anyOf(businessIds)]),
      refresh_tokens: await count(`SELECT count(*) FROM refresh_tokens WHERE user_id = ANY($1::uuid[])`, [anyOf(userIds)]),
      notifications: await count(`SELECT count(*) FROM notifications WHERE user_id = ANY($1::uuid[])`, [anyOf(userIds)]),
      idempotency_keys: await count(`SELECT count(*) FROM idempotency_keys WHERE user_id = ANY($1::uuid[])`, [anyOf(userIds)]),
      branches: branches.length,
      businesses: businesses.length,
      users: users.length,
    },
  };
};

const main = async () => {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const p = await plan(c);
  console.log(JSON.stringify({ mode: run ? 'RUN' : 'PLAN', keepPhone, ...p }, null, 1));

  if (!run) {
    console.log('\nNothing changed. Add --yes to run it.');
    await c.end();
    return;
  }

  const userIds = p.users.map((u) => u.id);
  const businessIds = p.businesses.map((b) => b.id);
  const branchIds = p.branches;
  const anyOf = (ids) => (ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);

  await c.query('BEGIN');
  const del = async (label, sql, params) => {
    const r = await c.query(sql, params);
    console.log(`${label}: ${r.rowCount}`);
  };

  await del('reviews', `DELETE FROM reviews WHERE branch_id = ANY($1::uuid[]) OR customer_user_id = ANY($2::uuid[])`, [anyOf(branchIds), anyOf(userIds)]);
  await del('booking_events', `DELETE FROM booking_events WHERE booking_id IN (SELECT id FROM bookings WHERE branch_id = ANY($1::uuid[]))`, [anyOf(branchIds)]);
  await del('payments', `DELETE FROM payments WHERE branch_id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('queue_entries', `DELETE FROM queue_entries WHERE branch_id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('bookings', `DELETE FROM bookings WHERE branch_id = ANY($1::uuid[]) OR customer_user_id = ANY($2::uuid[])`, [anyOf(branchIds), anyOf(userIds)]);
  await del('appointment_slots', `DELETE FROM appointment_slots WHERE branch_id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('employee_services', `DELETE FROM employee_services WHERE employee_id IN (SELECT id FROM employees WHERE branch_id = ANY($1::uuid[]))`, [anyOf(branchIds)]);
  await del('employees', `DELETE FROM employees WHERE branch_id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('services', `DELETE FROM services WHERE branch_id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('branch_working_hours', `DELETE FROM branch_working_hours WHERE branch_id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('branch_holidays', `DELETE FROM branch_holidays WHERE branch_id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('branch_payment_details', `DELETE FROM branch_payment_details WHERE branch_id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('branch_categories', `DELETE FROM branch_categories WHERE branch_id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('branch_subscriptions', `DELETE FROM branch_subscriptions WHERE branch_id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('favorites', `DELETE FROM favorites WHERE branch_id = ANY($1::uuid[]) OR user_id = ANY($2::uuid[])`, [anyOf(branchIds), anyOf(userIds)]);
  await del('ads', `DELETE FROM ads WHERE business_id = ANY($1::uuid[])`, [anyOf(businessIds)]);
  await del('user_roles', `DELETE FROM user_roles WHERE user_id = ANY($1::uuid[]) OR business_id = ANY($2::uuid[]) OR branch_id = ANY($3::uuid[])`, [anyOf(userIds), anyOf(businessIds), anyOf(branchIds)]);
  await del('business_subscriptions', `DELETE FROM business_subscriptions WHERE business_id = ANY($1::uuid[])`, [anyOf(businessIds)]);
  await del('branches', `DELETE FROM branches WHERE id = ANY($1::uuid[])`, [anyOf(branchIds)]);
  await del('businesses', `DELETE FROM businesses WHERE id = ANY($1::uuid[])`, [anyOf(businessIds)]);
  await del('refresh_tokens', `DELETE FROM refresh_tokens WHERE user_id = ANY($1::uuid[])`, [anyOf(userIds)]);
  await del('notifications', `DELETE FROM notifications WHERE user_id = ANY($1::uuid[])`, [anyOf(userIds)]);
  await del('idempotency_keys', `DELETE FROM idempotency_keys WHERE user_id = ANY($1::uuid[])`, [anyOf(userIds)]);
  await del('users', `DELETE FROM users WHERE id = ANY($1::uuid[])`, [anyOf(userIds)]);
  await c.query('COMMIT');

  const left = (await c.query(
    `SELECT (SELECT count(*) FROM users) users, (SELECT count(*) FROM businesses) businesses,
            (SELECT count(*) FROM branches) branches, (SELECT count(*) FROM bookings) bookings,
            (SELECT count(*) FROM services) services`,
  )).rows[0];
  console.log('left behind:', JSON.stringify(left));
  await c.end();
};

main().catch((e) => {
  console.error('FAILED:', e.message);
  process.exit(1);
});
