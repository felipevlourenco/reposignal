import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, vi } from "vitest";

// Integration tests run server code directly, outside Next.js's module boundary.
vi.mock("server-only", () => ({}));

export const upstream = setupServer();

beforeAll(() => upstream.listen({ onUnhandledRequest: "error" }));
afterEach(() => upstream.resetHandlers());
afterAll(() => upstream.close());
