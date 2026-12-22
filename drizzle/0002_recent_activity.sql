CREATE TYPE "public"."activity_kind" AS ENUM('issue', 'pull');--> statement-breakpoint
CREATE TABLE "recent_activity_cache" (
	"repository_id" bigint NOT NULL,
	"kind" "activity_kind" NOT NULL,
	"items" jsonb NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "recent_activity_cache_repository_id_kind_pk" PRIMARY KEY("repository_id","kind")
);
--> statement-breakpoint
ALTER TABLE "recent_activity_cache" ADD CONSTRAINT "recent_activity_cache_repository_id_repositories_id_fk" FOREIGN KEY ("repository_id") REFERENCES "public"."repositories"("id") ON DELETE cascade ON UPDATE no action;