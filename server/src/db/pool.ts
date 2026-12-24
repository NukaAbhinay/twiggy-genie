import "dotenv/config";
import { Resolver } from "node:dns/promises";
import pg from "pg";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in.");
}

const dbUrl = new URL(process.env.DATABASE_URL);
const originalHost = dbUrl.hostname;
let connectHost = originalHost;

// Bypass ISP router DNS (e.g. JioFiber) that refuses .neon.tech lookups
if (originalHost.endsWith(".neon.tech")) {
  try {
    const resolver = new Resolver();
    resolver.setServers(["8.8.8.8", "1.1.1.1"]);
    const ips = await resolver.resolve4(originalHost);
    if (ips.length > 0) {
      connectHost = ips[0];
    }
  } catch {
    // Fall back to default OS DNS
  }
}

export const pool = new pg.Pool({
  host: connectHost,
  port: Number(dbUrl.port || 5432),
  database: dbUrl.pathname.replace(/^\//, ""),
  user: decodeURIComponent(dbUrl.username),
  password: decodeURIComponent(dbUrl.password),
  ssl: {
    rejectUnauthorized: true,
    servername: originalHost, // Keeps Neon SNI + TLS certificate verification intact
  },
  max: 10,
});