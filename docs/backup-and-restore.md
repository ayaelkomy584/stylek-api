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

## Checking a key without reading it

`POST /api/internal/jobs/backup-key-check` (header `x-jobs-token`) takes an
OpenSSL-format blob and the SHA-256 of the plaintext it should decrypt to, and
answers pass or fail. It never returns the passphrase or the plaintext. Use it
whenever a key is in doubt:

```bash
printf 'STYLEK-BACKUP-KEY-CHECK-%s' "$(date -u +%Y%m%dT%H%M%SZ)" > /tmp/check.txt
openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in /tmp/check.txt -out /tmp/check.enc -pass file:/downloads/backups/stylek-backup.key
curl -s -X POST https://stylek-api.onrender.com/api/internal/jobs/backup-key-check \
  -H 'content-type: application/json' -H "x-jobs-token: $JOBS_TOKEN" \
  -d "{\"blobBase64\":\"$(base64 -w0 /tmp/check.enc)\",\"expectSha256\":\"$(sha256sum /tmp/check.txt | cut -d' ' -f1)\"}"
```

`{"ok":true}` means the key this deployment holds is the key that encrypted the
file. `{"ok":false,"reason":"decrypt_failed"}` means it is not.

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
