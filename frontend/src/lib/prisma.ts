import path from 'path';
import fs from 'fs';

function getPrismaClientDir(): string {
  const candidates = [
    path.join(process.cwd(), 'src/generated/prisma-client'),
    path.join(process.cwd(), 'frontend/src/generated/prisma-client'),
    typeof __dirname !== 'undefined' ? __dirname : '',
    typeof __dirname !== 'undefined' ? path.join(__dirname, '../src/generated/prisma-client') : '',
    typeof __dirname !== 'undefined' ? path.join(__dirname, '../generated/prisma-client') : '',
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(path.join(candidate, 'schema.prisma'))) {
      return candidate;
    }
  }
  return path.join(process.cwd(), 'src/generated/prisma-client');
}

const prismaClientDir = getPrismaClientDir();
(globalThis as any).__dirname = prismaClientDir;
(globalThis as any).__filename = path.join(prismaClientDir, 'index.js');

// Support standard database env aliases (preferring pooled connections on Vercel / serverless)
const dbUrl =
  process.env.POSTGRES_PRISMA_URL ||
  process.env.VERCEL_POSTGRES_PRISMA_URL ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL;

if (!process.env.DATABASE_URL && dbUrl) {
  process.env.DATABASE_URL = dbUrl;
}

const { PrismaClient } = require('@/generated/prisma-client');

const globalForPrisma = globalThis as unknown as {
  prisma: any | undefined;
};

const SCHEMA_VERSION = '2026-12-17-transaction-timeout-v1';

export const db =
  globalForPrisma.prisma && globalForPrisma.prisma._schemaVersion === SCHEMA_VERSION
    ? globalForPrisma.prisma
    : (() => {
        const client = new PrismaClient({
          datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
          // Prisma's default is 5 seconds for a whole transaction, which a distant database can exceed
          transactionOptions: { maxWait: 10_000, timeout: 30_000 },
          log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
        });
        client._schemaVersion = SCHEMA_VERSION;
        globalForPrisma.prisma = client;
        return client;
      })();

// Export aliases for backwards compatibility
export const prisma = db;
globalForPrisma.prisma = db;

export default db;

