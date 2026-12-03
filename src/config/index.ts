import type { ConfigAndEnv } from '../../types/config.js';
import { env } from './env.js';
const appUrl = env.APP_URL || `http://localhost:${env.PORT}`;
const _config: ConfigAndEnv = {
  ...env,
  APP_URL: appUrl,
  GOOGLE_REDIRECT_URL:
    env.GOOGLE_REDIRECT_URL ||
    new URL('/api/v1/auth/google/callback', appUrl).toString(),
  GOOGLE_SCOPES: [
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile',
    'openid',
  ],
  WINSTON_LEVEL: 'info',
};

export const config: ConfigAndEnv = Object.freeze(_config);
