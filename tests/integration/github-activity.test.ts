import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { fetchRecentActivity } from "../../src/lib/server/github/activity";
import { getPublicRepository, type PublicRepository } from "../../src/lib/server/github/repository";
import { upstream } from "./setup";

const root = "https://api.github.com/repos/felipevlourenco/tintora";
const repository: PublicRepository = {
  id: 501n,
  name: "tintora",
  owner: "felipevlourenco",
  description: null,
  issuesEnabled: true,
  stars: 9n,
  forks: 3n,
  url: "https://github.com/felipevlourenco/tintora",
};

function item(number: number, title: string) {
  return { number, title, state: "open", updated_at: "2026-03-01T10:00:00Z" };
}

it("pages past issue-endpoint pull requests and keeps both lists separate", async () => {
  upstream.use(
    http.get(`${root}/issues`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      expect(params.get("sort")).toBe("updated");
      expect(params.get("state")).toBe("all");
      if (params.get("page") === "2") {
        return HttpResponse.json(Array.from({ length: 5 }, (_, i) => item(20 - i, `Issue ${i}`)));
      }
      return HttpResponse.json([
        { ...item(31, "A pull request"), pull_request: {} },
        item(25, "First real issue"),
      ], {
        headers: { Link: `<${root}/issues?state=all&sort=updated&page=2>; rel="next"` },
      });
    }),
    http.get(`${root}/pulls`, ({ request }) => {
      expect(new URL(request.url).searchParams.get("per_page")).toBe("5");
      return HttpResponse.json([item(31, "A pull request")]);
    }),
  );

  const [issues, pulls] = await Promise.all([
    fetchRecentActivity(repository, "issue"),
    fetchRecentActivity(repository, "pull"),
  ]);
  expect(issues.map(({ number }) => number)).toEqual([25, 20, 19, 18, 17]);
  expect(issues[0]?.url).toBe(`${repository.url}/issues/25`);
  expect(pulls).toMatchObject([{ number: 31, url: `${repository.url}/pull/31` }]);
});

it("checks live repository visibility before exposing activity", async () => {
  const profile = {
    id: 501,
    name: "tintora",
    owner: { login: "felipevlourenco" },
    description: null,
    private: false,
    visibility: "public",
    has_issues: true,
    stargazers_count: 9,
    forks_count: 3,
  };

  upstream.use(http.get(root, ({ request }) => {
    expect(request.headers.has("authorization")).toBe(false);
    return HttpResponse.json(profile);
  }));
  await expect(getPublicRepository(repository.owner, repository.name)).resolves.toEqual({
    kind: "ready", repository,
  });

  upstream.use(http.get(root, () => HttpResponse.json({ ...profile, private: true, visibility: "private" })));
  await expect(getPublicRepository(repository.owner, repository.name)).resolves.toEqual({ kind: "missing" });

  upstream.use(http.get(root, () => HttpResponse.json({ message: "Unavailable" }, { status: 503 })));
  await expect(getPublicRepository(repository.owner, repository.name)).resolves.toEqual({ kind: "unavailable" });
});

it("reports exhausted GitHub limits with their reset time", async () => {
  const reset = Math.floor(Date.now() / 1000) + 600;
  upstream.use(http.get(root, () => HttpResponse.json({ message: "API rate limit exceeded" }, {
    status: 403,
    headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) },
  })));
  await expect(getPublicRepository(repository.owner, repository.name)).resolves.toEqual({
    kind: "rate-limited", retryAt: new Date(reset * 1000).toISOString(),
  });
});

it("distinguishes plain forbidden responses from secondary rate limits", async () => {
  upstream.use(http.get(root, () => HttpResponse.json({ message: "Forbidden" }, { status: 403 })));
  await expect(getPublicRepository(repository.owner, repository.name)).resolves.toEqual({ kind: "restricted" });

  upstream.use(http.get(root, () => HttpResponse.json({ message: "Secondary rate limit" }, { status: 429 })));
  await expect(getPublicRepository(repository.owner, repository.name)).resolves.toEqual({ kind: "rate-limited" });
});
