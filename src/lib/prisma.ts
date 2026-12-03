import { PrismaPg } from '@prisma/adapter-pg';
import { resolve4 } from 'node:dns/promises';
import pg from 'pg';
import { PrismaClient } from '../../generated/prisma/client.js';

const databaseUrlValue = process.env.DATABASE_URL;
if (!databaseUrlValue) {
  throw new Error('DATABASE_URL is required');
}

const databaseUrl = new URL(databaseUrlValue);
const addresses = await resolve4(databaseUrl.hostname);
if (addresses.length === 0) {
  throw new Error(`Could not resolve database host: ${databaseUrl.hostname}`);
}

const pool = new pg.Pool({
  host: addresses[0],
  port: Number(databaseUrl.port || 5432),
  database: decodeURIComponent(databaseUrl.pathname.slice(1)),
  user: decodeURIComponent(databaseUrl.username),
  password: decodeURIComponent(databaseUrl.password),
  ssl: {
    rejectUnauthorized: true,
    servername: databaseUrl.hostname,
  },
  connectionTimeoutMillis: 15_000,
});

const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

export { prisma };
