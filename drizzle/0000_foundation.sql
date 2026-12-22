CREATE TYPE "public"."github_account_kind" AS ENUM('user', 'org');--> statement-breakpoint
CREATE TYPE "public"."sync_source" AS ENUM('catalog', 'repo_counts', 'releases', 'issues', 'pulls', 'npm', 'views', 'clones', 'referrers', 'paths');--> statement-breakpoint
CREATE TYPE "public"."sync_status" AS ENUM('queued', 'ok', 'failed', 'permission_required');--> statement-breakpoint
CREATE TABLE "github_accounts" (
	"id" bigint PRIMARY KEY NOT NULL,
	"login" text NOT NULL,
	"kind" "github_account_kind" NOT NULL,
	"name" text,
	"avatar_url" text,
	"profile_url" text
);
--> statement-breakpoint
CREATE TABLE "repositories" (
	"id" bigint PRIMARY KEY NOT NULL,
	"account_id" bigint NOT NULL,
	"name" text NOT NULL,
	"html_url" text NOT NULL,
	"description" text,
	"language" text,
	"is_fork" boolean NOT NULL,
	"is_archived" boolean NOT NULL,
	"public_available" boolean NOT NULL,
	"latest_stars" bigint NOT NULL,
	"latest_forks" bigint NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "repositories_stars_nonnegative" CHECK ("repositories"."latest_stars" >= 0),
	CONSTRAINT "repositories_forks_nonnegative" CHECK ("repositories"."latest_forks" >= 0)
);
--> statement-breakpoint
CREATE TABLE "source_states" (
	"source" "sync_source" NOT NULL,
	"subject_key" text NOT NULL,
	"status" "sync_status" NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"next_due_at" timestamp with time zone,
	"error_code" text,
	CONSTRAINT "source_states_source_subject_key_pk" PRIMARY KEY("source","subject_key")
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "repositories" ADD CONSTRAINT "repositories_account_id_github_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."github_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "github_accounts_login_unique" ON "github_accounts" USING btree (lower("login"));--> statement-breakpoint
CREATE INDEX "repositories_account_idx" ON "repositories" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "repositories_public_owner_name_unique" ON "repositories" USING btree ("account_id",lower("name")) WHERE "repositories"."public_available";--> statement-breakpoint
CREATE INDEX "source_states_next_due_idx" ON "source_states" USING btree ("next_due_at");