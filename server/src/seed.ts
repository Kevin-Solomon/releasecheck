import { createPool } from "./db.ts";
import { migrate } from "./migrate.ts";
import { STEPS } from "./steps.ts";

const count = Number(process.argv[2] ?? 1000);
const db = createPool();
await migrate(db);

const steps = STEPS.map((step, index) => `(n % ${STEPS.length + 1}) > ${index} AS ${step.column}`);
const { rowCount } = await db.query(
  `INSERT INTO releases (name, release_date, additional_info, ${STEPS.map((step) => step.column).join(", ")})
   SELECT 'Seed ' || (n / 100) || '.' || (n / 10 % 10) || '.' || (n % 10),
          date_trunc('hour', now()) - n * interval '6 hours',
          'Seeded release number ' || n,
          ${steps.join(", ")}
   FROM generate_series(1, $1::int) AS n
   WHERE NOT EXISTS (SELECT 1 FROM releases WHERE name LIKE 'Seed %')`,
  [count],
);
console.log(rowCount ? `Seeded ${rowCount} releases` : "Seed data already present, nothing to do");
await db.end();
