"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { accountPath } from "../accounts/login";
import { parseOverviewQuery } from "../accounts/overview-query";
import { withRepositoryDates } from "./navigation";

export function RepositoryBreadcrumb({ owner, label = owner }: { owner: string; label?: string }) {
  const params = useSearchParams();
  const { query } = parseOverviewQuery(Object.fromEntries(params));

  return <Link href={withRepositoryDates(accountPath(owner), query)} prefetch={false}>{label}</Link>;
}
