CREATE TABLE "npm_daily_downloads" (
	"package_id" uuid NOT NULL,
	"day" date NOT NULL,
	"downloads" bigint NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "npm_daily_downloads_package_id_day_pk" PRIMARY KEY("package_id","day"),
	CONSTRAINT "npm_daily_downloads_nonnegative" CHECK ("npm_daily_downloads"."downloads" >= 0)
);
--> statement-breakpoint
ALTER TABLE "npm_daily_downloads" ADD CONSTRAINT "npm_daily_downloads_package_id_npm_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."npm_packages"("id") ON DELETE no action ON UPDATE no action;