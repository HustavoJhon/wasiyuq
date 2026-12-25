import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterEach } from "bun:test";

/** A browser-like environment for component tests (preloaded by the `test` script). */
GlobalRegistrator.register({ url: "http://localhost:5173" });
const { cleanup } = await import("@testing-library/react");
afterEach(cleanup);
