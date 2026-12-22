import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { fetchPublicCatalog } from "../../src/lib/server/github/public";
import { upstream } from "./setup";

const githubApi = "https://api.github.com";

function repo(id: number, name: string, owner: number, isPrivate = false) {
  return {
    id,
    name,
    owner: { id: owner },
    private: isPrivate,
    description: null,
    language: "TypeScript",
    fork: false,
    archived: false,
    stargazers_count: 12,
    forks_count: 0,
  };
}

it("resolves felipevlourenco and includes Tintora without GitHub credentials", async () => {
  upstream.use(
    http.get(`${githubApi}/users/felipevlourenco`, ({ request }) => {
      expect(request.headers.has("authorization")).toBe(false);
      return HttpResponse.json({ id: 101, login: "felipevlourenco", type: "User" });
    }),
    http.get(`${githubApi}/users/felipevlourenco/repos`, ({ request }) => {
      expect(request.headers.has("authorization")).toBe(false);
      expect(new URL(request.url).searchParams.get("type")).toBe("owner");
      return HttpResponse.json([
        repo(201, "tintora", 101),
        repo(202, "private-fixture", 101, true),
        repo(203, "transferred-fixture", 999),
      ]);
    }),
  );

  const result = await fetchPublicCatalog("felipevlourenco");
  expect(result?.account).toMatchObject({ login: "felipevlourenco", kind: "user" });
  expect(result?.repositories).toMatchObject([
    { name: "tintora", latestStars: 12n, latestForks: 0n },
  ]);
});

it("uses the organization endpoint and follows GitHub pagination", async () => {
  const orgList = `${githubApi}/orgs/sample-org/repos`;

  upstream.use(
    http.get(`${githubApi}/users/sample-org`, () =>
      HttpResponse.json({ id: 301, login: "sample-org", type: "Organization" })),
    http.get(orgList, ({ request }) => {
      const params = new URL(request.url).searchParams;
      expect(params.get("type")).toBe("public");
      if (params.get("page") === "2") {
        return HttpResponse.json([repo(402, "second-page", 301)]);
      }
      return HttpResponse.json([repo(401, "first-page", 301)], {
        headers: { Link: `<${orgList}?type=public&per_page=100&page=2>; rel="next"` },
      });
    }),
  );

  const result = await fetchPublicCatalog("sample-org");
  expect(result?.account.kind).toBe("org");
  expect(result?.repositories.map(({ name }) => name)).toEqual(["first-page", "second-page"]);
});

it("distinguishes a missing profile from a failed catalog request", async () => {
  upstream.use(
    http.get(`${githubApi}/users/absent-fixture`, () =>
      HttpResponse.json({ message: "Not Found" }, { status: 404 })),
    http.get(`${githubApi}/users/sample-org`, () =>
      HttpResponse.json({ id: 301, login: "sample-org", type: "Organization" })),
    http.get(`${githubApi}/orgs/sample-org/repos`, () =>
      HttpResponse.json({ message: "Rate limit exceeded" }, { status: 429 })),
  );

  await expect(fetchPublicCatalog("absent-fixture")).resolves.toBeNull();
  await expect(fetchPublicCatalog("sample-org")).rejects.toMatchObject({ status: 429 });
});
