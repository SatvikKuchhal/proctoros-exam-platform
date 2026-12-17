import { PrismaClient } from "@prisma/client";
import { PrismaD1 } from "@prisma/adapter-d1";
import { getCloudflareContext } from "@opennextjs/cloudflare";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createLocalPrisma(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });
  }
  return globalForPrisma.prisma;
}

function getClient(): PrismaClient {
  try {
    const ctx = getCloudflareContext();
    const db = (ctx?.env as { DB?: unknown } | undefined)?.DB;
    if (db) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const adapter = new PrismaD1(db as any);
      return new PrismaClient({ adapter });
    }
  } catch {
    // Not in Cloudflare Worker context; use local PrismaClient
  }
  return createLocalPrisma();
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getClient();
    const value = (client as unknown as Record<string | symbol, unknown>)[prop];
    return typeof value === "function" ? value.bind(client) : value;
  },
});
