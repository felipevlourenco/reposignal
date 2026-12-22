CREATE TABLE "npm_packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "npm_packages_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "repo_package_links" (
	"workspace_id" uuid NOT NULL,
	"repository_id" bigint NOT NULL,
	"package_id" uuid NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "repo_package_links_workspace_id_repository_id_package_id_pk" PRIMARY KEY("workspace_id","repository_id","package_id")
);
--> statement-breakpoint
ALTER TABLE "repo_package_links" ADD CONSTRAINT "repo_package_links_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repo_package_links" ADD CONSTRAINT "repo_package_links_repository_id_repositories_id_fk" FOREIGN KEY ("repository_id") REFERENCES "public"."repositories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repo_package_links" ADD CONSTRAINT "repo_package_links_package_id_npm_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."npm_packages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "repo_package_links_repository_idx" ON "repo_package_links" USING btree ("repository_id");--> statement-breakpoint
CREATE INDEX "repo_package_links_package_idx" ON "repo_package_links" USING btree ("package_id");