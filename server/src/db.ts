import pg from "pg";

export type Db = pg.Pool;

export function createPool(connectionString = process.env.DATABASE_URL): Db {
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const ca = process.env.DATABASE_CA_CERT;
  // Hosted Postgres needs TLS. Without DATABASE_CA_CERT traffic is encrypted,
  // but the server's certificate is not verified.
  const ssl =
    process.env.DATABASE_SSL === "true"
      ? ca
        ? { ca, rejectUnauthorized: true }
        : { rejectUnauthorized: false }
      : undefined;
  const pool = new pg.Pool({ connectionString, ssl });
  pool.on("error", (error) => console.error("Idle database client failed:", error.message));
  return pool;
}
