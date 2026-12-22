import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { checkPublicPackage } from "../../src/lib/server/npm/public-package";
import { upstream } from "./setup";

it("encodes scoped packages and accepts a published package before its stats arrive", async () => {
  upstream.use(
    http.get("https://api.npmjs.org/downloads/point/last-week/:name", ({ request, params }) => {
      expect(params.name).toBe("@sample/fresh");
      expect(new URL(request.url).pathname).toContain("%2F");
      expect(request.headers.has("authorization")).toBe(false);
      return HttpResponse.json({ error: "no stats available" }, { status: 404 });
    }),
    http.get("https://registry.npmjs.org/:name", ({ params }) => {
      expect(params.name).toBe("@sample/fresh");
      return HttpResponse.json({ name: "@sample/fresh", versions: { "1.0.0": {} } });
    }),
  );

  await expect(checkPublicPackage("@sample/fresh")).resolves.toBe(true);
});

it("rejects historical download stats for a package the public registry no longer lists", async () => {
  upstream.use(
    http.get("https://api.npmjs.org/downloads/point/last-week/removed-fixture", () =>
      HttpResponse.json({ package: "removed-fixture", downloads: 123 })),
    http.get("https://registry.npmjs.org/removed-fixture", () =>
      HttpResponse.json({ error: "Not Found" }, { status: 404 })),
  );

  await expect(checkPublicPackage("removed-fixture")).resolves.toBe(false);
});
