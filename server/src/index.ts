import { createApp } from "./app.ts";
import { createPool } from "./db.ts";
import { migrate } from "./migrate.ts";

const port = Number(process.env.PORT ?? 4000);
const db = createPool();
await migrate(db);
const { server, stop } = await createApp(db);
server.listen(port, () => console.log(`ReleaseCheck listening on http://localhost:${port}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await stop();
    await db.end();
    process.exit(0);
  });
}
