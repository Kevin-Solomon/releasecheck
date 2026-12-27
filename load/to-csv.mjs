// Turns lines printed by run.sh, with the version name in front, into CSV rows.
// Pass "detail" to include each operation, for runs made with DETAIL=1.
import { readFileSync } from "node:fs";

const fields = ["users", "rps", "p50", "p95", "p99", "failed"];
if (process.argv[2] === "detail") {
  for (const operation of ["list", "open", "save"]) fields.push(...["p50", "p95", "p99"].map((p) => `${operation}_${p}`));
}

for (const line of readFileSync(0, "utf8").trim().split("\n")) {
  const value = (name) => line.match(new RegExp(`(?:^|\\s)${name}=([\\d.]+)`))?.[1] ?? "";
  console.log([line.split(" ")[0], ...fields.map(value)].join(","));
}
