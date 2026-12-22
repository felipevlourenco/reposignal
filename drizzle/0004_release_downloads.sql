CREATE TABLE "release_asset_snapshots" (
	"repository_id" bigint NOT NULL,
	"day" date NOT NULL,
	"asset_id" bigint NOT NULL,
	"downloads" bigint NOT NULL,
	CONSTRAINT "release_asset_snapshots_repository_id_day_asset_id_pk" PRIMARY KEY("repository_id","day","asset_id"),
	CONSTRAINT "release_asset_snapshots_downloads_nonnegative" CHECK ("release_asset_snapshots"."downloads" >= 0)
);
--> statement-breakpoint
CREATE TABLE "release_assets" (
	"id" bigint PRIMARY KEY NOT NULL,
	"release_id" bigint NOT NULL,
	"filename" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "release_scan_versions" (
	"repository_id" bigint NOT NULL,
	"day" date NOT NULL,
	"release_id" bigint NOT NULL,
	CONSTRAINT "release_scan_versions_repository_id_day_release_id_pk" PRIMARY KEY("repository_id","day","release_id")
);
--> statement-breakpoint
CREATE TABLE "release_scans" (
	"repository_id" bigint NOT NULL,
	"day" date NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "release_scans_repository_id_day_pk" PRIMARY KEY("repository_id","day")
);
--> statement-breakpoint
CREATE TABLE "releases" (
	"id" bigint PRIMARY KEY NOT NULL,
	"repository_id" bigint NOT NULL,
	"tag" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"html_url" text NOT NULL,
	"is_prerelease" boolean NOT NULL
);
--> statement-breakpoint
ALTER TABLE "release_asset_snapshots" ADD CONSTRAINT "release_asset_snapshots_asset_id_release_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."release_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_asset_snapshots" ADD CONSTRAINT "release_asset_snapshots_repository_id_day_release_scans_repository_id_day_fk" FOREIGN KEY ("repository_id","day") REFERENCES "public"."release_scans"("repository_id","day") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_assets" ADD CONSTRAINT "release_assets_release_id_releases_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."releases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_scan_versions" ADD CONSTRAINT "release_scan_versions_release_id_releases_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."releases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_scan_versions" ADD CONSTRAINT "release_scan_versions_repository_id_day_release_scans_repository_id_day_fk" FOREIGN KEY ("repository_id","day") REFERENCES "public"."release_scans"("repository_id","day") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_scans" ADD CONSTRAINT "release_scans_repository_id_repositories_id_fk" FOREIGN KEY ("repository_id") REFERENCES "public"."repositories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_repository_id_repositories_id_fk" FOREIGN KEY ("repository_id") REFERENCES "public"."repositories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "release_asset_snapshots_asset_idx" ON "release_asset_snapshots" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "release_assets_release_idx" ON "release_assets" USING btree ("release_id");--> statement-breakpoint
CREATE INDEX "release_scan_versions_release_idx" ON "release_scan_versions" USING btree ("release_id");--> statement-breakpoint
CREATE INDEX "releases_repository_idx" ON "releases" USING btree ("repository_id");