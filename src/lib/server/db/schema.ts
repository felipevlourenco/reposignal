import { sql } from "drizzle-orm";
import type { ActivityItem } from "../../../features/repositories/activity-types";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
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

export const browserSessions = pgTable("browser_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  cookieTokenHash: text("cookie_token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  githubUserId: bigint("github_user_id", { mode: "bigint" }),
  githubTokenCiphertext: text("github_token_ciphertext"),
  githubTokenExpiresAt: timestamp("github_token_expires_at", { withTimezone: true }),
}, (table) => [
  index("browser_sessions_workspace_expires_idx").on(table.workspaceId, table.expiresAt),
]);

export const savedAccounts = pgTable("saved_accounts", {
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  accountId: bigint("account_id", { mode: "bigint" }).notNull()
    .references(() => githubAccounts.id),
  savedAt: timestamp("saved_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.workspaceId, table.accountId] }),
  index("saved_accounts_account_idx").on(table.accountId),
]);

export const savedAccountRateLimits = pgTable("saved_account_rate_limits", {
  clientKey: text("client_key").notNull(),
  windowAt: timestamp("window_at", { withTimezone: true }).notNull(),
  requests: integer("requests").notNull(),
}, (table) => [
  primaryKey({ columns: [table.clientKey, table.windowAt] }),
  index("saved_account_rate_limits_window_idx").on(table.windowAt),
]);

export const activityKind = pgEnum("activity_kind", ["issue", "pull"]);

export const recentActivityCache = pgTable("recent_activity_cache", {
  repositoryId: bigint("repository_id", { mode: "bigint" }).notNull()
    .references(() => repositories.id, { onDelete: "cascade" }),
  kind: activityKind("kind").notNull(),
  items: jsonb("items").$type<ActivityItem[]>().notNull(),
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.repositoryId, table.kind] }),
]);

export const repoDailySnapshots = pgTable("repo_daily_snapshots", {
  repositoryId: bigint("repository_id", { mode: "bigint" }).notNull()
    .references(() => repositories.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
  stars: bigint("stars", { mode: "bigint" }).notNull(),
  forks: bigint("forks", { mode: "bigint" }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.repositoryId, table.day] }),
  check("repo_daily_snapshots_stars_nonnegative", sql`${table.stars} >= 0`),
  check("repo_daily_snapshots_forks_nonnegative", sql`${table.forks} >= 0`),
]);

export const releases = pgTable("releases", {
  id: bigint("id", { mode: "bigint" }).primaryKey(),
  repositoryId: bigint("repository_id", { mode: "bigint" }).notNull()
    .references(() => repositories.id, { onDelete: "cascade" }),
  tag: text("tag").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  htmlUrl: text("html_url").notNull(),
  isPrerelease: boolean("is_prerelease").notNull(),
}, (table) => [
  index("releases_repository_idx").on(table.repositoryId),
]);

export const releaseAssets = pgTable("release_assets", {
  id: bigint("id", { mode: "bigint" }).primaryKey(),
  releaseId: bigint("release_id", { mode: "bigint" }).notNull()
    .references(() => releases.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
}, (table) => [
  index("release_assets_release_idx").on(table.releaseId),
]);

export const releaseScans = pgTable("release_scans", {
  repositoryId: bigint("repository_id", { mode: "bigint" }).notNull()
    .references(() => repositories.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.repositoryId, table.day] }),
]);

export const releaseScanVersions = pgTable("release_scan_versions", {
  repositoryId: bigint("repository_id", { mode: "bigint" }).notNull(),
  day: date("day").notNull(),
  releaseId: bigint("release_id", { mode: "bigint" }).notNull()
    .references(() => releases.id, { onDelete: "cascade" }),
}, (table) => [
  primaryKey({ columns: [table.repositoryId, table.day, table.releaseId] }),
  foreignKey({
    columns: [table.repositoryId, table.day],
    foreignColumns: [releaseScans.repositoryId, releaseScans.day],
  }).onDelete("cascade"),
  index("release_scan_versions_release_idx").on(table.releaseId),
]);

export const releaseAssetSnapshots = pgTable("release_asset_snapshots", {
  repositoryId: bigint("repository_id", { mode: "bigint" }).notNull(),
  day: date("day").notNull(),
  assetId: bigint("asset_id", { mode: "bigint" }).notNull()
    .references(() => releaseAssets.id, { onDelete: "cascade" }),
  downloads: bigint("downloads", { mode: "bigint" }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.repositoryId, table.day, table.assetId] }),
  foreignKey({
    columns: [table.repositoryId, table.day],
    foreignColumns: [releaseScans.repositoryId, releaseScans.day],
  }).onDelete("cascade"),
  index("release_asset_snapshots_asset_idx").on(table.assetId),
  check("release_asset_snapshots_downloads_nonnegative", sql`${table.downloads} >= 0`),
]);

export const npmPackages = pgTable("npm_packages", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull().unique(),
});

export const repoPackageLinks = pgTable("repo_package_links", {
  workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  repositoryId: bigint("repository_id", { mode: "bigint" }).notNull()
    .references(() => repositories.id, { onDelete: "cascade" }),
  packageId: uuid("package_id").notNull().references(() => npmPackages.id),
  linkedAt: timestamp("linked_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.workspaceId, table.repositoryId, table.packageId] }),
  index("repo_package_links_repository_idx").on(table.repositoryId),
  index("repo_package_links_package_idx").on(table.packageId),
]);

export const npmDailyDownloads = pgTable("npm_daily_downloads", {
  packageId: uuid("package_id").notNull().references(() => npmPackages.id),
  day: date("day").notNull(),
  downloads: bigint("downloads", { mode: "bigint" }).notNull(),
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.packageId, table.day] }),
  check("npm_daily_downloads_nonnegative", sql`${table.downloads} >= 0`),
]);
