import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import type { DatabaseConfig } from "./config";
import * as schema from "./schema";

export type Schema = typeof schema;
export type Database = PostgresJsDatabase<Schema>;

/** Passed between modules when one change must include both of their tables. */
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface DatabaseHandle {
  readonly config: DatabaseConfig;
  /** Typed Drizzle ORM instance. */
  readonly db: Database;
  /** Underlying postgres.js client, for low-level queries and health checks. */
  readonly sql: Sql;
  /**
   * Connection reserved for health checks, outside the pool: a check must not wait behind slow queries, nor depend
   * on opening a connection at that very moment. `resetProbe` discards it when it stops answering.
   */
  readonly probe: Sql;
  resetProbe(): void;
  /** Close every pooled connection. Safe to call more than once. */
  close(timeoutSeconds?: number): Promise<void>;
  readonly closed: boolean;
}

/**
 * Create a lazily-connected database handle. No connection is opened until the first query,
 * so creating a handle never fails because PostgreSQL is down; use `checkDatabaseHealth` for that.
 */
export function createDatabase(config: DatabaseConfig): DatabaseHandle {
  const connect = (max: number, applicationName: string, idleTimeout?: number) =>
    postgres(config.url, {
      max,
      connect_timeout: config.connectTimeoutSeconds,
      idle_timeout: idleTimeout,
      onnotice: () => {},
      connection: { application_name: applicationName },
    });
  // Quiet periods are normal: closing connections too eagerly makes the next request pay for a new one.
  const sql = connect(config.poolMax, `wasiyuq-${config.target}`, 600);
  let probe = connect(1, `wasiyuq-${config.target}-health`);
  const db = drizzle(sql, { schema });

  let closed = false;
  return {
    config,
    db,
    sql,
    get closed() {
      return closed;
    },
    get probe() {
      return probe;
    },
    resetProbe() {
      if (closed) return;
      const stuck = probe;
      probe = connect(1, `wasiyuq-${config.target}-health`);
      stuck.end({ timeout: 0 }).catch(() => {});
    },
    async close(timeoutSeconds = 5) {
      if (closed) return;
      closed = true;
      await Promise.all([sql.end({ timeout: timeoutSeconds }), probe.end({ timeout: timeoutSeconds })]);
    },
  };
}
