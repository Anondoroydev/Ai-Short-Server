import { config } from '../config/index.ts';

const secrets = [
  config.GOOGLE_GEMINI_API_KEY,
  config.CLOUDFLARE_API_TOKEN,
  config.GOOGLE_CLIENT_SECRET,
  config.CLOUDINARY_API_KEY,
  config.CLOUDINARY_API_SECRET,
];

export function sanitizeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return secrets.reduce(
    (sanitized, secret) => sanitized.replaceAll(secret, '[redacted]'),
    message,
  );
}
