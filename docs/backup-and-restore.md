# Backup and restore

What protects the production database, what "success" means, what to do when it
fails, and where the key lives. Written down so it does not live in one agent's
head.

## What the job does

Once a day, from the accounts agent's own schedule:

1. **Dump.** `node dump4.mjs` reads the live database through the driver and
   writes a gzipped SQL file to `/downloads/backups/stylek-<UTC stamp>.sql.gz`.
   `pg_dump` 14 cannot read a Postgres 18 server, which is why this is a small
   script of our own rather than `pg_dump`. Tables are written parents-first and
   rows are batched 100 to a statement, so a restore is a few statements per
   table rather than one round trip per row.
2. **Encrypt.** `openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt` with the
   passphrase file. Only the `.enc` ever leaves the box.
3. **Store.** The `.enc` is sent to the agent mailbox (`6k0yh5@mail.instinct.com`),
   which is a different account from the database. The last 7 dumps and their
   `.enc` copies are kept, older ones deleted.
4. **Verify.** Success means **fetched back, decrypted and compared**, not
   "sent": the job downloads the attachment out of the mailbox, decrypts it, and
   `cmp`s it byte for byte against the file it made. A job that cannot do that
   has failed, loudly.

## Where the key lives

Two places, and nowhere else:

- **On the box**: `/downloads/backups/stylek-backup.key`, permissions 600, 64 hex
  characters, no trailing newline.
- **With the owner**: a vault login entry named "STYLEK backup passphrase". The
  vault filled it from the key file itself, so the copy is byte-exact. Only he
  can read it; nobody on our side can.

Render was tried as a third home and **dropped on 2026-12-17**: neither the
masked environment variable nor a secret file persisted a value through the
dashboard (two routes, both "saved", both wrong, proven by the check below). Do
not describe Render as holding the key, and do not spend another evening on it.

## Checking the key

`scripts/backup-key-check.sh` in the repo. It runs on the box that holds the key,
needs no network, and prints PASS or FAIL:

```bash
scripts/backup-key-check.sh                                  # the working key against the newest dump
scripts/backup-key-check.sh /path/to/other.key /path/to/dump.sql.gz
```

It decrypts the newest `.enc` and `cmp`s the result against the `.sql.gz` it came
from, so PASS means the key really is the key that encrypted that dump. There is
no HTTP route for this and there should not be: a route that answers "does this
key decrypt this blob" is a decryption oracle for anyone who can reach it, and
nothing off this box needs to ask the question.

## Restoring

