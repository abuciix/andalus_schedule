import { PrismaClient } from "@prisma/client";

// Next.js hot-reloads server code in dev, which would otherwise create a new
// PrismaClient (and a new DB connection) on every file save. Stashing the
// client on the global object survives hot reloads and keeps one connection.
const globalForPrisma = globalThis;

export const prisma = globalForPrisma.prismaGlobal || new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prismaGlobal = prisma;
}
