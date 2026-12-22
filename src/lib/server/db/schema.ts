import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const accountKind = pgEnum("github_account_kind", ["user", "org"]);
export const syncSource = pgEnum("sync_source", [
  "catalog", "repo_counts", "releases", "issues", "pulls",
  "npm", "views", "clones", "referrers", "paths",
]);
export const syncStatus = pgEnum("sync_status", [
  "queued", "ok", "failed", "permission_required",
]);

export const workspaces = pgTable("workspaces", {
  id: uuid("id").defaultRandom().primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const githubAccounts = pgTable("github_accounts", {
  id: bigint("id", { mode: "bigint" }).primaryKey(),
  login: text("login").notNull(),
  kind: accountKind("kind").notNull(),
  name: text("name"),
  avatarUrl: text("avatar_url"),
  profileUrl: text("profile_url"),
}, (table) => [
  uniqueIndex("github_accounts_login_unique").on(sql`lower(${table.login})`),
]);

export const repositories = pgTable("repositories", {
  id: bigint("id", { mode: "bigint" }).primaryKey(),
  accountId: bigint("account_id", { mode: "bigint" })
    .notNull()
    .references(() => githubAccounts.id),
  name: text("name").notNull(),
  htmlUrl: text("html_url").notNull(),
  description: text("description"),
  language: text("language"),
  isFork: boolean("is_fork").notNull(),
  isArchived: boolean("is_archived").notNull(),
  publicAvailable: boolean("public_available").notNull(),
  latestStars: bigint("latest_stars", { mode: "bigint" }).notNull(),
  latestForks: bigint("latest_forks", { mode: "bigint" }).notNull(),
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
}, (table) => [
  index("repositories_account_idx").on(table.accountId),
  uniqueIndex("repositories_public_owner_name_unique")
    .on(table.accountId, sql`lower(${table.name})`)
    .where(sql`${table.publicAvailable}`),
  check("repositories_stars_nonnegative", sql`${table.latestStars} >= 0`),
  check("repositories_forks_nonnegative", sql`${table.latestForks} >= 0`),
]);

export const sourceStates = pgTable("source_states", {
  source: syncSource("source").notNull(),
  subjectKey: text("subject_key").notNull(),
  status: syncStatus("status").notNull(),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  nextDueAt: timestamp("next_due_at", { withTimezone: true }),
  errorCode: text("error_code"),
}, (table) => [
  primaryKey({ columns: [table.source, table.subjectKey] }),
  index("source_states_next_due_idx").on(table.nextDueAt),
]);
