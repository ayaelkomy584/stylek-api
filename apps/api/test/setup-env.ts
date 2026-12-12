process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://stylek:stylek@127.0.0.1:5433/stylek_test?schema=public';
process.env.JWT_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
process.env.ALLOW_DEV_AUTH = 'true';
process.env.OTP_CHANNEL = 'console';
