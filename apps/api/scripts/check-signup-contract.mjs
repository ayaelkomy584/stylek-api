/**
 * Fails the build when the signup contract is downgraded.
 *
 * A stale copy of this API once reached a machine and would have replaced email
 * signup with the old phone-only flow, which takes the whole product down on
 * launch day. This check runs on every build and refuses to ship a source tree
 * where the contract the app relies on is missing.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const apiRoot = join(here, '..');
const read = (p) => readFileSync(join(apiRoot, p), 'utf8');

const failures = [];
const must = (label, ok) => {
  if (!ok) failures.push(label);
};

const controller = read('src/modules/accounts/accounts.controller.ts');
const schema = read('prisma/schema.prisma');

// --- signup request: phone, a real email field, and the account type
const requestDto = controller.slice(controller.indexOf('class SignupRequestDto'), controller.indexOf('class SignupVerifyDto'));
must('SignupRequestDto is missing', requestDto.length > 0);
must('SignupRequestDto.email is missing', /email!: string/.test(requestDto));
must('SignupRequestDto.email is no longer validated as an email', /@IsEmail\(\)[\s\S]{0,80}email!: string/.test(requestDto));
must('SignupRequestDto.accountType is missing', /accountType\?:/.test(requestDto));
must('SignupRequestDto.phone is missing', /phone!: string/.test(requestDto));

// --- signup verify: the names the app sends
const verifyDto = controller.slice(controller.indexOf('class SignupVerifyDto'), controller.indexOf('class UpdateProfileDto'));
must('SignupVerifyDto is missing', verifyDto.length > 0);
for (const field of ['firstName', 'lastName', 'gender', 'dateOfBirth', 'inviteCode']) {
  must(`SignupVerifyDto.${field} is missing`, new RegExp(`${field}\\?:`).test(verifyDto) || new RegExp(`${field}!: `).test(verifyDto));
}
must('SignupVerifyDto lost the verification code', /code!: string/.test(verifyDto));

// --- the columns the running database has and the app reads
must('User.email is missing from the schema', /^\s+email\s+String\??/m.test(schema.slice(schema.indexOf('model User '), schema.indexOf('model RefreshToken'))));
const business = schema.slice(schema.indexOf('model Business '), schema.indexOf('model Branch '));
for (const column of ['activityType', 'ownerName', 'ownerPhone', 'staffCount']) {
  must(`Business.${column} is missing from the schema`, business.includes(column));
}
must('User.accountType is missing from the schema', schema.includes('accountType'));

// --- the routes the app calls must still exist
for (const route of ["@Post('auth/register/request')", "@Post('auth/register/verify')"]) {
  must(`${route} is missing`, controller.includes(route));
}

if (failures.length > 0) {
  console.error('\nSIGNUP CONTRACT CHECK FAILED');
  console.error('This build would ship a signup flow the app cannot use:');
  for (const f of failures) console.error(`  - ${f}`);
  console.error('\nRefusing to build. Restore the contract before deploying.\n');
  process.exit(1);
}

console.log('signup contract ok: request takes phone, email and account type; verify takes names, gender and date of birth');
