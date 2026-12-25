import { connect, createServer, type Socket } from "node:net";

/**
 * TCP proxy in front of PostgreSQL that reproduces outages without touching the server:
 * `freezeNew` (new connections get no answer, open ones keep working), `freezeAll` (nothing answers, sockets stay
 * open) and `cut` (connections refused and dropped, as in a restart).
 */
export type ProxyMode = "open" | "freezeNew" | "freezeAll" | "cut";

interface Link {
  client: Socket;
  frozen: boolean;
  /** Traffic held while frozen, delivered in order when it thaws. */
  held: (() => void)[];
}

export async function startTcpProxy(target: { host: string; port: number }) {
  const links = new Set<Link>();
  let mode: ProxyMode = "open";
  let accepted = 0;

  const server = createServer((client) => {
    if (mode === "cut") {
      client.destroy();
      return;
    }
    accepted++;
    const link: Link = { client, frozen: mode !== "open", held: [] };
    links.add(link);
    const upstream = connect(target.port, target.host);
    const forward = (to: Socket) => (chunk: Uint8Array) => {
      if (link.frozen) link.held.push(() => to.write(chunk));
      else to.write(chunk);
    };
    client.on("data", forward(upstream));
    upstream.on("data", forward(client));
    const close = () => {
      client.destroy();
      upstream.destroy();
      links.delete(link);
    };
    for (const socket of [client, upstream]) socket.on("close", close).on("error", close);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };

  return {
    port,
    /** Connections accepted so far. */
    accepted: () => accepted,
    set(next: ProxyMode) {
      mode = next;
      for (const link of [...links]) {
        if (next === "cut") link.client.destroy();
        else if (next === "freezeAll") link.frozen = true;
        else if (next === "open") {
          link.frozen = false;
          for (const deliver of link.held.splice(0)) deliver();
        }
      }
    },
    async close() {
      for (const { client } of [...links]) client.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
