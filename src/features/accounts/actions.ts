"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { readBrowserToken, writeBrowserToken } from "../../lib/server/sessions/browser";
import { consumeWorkspaceMutationRequest, getMutationRequest } from "../../lib/server/sessions/mutation-request";
import { accountPath } from "./login";
import { removeAccountForBrowser, saveAccountForBrowser } from "./saved-accounts";

type ActionState = { error: string | null };

export async function changeSavedAccount(
  operation: "save" | "remove",
  accountId: string,
): Promise<ActionState> {
  const request = getMutationRequest(await headers(), process.env.VERCEL === "1");
  if (!request) return { error: "Reload the page and try again." };
  if (
    (operation !== "save" && operation !== "remove") ||
    typeof accountId !== "string" ||
    !/^[1-9]\d{0,18}$/.test(accountId) ||
    BigInt(accountId) > 9_223_372_036_854_775_807n
  ) return { error: "Select a valid GitHub account." };

  let login: string | undefined;
  try {
    const now = new Date();
    if (!await consumeWorkspaceMutationRequest(request.clientKey, now)) {
      return { error: "Too many changes. Try again in a minute." };
    }

    const token = await readBrowserToken();
    if (operation === "save") {
      const result = await saveAccountForBrowser(BigInt(accountId), token, now);
      if ("error" in result) return { error: result.error };
      await writeBrowserToken(result.session.token, result.session.expiresAt, request.secure);
      login = result.login;
    } else {
      login = await removeAccountForBrowser(BigInt(accountId), token, now);
    }
  } catch {
    return { error: "Couldn’t update your saved accounts. Try again." };
  }

  revalidatePath("/");
  if (login) revalidatePath(accountPath(login));
  return { error: null };
}
