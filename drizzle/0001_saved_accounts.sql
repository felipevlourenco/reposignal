CREATE TABLE "browser_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"cookie_token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"github_user_id" bigint,
	"github_token_ciphertext" text,
	"github_token_expires_at" timestamp with time zone,
	CONSTRAINT "browser_sessions_cookie_token_hash_unique" UNIQUE("cookie_token_hash")
);
--> statement-breakpoint
CREATE TABLE "saved_account_rate_limits" (
	"client_key" text NOT NULL,
	"window_at" timestamp with time zone NOT NULL,
	"requests" integer NOT NULL,
	CONSTRAINT "saved_account_rate_limits_client_key_window_at_pk" PRIMARY KEY("client_key","window_at")
);
--> statement-breakpoint
CREATE TABLE "saved_accounts" (
	"workspace_id" uuid NOT NULL,
	"account_id" bigint NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_accounts_workspace_id_account_id_pk" PRIMARY KEY("workspace_id","account_id")
);
--> statement-breakpoint
ALTER TABLE "browser_sessions" ADD CONSTRAINT "browser_sessions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_accounts" ADD CONSTRAINT "saved_accounts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_accounts" ADD CONSTRAINT "saved_accounts_account_id_github_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."github_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "browser_sessions_workspace_expires_idx" ON "browser_sessions" USING btree ("workspace_id","expires_at");--> statement-breakpoint
CREATE INDEX "saved_account_rate_limits_window_idx" ON "saved_account_rate_limits" USING btree ("window_at");--> statement-breakpoint
CREATE INDEX "saved_accounts_account_idx" ON "saved_accounts" USING btree ("account_id");