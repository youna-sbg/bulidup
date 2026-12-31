ALTER TABLE "organization" ADD COLUMN "demo_owner" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "demo_seed" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "demo_retired_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "demo_replaces" uuid;--> statement-breakpoint
ALTER TABLE "organization" ADD CONSTRAINT "organization_demo_owner_app_user_id_fk" FOREIGN KEY ("demo_owner") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "active_demo_owner" ON "organization" USING btree ("demo_owner") WHERE "organization"."demo_retired_at" is null and "organization"."demo_owner" is not null;--> statement-breakpoint
ALTER TABLE "organization" ADD CONSTRAINT "demo_provenance" CHECK (("organization"."demo_owner" is not null and "organization"."demo_seed" is not null)
    or ("organization"."demo_owner" is null and "organization"."demo_seed" is null and "organization"."demo_retired_at" is null and "organization"."demo_replaces" is null));