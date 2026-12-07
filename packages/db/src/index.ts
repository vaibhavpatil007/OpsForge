import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { __dockerlabPrisma?: PrismaClient };

export const prisma =
  globalForPrisma.__dockerlabPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.__dockerlabPrisma = prisma;

export * from "@prisma/client";
