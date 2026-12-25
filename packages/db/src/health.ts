import type { DatabaseHandle } from "./client";

export type DatabaseHealth =
  | { status: "up"; latencyMs: number; database: string }
  | { status: "down"; latencyMs: number; error: string; code?: string };

function describeError(error: unknown): { error: string; code?: string } {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return { error: error.message, ...(typeof code === "string" ? { code } : {}) };
  }
  return { error: String(error) };
}

const running = new WeakMap<DatabaseHandle, Promise<DatabaseHealth>>();

/**
 * Run a trivial query and report whether PostgreSQL is reachable. Never throws.
 * Also confirms the server reports the configured database name.
 *
 * Uses the handle's reserved connection, so the answer is about PostgreSQL and not about how busy the pool is.
 * Simultaneous checks share one query: probing during an outage never piles up connections.
 */
export function checkDatabaseHealth(handle: DatabaseHandle, timeoutMs = 3000): Promise<DatabaseHealth> {
  let check = running.get(handle);
  if (!check) {
    check = runCheck(handle, timeoutMs).finally(() => running.delete(handle));
    running.set(handle, check);
  }
  return check;
}

async function runCheck(handle: DatabaseHandle, timeoutMs: number): Promise<DatabaseHealth> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(Object.assign(new Error(`database health check timed out after ${timeoutMs}ms`), { code: "TIMEOUT" }));
        // The connection may be dead without the system knowing: the next check starts with a new one.
        handle.resetProbe();
      }, timeoutMs);
    });
    const rows = await Promise.race([handle.probe<{ database: string }[]>`select current_database() as database`, timeout]);
    const database = rows[0]?.database ?? "";
    if (database !== handle.config.database) {
      return {
        status: "down",
        latencyMs: elapsed(),
        error: `connected to unexpected database "${database}"`,
        code: "UNEXPECTED_DATABASE",
      };
    }
    return { status: "up", latencyMs: elapsed(), database };
  } catch (error) {
    return { status: "down", latencyMs: elapsed(), ...describeError(error) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
