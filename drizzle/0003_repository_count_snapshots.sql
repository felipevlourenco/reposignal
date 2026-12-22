CREATE TABLE "repo_daily_snapshots" (
	"repository_id" bigint NOT NULL,
	"day" date NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"stars" bigint NOT NULL,
	"forks" bigint NOT NULL,
	CONSTRAINT "repo_daily_snapshots_repository_id_day_pk" PRIMARY KEY("repository_id","day"),
	CONSTRAINT "repo_daily_snapshots_stars_nonnegative" CHECK ("repo_daily_snapshots"."stars" >= 0),
	CONSTRAINT "repo_daily_snapshots_forks_nonnegative" CHECK ("repo_daily_snapshots"."forks" >= 0)
);
--> statement-breakpoint
ALTER TABLE "repo_daily_snapshots" ADD CONSTRAINT "repo_daily_snapshots_repository_id_repositories_id_fk" FOREIGN KEY ("repository_id") REFERENCES "public"."repositories"("id") ON DELETE cascade ON UPDATE no action;