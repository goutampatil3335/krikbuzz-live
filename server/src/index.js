// Starts everything: database, hub, web server, simulator.
import { createServer } from "node:http";
import * as ai from "./ai.js";
import { app } from "./app.js";
import { seedAdmin } from "./auth.js";
import { config } from "./config.js";
import { startHub, stopHub } from "./hub.js";
import { attachLive } from "./live.js";
import { matches } from "./match.js";
import { closeDb, connectDb } from "./models.js";

export async function start(port = config.port) {
  await connectDb(config.mongoUrl);
  await seedAdmin();
  await ai.loadBank();
  await startHub();
  const server = createServer(app);
  const wss = attachLive(server);
  await new Promise((resolve) => { server.listen(port, resolve); });

  const refresh = () => ai.refreshBank().catch((e) => console.error("Commentary bank:", e.message));
  refresh();
  const timer = setInterval(refresh, 6 * 3600 * 1000);
  if (config.simulatorOn) for (const m of matches.values()) m.runSimulator();

  const stop = async () => {
    clearInterval(timer);
    for (const m of matches.values()) m.stopped = true;
    for (const ws of wss.clients) ws.terminate();
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    await Promise.all([...matches.values()].map((m) => m.queue));
    await stopHub();
    await closeDb();
  };
  return { port: server.address().port, stop };
}

if (process.env.NODE_ENV !== "test") {
  const { port, stop } = await start();
  console.log(`Krikbuzz Live on http://localhost:${port}`);
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => stop().finally(() => process.exit(0)));
}
