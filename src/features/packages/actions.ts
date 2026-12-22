"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { getPublicRepository } from "../../lib/server/github/repository";
import { readBrowserToken, writeBrowserToken } from "../../lib/server/sessions/browser";
import { consumeWorkspaceMutationRequest, getMutationRequest } from "../../lib/server/sessions/mutation-request";
import { repositoryPath } from "../repositories/navigation";
import { linkNpmPackage, unlinkNpmPackage } from "./linked-packages";
import { parsePackageName } from "./package-name";

type LinkState = { error: string | null; input: string };
type UnlinkState = { error: string | null };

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
    revalidatePath(`${repositoryPath(repository.owner, repository.name)}/packages`);
    return { input: "", error: null };
  } catch {
    return { input: displayedInput, error: "Couldn’t link this package. Try again." };
  }
}

export async function unlinkRepositoryPackage(owner: string, repo: string, id: string): Promise<UnlinkState> {
  if (!z.uuid().safeParse(id).success) return { error: "Choose a valid package." };

  try {
    const mutation = await prepareMutation(owner, repo);
    if (mutation.kind === "error") return { error: mutation.message };

    const { repository, token } = mutation;
    await unlinkNpmPackage(repository.id, id, token);
    revalidatePath(`${repositoryPath(repository.owner, repository.name)}/packages`);
    return { error: null };
  } catch {
    return { error: "Couldn’t unlink this package. Try again." };
  }
}
