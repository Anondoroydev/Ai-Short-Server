import z from 'zod';

export const envSchema = z.object({
  PORT: z.coerce.number().min(1000).default(8000),
  APP_URL: z.union([z.url(), z.literal('')]).optional(),
  FRONTEND_URL: z.url(),
  GOOGLE_REDIRECT_URL: z.union([z.url(), z.literal('')]).optional(),
  NODE_ENV: z
    .union([z.literal('development'), z.literal('production')])
    .default('development'),
  DATABASE_URL: z.string(),
  GOOGLE_CLIENT_ID: z
    .string()
    .min(1)
    .regex(/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i),
  GOOGLE_CLIENT_SECRET: z
    .string()
    .min(1)
    .regex(/^GOCSPX-.+$/),
  JWT_SECRET: z.string(),
  DSN: z.string(),
  CLOUDINARY_CLOUD_NAME: z.string(),
  CLOUDINARY_API_KEY: z.string(),
  CLOUDINARY_API_SECRET: z.string(),
  CLOUDFLARE_ACCOUNT_ID: z.string().min(1),
  CLOUDFLARE_API_TOKEN: z.string().min(1),
  GOOGLE_GEMINI_API_KEY: z.string(),
  STRIPE_SECRET_KEY: z.string().min(1),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),
});
