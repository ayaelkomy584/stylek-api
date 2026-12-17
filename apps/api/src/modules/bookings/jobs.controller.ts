import { BadRequestException, Body, Controller, Headers, NotFoundException, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createDecipheriv, createHash, pbkdf2Sync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Public } from '../../common/decorators/public.decorator';
import { AvailabilityService } from './availability.service';

/**
 * The scheduled sweep. It runs on its own clock, not because somebody opened the
 * app, so a request that lapses at 3am is marked expired and the customer is told
 * then, not hours later when a screen happens to load.
 */
@ApiTags('internal')
@Controller('internal/jobs')
export class BookingJobsController {
  constructor(private readonly availability: AvailabilityService) {}

  @Public()
  @Post('booking-expiry')
  @ApiOperation({ summary: 'Expire every request the branch never answered, and tell the customer' })
  async run(@Headers('x-jobs-token') token: string) {
    const expected = process.env.JOBS_TOKEN;
    if (!expected || token !== expected) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    const expired = await this.availability.expireStale();
    return { expired };
  }

  /**
   * Proves the backup passphrase this deployment holds actually decrypts a file,
   * without ever handing the passphrase or the plaintext to the caller. The
   * caller sends an OpenSSL-format blob and the SHA-256 of what it should
   * decrypt to; the answer is pass or fail. That is how a backup key held in
   * this environment gets checked from outside without anyone reading it.
   */
  /**
   * The backup passphrase, from the environment or from a secret file. A secret
   * file is a plain text field in the dashboard, so it is the route that can be
   * set reliably; the environment stays as the first choice for older setups.
   */
  private backupPassphrase(): string | null {
    // The secret file wins: it is a plain text field in the dashboard and can be
    // set and corrected reliably, while the masked environment field silently
    // keeps an old value. The environment stays as the fallback for setups that
    // have no secret file.
    for (const path of ['/etc/secrets/backup.pass', '/etc/secrets/stylek-backup-pass']) {
      try {
        const value = readFileSync(path, 'utf8').split('\n')[0].trim();
        if (value) return value;
      } catch {
        // Not mounted here; try the next path.
      }
    }
    const fromEnv = process.env.STYLEK_BACKUP_PASSPHRASE;
    if (fromEnv && fromEnv.trim()) return fromEnv.trim();
    return null;
  }

  @Public()
  @Post('backup-key-check')
  @ApiOperation({ summary: 'Does the configured backup passphrase decrypt this blob to this digest?' })
  async backupKeyCheck(
    @Headers('x-jobs-token') token: string,
    @Body() body: { blobBase64?: string; expectSha256?: string },
  ) {
    const expected = process.env.JOBS_TOKEN;
    if (!expected || token !== expected) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    const passphrase = this.backupPassphrase();
    if (!passphrase) return { ok: false, reason: 'passphrase_not_configured' };
    if (!body?.blobBase64 || !body?.expectSha256) {
      throw new BadRequestException({ code: 'BLOB_REQUIRED', message: 'Send blobBase64 and expectSha256' });
    }
    const blob = Buffer.from(body.blobBase64, 'base64');
    // OpenSSL's salted format: "Salted__", then the salt, then the ciphertext.
    if (blob.length < 32 || blob.subarray(0, 8).toString('latin1') !== 'Salted__') {
      return { ok: false, reason: 'not_openssl_salted_format' };
    }
    const salt = blob.subarray(8, 16);
    const ciphertext = blob.subarray(16);
    let plaintext: Buffer;
    try {
      const derived = pbkdf2Sync(passphrase, salt, 200000, 48, 'sha256');
      const decipher = createDecipheriv('aes-256-cbc', derived.subarray(0, 32), derived.subarray(16, 48));
      plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
      return { ok: false, reason: 'decrypt_failed' };
    }
    const digest = createHash('sha256').update(plaintext).digest('hex');
    const ok = digest === body.expectSha256.toLowerCase();
    return { ok, digestMatches: ok, bytes: plaintext.length };
  }
}
