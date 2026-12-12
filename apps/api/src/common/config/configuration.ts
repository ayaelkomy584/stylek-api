export type AppConfig = {
  nodeEnv: string;
  port: number;
  jwtSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  allowDevAuth: boolean;
};

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const jwtSecret = process.env.JWT_SECRET ?? '';
  if (nodeEnv === 'production' && jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters in production');
  }
  if (!jwtSecret) {
    throw new Error('JWT_SECRET is required');
  }
  return {
    nodeEnv,
    port: Number(process.env.PORT ?? 3000),
    jwtSecret,
    accessTokenTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL ?? 900),
    refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30),
    allowDevAuth: process.env.ALLOW_DEV_AUTH === 'true' && nodeEnv !== 'production',
  };
}
