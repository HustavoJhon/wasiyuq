/** Health checks and recovery through a proxy that freezes or cuts connections. PostgreSQL itself is never touched. */
import { afterEach, describe, expect, test } from "bun:test";
import { createDatabase, type DatabaseHandle } from "../client";
import { loadDatabaseConfig } from "../config";
import { checkDatabaseHealth } from "../health";
import { startTcpProxy } from "../testing/tcp-proxy";

async function reachable(): Promise<boolean> {
  if (!process.env.TEST_DATABASE_URL) return false;
  const probe = createDatabase({ ...loadDatabaseConfig("test"), connectTimeoutSeconds: 2 });
  const health = await checkDatabaseHealth(probe);
  await probe.close();
  return health.status === "up";
}

describe.skipIf(!(await reachable()))("database outages", () => {
  const cleanup: (() => Promise<void>)[] = [];
  afterEach(async () => {
    for (const run of cleanup.splice(0).reverse()) await run();
  });

  async function behindProxy(poolMax = 2) {
    const config = loadDatabaseConfig("test");
    const { hostname, port } = new URL(config.url);
    const proxy = await startTcpProxy({ host: hostname, port: Number(port) });
    const url = new URL(config.url);
    url.port = String(proxy.port);
    const handle = createDatabase({ ...config, url: url.toString(), poolMax });
    cleanup.push(() => proxy.close(), () => handle.close(0));
    return { proxy, handle };
  }
  const status = async (handle: DatabaseHandle, timeoutMs = 400) => (await checkDatabaseHealth(handle, timeoutMs)).status;
  async function recoveryTime(handle: DatabaseHandle): Promise<number> {
    const started = performance.now();
    while ((await status(handle)) !== "up") {
      if (performance.now() - started > 10_000) return Infinity;
      await Bun.sleep(50);
    }
    return performance.now() - started;
  }

  test("stays up when the server is slow to accept new connections (disk stall)", async () => {
    const { proxy, handle } = await behindProxy();
    expect(await status(handle, 3000)).toBe("up");
    proxy.set("freezeNew");
    expect(await status(handle)).toBe("up");
  });

  test("stays up while every pooled connection is busy", async () => {
    const { handle } = await behindProxy();
    expect(await status(handle, 3000)).toBe("up");
    const busy = [handle.sql`select pg_sleep(1)`, handle.sql`select pg_sleep(1)`].map((query) => query.execute());
    await Bun.sleep(100);
    expect(await status(handle)).toBe("up");
    await Promise.all(busy);
  });

  test("reports down during a restart, and both checks and queries recover by themselves", async () => {
    const { proxy, handle } = await behindProxy();
    await handle.sql`select 1`;
    expect(await status(handle, 3000)).toBe("up");
    proxy.set("cut");
    expect([await status(handle), await status(handle)]).toEqual(["down", "down"]);
    proxy.set("open");
    expect(await recoveryTime(handle)).toBeLessThan(5000);
    expect(await handle.sql`select 1 as one`).toMatchObject([{ one: 1 }]);
  });

  test("a silent connection is reported down and replaced, without piling up connections", async () => {
    const { proxy, handle } = await behindProxy();
    expect(await status(handle, 3000)).toBe("up");
    proxy.set("freezeAll");
    const before = proxy.accepted();
    expect(await Promise.all(Array.from({ length: 20 }, () => status(handle)))).toEqual(Array(20).fill("down"));
    expect(await status(handle)).toBe("down");
    expect(proxy.accepted() - before).toBeLessThanOrEqual(2);
    proxy.set("open");
    expect(await recoveryTime(handle)).toBeLessThan(3000);
  });
});
