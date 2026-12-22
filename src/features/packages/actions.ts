"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { collectNpmDownloads } from "../../lib/server/sync/npm";
import { getPublicRepository } from "../../lib/server/github/repository";
import { readBrowserToken, writeBrowserToken } from "../../lib/server/sessions/browser";
import { consumeWorkspaceMutationRequest, getMutationRequest } from "../../lib/server/sessions/mutation-request";
import { accountPath } from "../accounts/login";
import { repositoryPath } from "../repositories/navigation";
import { linkNpmPackage, listRepositoryPackages, unlinkNpmPackage } from "./linked-packages";
import { parsePackageName } from "./package-name";

type LinkState = { error: string | null; input: string };
type PackageActionState = { error: string | null };

function revalidatePackageViews(owner: string, repo: string) {
  revalidatePath(`${repositoryPath(owner, repo)}/packages`);
  revalidatePath(accountPath(owner));
}

async function prepareMutation(owner: string, repo: string) {
  const request = getMutationRequest(await headers(), process.env.VERCEL === "1");
  if (!request) return { kind: "error", message: "Reload the page and try again." } as const;

  if (!await consumeWorkspaceMutationRequest(request.clientKey, new Date())) {
    return { kind: "error", message: "Too many changes. Try again in a minute." } as const;
  }
  const result = await getPublicRepository(owner, repo);
  if (result.kind !== "ready") {
    return { kind: "error", message: "GitHub couldn’t verify the public repository. Try again later." } as const;
  }
  return { kind: "ready", repository: result.repository, secure: request.secure, token: await readBrowserToken() } as const;
}

export async function linkRepositoryPackage(
  owner: string,
  repo: string,
  previous: LinkState,
  form: FormData,
): Promise<LinkState> {
  const value = form.get("package");
  const input = typeof value === "string" ? value : previous.input;
  const displayedInput = input.slice(0, 214);
  const name = parsePackageName(input);
  if (!name) return { input: displayedInput, error: "Enter a package name such as react or @types/react." };
  try {
    const mutation = await prepareMutation(owner, repo);
    if (mutation.kind === "error") return { input: displayedInput, error: mutation.message };

    const { repository, token, secure } = mutation;
    const result = await linkNpmPackage(repository, name, token);
    if ("error" in result) return { input: displayedInput, error: result.error };

    await writeBrowserToken(result.session.token, result.session.expiresAt, secure);
    revalidatePackageViews(repository.owner, repository.name);
    return { input: "", error: null };
  } catch {
    return { input: displayedInput, error: "Couldn’t link this package. Try again." };
  }
}

export async function unlinkRepositoryPackage(owner: string, repo: string, id: string): Promise<PackageActionState> {
  if (!z.uuid().safeParse(id).success) return { error: "Choose a valid package." };

  try {
    const mutation = await prepareMutation(owner, repo);
    if (mutation.kind === "error") return { error: mutation.message };

    const { repository, token } = mutation;
    await unlinkNpmPackage(repository.id, id, token);
    revalidatePackageViews(repository.owner, repository.name);
    return { error: null };
  } catch {
    return { error: "Couldn’t unlink this package. Try again." };
  }
}

export async function syncRepositoryPackage(owner: string, repo: string, id: string): Promise<PackageActionState> {
  if (!z.uuid().safeParse(id).success) return { error: "Choose a valid package." };

  try {
    const mutation = await prepareMutation(owner, repo);
    if (mutation.kind === "error") return { error: mutation.message };

    const { repository, token } = mutation;
    const pkg = (await listRepositoryPackages(repository.id, token)).find((candidate) => candidate.id === id);
    if (!pkg) return { error: "Link this package before syncing its downloads." };

    const outcome = await collectNpmDownloads(pkg);
    revalidatePackageViews(repository.owner, repository.name);
    return { error: outcome === "failed" ? "npm couldn’t sync downloads. Try again later." : null };
  } catch {
    return { error: "Couldn’t sync downloads. Try again." };
  }
}