1. Decrypt: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in <dump>.enc -out <dump>.sql.gz -pass file:<key>`.
2. Build the schema from the repo, not from the dump:
   `npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > schema.sql`.
3. Create a scratch database and apply `schema.sql`.
4. Load the data, skipping the `_prisma_migrations` lines: they are Prisma's
   bookkeeping and the table lives outside the `public` schema the dump targets.
5. Compare counts with production before pointing anything at it:
   `users`, `businesses`, `branches`, `services`, `bookings`, `reviews`,
   `otp_challenges`, `ads`.
6. Drop the scratch database.

A full run of this on 2026-12-17 restored 41 tables and 1,626 rows and matched
live production table for table.

## When it fails

- **No dump for the day.** The schedule did not fire or the job did not run.
  Check the schedule first; a daily job needs no relevance filter, and one that
  skips silently is worse than none.
- **The mailbox does not give the copy back.** The mailbox is not a backup
  destination then. Say so and stop retrying nightly.
- **The key is lost but the database is alive** (the case that actually
  happens): rotate. Generate a fresh passphrase, write it to the key file, issue
  the owner a new vault copy, and re-dump. Nothing is lost; the old ciphertext
  in the mailbox becomes unreadable and is deleted. A lost key is a re-dump, not
  a disaster.
- **The key is lost and the database is gone at the same time.** Then the owner
  is the only way back in: he holds the vault copy. This is why handing him that
  link matters.

## Limits, stated plainly

- The daily schedule runs as a wake on the accounts agent. It lives exactly as
  long as that agent does. Making it outlive the agent means a scheduled job on
  a service, which costs money and needs a decision.
- The mailbox is a transport, not a backup service: it is private and it has
  given every copy back so far, but it has no retention guarantee.
- A proper offsite store (Backblaze B2 at $6.95/TB with the first 10 GB free, or
  S3) would cost about nothing at our size and needs a card on file. Not bought.

## The lapse sweep

`POST /api/internal/jobs/booking-expiry` expires holds the branch never answered
and tells the customer. It is called by the accounts agent's own schedule every
ten minutes, not by GitHub: no plaintext job token exists in the environment or
in a dashboard field, and the only repository secrets are the two derived
reminder tokens below, never `JWT_SECRET`.

The caller computes the token instead of storing it:

```bash
TOKEN=$(printf 'stylek-jobs:booking-expiry' | openssl dgst -sha256 -hmac "$JWT_SECRET" -r | cut -d' ' -f1)
curl -s -X POST https://stylek-api.onrender.com/api/internal/jobs/booking-expiry -H "x-jobs-token: $TOKEN"
```

A wrong or missing token answers 404. The lazy sweep inside the availability and
my-bookings reads stays as the safety net between runs.

## The reminder scans

Two more jobs run on the same clock and the same token scheme. Both are called
hourly by `.github/workflows/reminder-scans.yml` (on the hour plus five minutes,
with `workflow_dispatch` for a hand-run), and by the accounts agent's own
schedule as a second caller. Neither scan has a lazy fallback the way booking
expiry does: a reminder that nobody triggers is a notice the customer never
gets, so the caller is in the repository rather than in a session that can end.
The workflow holds the two derived tokens as repository secrets
(`STYLEK_JOBS_TOKEN_SUBSCRIPTION_REMINDERS`, `STYLEK_JOBS_TOKEN_APPOINTMENT_REMINDERS`),
not `JWT_SECRET`, and a leaked one can only trigger an idempotent scan.

> Rotating `JWT_SECRET` breaks both of those tokens the moment it changes, and
> nothing says so: every scan then answers 404 (a wrong token is
> indistinguishable from a missing route) and the workflow fails at :05 every
> hour without naming the cause. After any rotation, derive both tokens again
> and update the two repository secrets before the next hour.

| Job | Endpoint | Scope in the token | Cadence |
| --- | --- | --- | --- |
| Appointment reminders | `POST /api/internal/jobs/appointment-reminders` | `stylek-jobs:appointment-reminders` | hourly (GitHub) |
| Subscription reminders | `POST /api/internal/jobs/subscription-reminders` | `stylek-jobs:subscription-reminders` | hourly (GitHub) |

Each scan is idempotent, so a manual run or a retry never sends the same
reminder twice, and the two share one schedule entry because they are due at
the same moment.

The caller derives the token per job; a token derived for one scope is refused
by the others, and a wrong or missing token answers 404:

```bash
token() { printf "stylek-jobs:$1" | openssl dgst -sha256 -hmac "$JWT_SECRET" -r | cut -d' ' -f1; }
curl -s -X POST https://stylek-api.onrender.com/api/internal/jobs/appointment-reminders -H "x-jobs-token: $(token appointment-reminders)"
curl -s -X POST https://stylek-api.onrender.com/api/internal/jobs/subscription-reminders -H "x-jobs-token: $(token subscription-reminders)"
```

## Who calls the scans

Three callers, on purpose, because a scan that nobody triggers is a customer who
hears nothing. All of them are safe to run at the same moment: each reminder row
is claimed with a conditional update before anything is sent, a failed send
releases the claim, and the guest purge deletes by condition so running it twice
removes the same row once.

The hourly sweep does two jobs, not one. It expires requests a branch never
answered, and it completes bookings the clock has finished: status confirmed,
approaching or in_service, slot time plus the service's own length plus a grace
that is `BOOKING_AUTOCOMPLETE_GRACE_HOURS` (two hours by default) behind us. That
is deliberate: before it, a booking only completed when the owner tapped, so a
centre that never taps leaves every booking confirmed for ever, no review can be
left, and the customer's list shows last week as still booked. Nothing is pushed
or mailed when a booking completes itself, because nothing happened to the person
worth telling. A centre that realises nobody turned up can still mark no-show
afterwards: a completed booking may become no_show, which is a correction rather
than a new booking, and it is recorded with its own reason.

The claim is never allowed to become the reason a reminder disappears. On the
subscription path a row still marked `sending` fifteen minutes later is given
back to unsent and retried by the next scan: a send is one mail round trip and
the scan runs hourly, so fifteen minutes is far longer than any send still in
flight and far shorter than the next scan. The appointment path claims its
moment by inserting the row, so when the push fails it deletes that row and the
next scan claims it again; when the push went out but the row could not be
marked, the claim stays on purpose, because releasing it there is how the same
push goes out twice.

An appointment row therefore carries a `state`: `claimed` from the moment the
row is inserted until the push is confirmed, then `sent`. That is what makes a
claim abandoned by a crash distinguishable from a delivery, and it is the only
thing the reaper acts on: rows still `claimed` after the same fifteen minutes
are deleted, which gives the moment back to the next scan, while a `sent` row is
never touched. Both scans' answers carry `reaped` so a released claim is visible
in the response rather than only in the log.

1. cron-job.org, the primary. Account: the STYLEK monitor entry in the vault.
   - STYLEK subscription reminders, POST /api/internal/jobs/subscription-reminders,
     hourly at :05, header `x-jobs-token` derived for `stylek-jobs:subscription-reminders`.
   - STYLEK appointment reminders, POST /api/internal/jobs/appointment-reminders,
     hourly at :05, token derived for `stylek-jobs:appointment-reminders`.
   - STYLEK guest purge, POST /api/internal/jobs/guest-purge, hourly at :05, token
     derived for `stylek-jobs:guest-purge`.
   All three fire in the same minute on purpose: the database compute wakes once
   for the three calls instead of three times, and each wake costs about five
   minutes of the free Neon allowance. An earlier version ran the two reminder
   scans every fifteen minutes, which alone measured at four CU-hours a day.
   - STYLEK API keep-awake, GET /api/auth/config, every 5 minutes. That route
     answers from memory and never touches the database, which is deliberate:
     the database is allowed to suspend so the free compute allowance lasts.
     Any liveness check on this service must use /api/auth/config and never
     /api/health, because /api/health runs SELECT 1 and every such touch keeps
     the Neon compute awake for about five minutes.
2. GitHub Actions, `.github/workflows/reminder-scans.yml`, hourly at :05, the same
   three endpoints with the derived tokens in repository secrets. It is the
   second caller and not the only one because GitHub's scheduler on this
   repository runs late: a */10 workflow measured at 16:24, 17:10 and 17:52, and
   the first scheduled reminder fire never arrived at all.
3. The accounts agent's own schedule, hourly, for the same three scans plus the
   uptime check.

Evidence that any of them ran is `public.job_runs`: one row per call with the
counts the scan produced. Silence there is the failure to look for.

### The two sleeps are different knobs

Render and Neon sleep on different rules, and confusing the two costs either
money or the first impression.

| | Neon (database) | Render (API) |
| --- | --- | --- |
| Sleeps after | 5 minutes idle | about 15 minutes idle |
| What waking costs | compute hours from the 100-a-month Free allowance | nothing, just a cold start of about 50 seconds |
| What it protects | the allowance that keeps the database answering at all | the first screen a centre owner or a customer at a counter opens |
| What breaks if the protection is removed | the database suspends until the next billing period | the first open after a quiet spell takes about 50 seconds |

So the database jobs above are deliberately few and bunched into one minute an
hour: every touch keeps Neon awake about five minutes, and 100 CU-hours a month
is a hard stop. The keep-awake job is deliberately frequent and deliberately
points at `/api/auth/config`, which answers from memory and never touches the
database: it keeps Render warm without waking Neon.

Do not remove or lengthen the keep-awake as part of trimming database cost. It
trades a slow first open for nothing, and the slow first open is the worse
failure at launch.

The cold start itself is documented by Render at about 50 seconds rather than
measured here. That is deliberate: measuring it means disabling the keep-awake
and leaving a window where the first person to open the app waits, and the
number would not change any decision, because the keep-awake stays either way.
An unmeasured number with an honest reason is better than one bought at that
price.

Rotating `JWT_SECRET` breaks every one of these at once, because every token is
derived from it: recompute the three tokens, update the cron-job.org headers and
the GitHub secrets, then let one fire and check `job_runs` before walking away.

## The push credential

Firebase Cloud Messaging needs the service account key, and the key never lives
in a repository file, a database row or a message. It is a Render Secret File on
the API service, named `firebase-service-account.json`, which Render writes into
the container at `/etc/secrets/firebase-service-account.json` at boot and keeps
across deploys and restarts. One ordinary environment variable points at it:

    FCM_SERVICE_ACCOUNT_FILE=/etc/secrets/firebase-service-account.json

The API reads that file once at boot. If it is missing or unparseable the API
does not crash and does not pretend: `/api/auth/config` answers
`pushConfigured: false`, the devices list answers the same, and every send is a
no-op. `FCM_SERVICE_ACCOUNT_JSON` still works for a local run, but it is not the
production path: a masked environment field refused automation twice, and a
mounted file avoids that whole class of failure.

Rotating the key means replacing the secret file's contents and deploying; the
old key keeps working until then, because the file is read at boot.

## The guest purge

`POST /api/internal/jobs/guest-purge` deletes guest customer rows that never
became a booking, older than 30 days. It is the third step of the same hourly
workflow, with its own token scope (`stylek-jobs:guest-purge`) and its own
repository secret.

Why it exists: a guest row is written moments before a QR booking so a person
can book without an account. If that booking never happens, the row belongs to
nobody, no screen shows it, no route can delete it, and nothing would ever
remove it. Why 30 days: the row is created seconds before its booking, so a
month is far past any race, and still short enough that one centre trying the
app once does not leave rows behind forever. Rows that own a business or hold a
queue entry are never touched.

How a person sees it: `job_runs` has a `guest-purge` row after every run with
`{"deleted":n,"cutoff":...}`, so a purge that stops running shows up as a stale
job rather than as silence.

Both answer `201` with a small count object (`{"due":n,"sent":n,...}` and
`{"due":n,"sent":n,"skipped":n,"failed":n,"pushConfigured":bool}`). A `201` with
`due: 0` means the scan ran and found nothing to send; it does not prove a
reminder would go out, which is why the first real one is watched by hand.

**What the numbers mean.** `pushConfigured: false` on the appointment scan means
push is not configured on this service, so that scan finds its reminders and
cannot deliver them. Until push is configured, appointment reminders are
computed and silent.

**When a scan has not run.** Nothing breaks immediately: the reads that matter
(appointment lists, subscription state) compute the same facts when a screen
loads, so a missed run delays a notice rather than losing it. But a long gap
means a centre can lapse with no warning and drop off every public surface, and
customers can miss their times. Check the schedule first, then run the scan by
hand with the curl above and read the counts.

**The schedule lives on one agent.** All three scans, and the daily backup, run
as wakes on the accounts agent. They live exactly as long as that agent does. If
the agent is retired, these jobs stop silently, and the recovery is the same as
for the backup: run them by hand from a machine that holds `JWT_SECRET`, and put
them somewhere that outlives the agent before relying on them.

## Asking the database whether a job ran

Each of the three scans writes a row to `job_runs` when it runs: the job name,
when, and the counts it answered. So "did it run" is a query, not a memory:

```sql
-- Last run per job, and how long ago that was.
SELECT job, max(ran_at) AS last_run, now() - max(ran_at) AS ago, count(*) AS runs_today
FROM job_runs
WHERE ran_at > now() - interval '1 day'
GROUP BY job ORDER BY job;
```

Expected cadence: `booking-expiry` every ten minutes, `subscription-reminders`
and `appointment-reminders` every hour. A job whose last run is older than twice
its cadence is not running. The uptime check runs this query on every wake and
reports a job that has gone quiet, which is what turns "it ran once" into "it
still runs".

A refusal never writes a row: a wrong token answers 404 and leaves no trace,
because the caller was not the job. A row means the scan actually executed.
