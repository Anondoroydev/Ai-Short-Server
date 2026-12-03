import type { Environment } from './env.js';
type Config = {
  GOOGLE_SCOPES;
  WINSTON_LEVEL;
};

type ConfigAndEnv = Environment & Config;
