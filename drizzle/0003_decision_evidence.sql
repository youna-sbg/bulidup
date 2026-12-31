CREATE TABLE "decision_revision" (
	"org" uuid NOT NULL,
	"id" uuid NOT NULL,
	"version" integer NOT NULL,
	"actor" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"title" text NOT NULL,
	"evidence" jsonb NOT NULL,
	"digest" text NOT NULL,
	CONSTRAINT "decision_revision_org_id_version_pk" PRIMARY KEY("org","id","version"),
	CONSTRAINT "decision_positive_version" CHECK ("decision_revision"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "decision_revision" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "decision_source" (
	"org" uuid NOT NULL,
	"id" uuid NOT NULL,
	"version" integer NOT NULL,
	"run" uuid NOT NULL,
	CONSTRAINT "decision_source_org_id_version_run_pk" PRIMARY KEY("org","id","version","run")
);
--> statement-breakpoint
ALTER TABLE "decision_source" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "decision_revision" ADD CONSTRAINT "decision_revision_org_actor_membership_org_id_user_id_fk" FOREIGN KEY ("org","actor") REFERENCES "public"."membership"("org_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_source" ADD CONSTRAINT "decision_source_org_id_version_decision_revision_org_id_version_fk" FOREIGN KEY ("org","id","version") REFERENCES "public"."decision_revision"("org","id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_source" ADD CONSTRAINT "decision_source_org_run_sim_run_org_id_fk" FOREIGN KEY ("org","run") REFERENCES "public"."sim_run"("org","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decision_revision_org_created_index" ON "decision_revision" USING btree ("org","created");
--> statement-breakpoint
INSERT INTO permission(id) VALUES ('decision.write');
INSERT INTO role_permission(role_id,permission_id) SELECT id,'decision.write' FROM role WHERE id IN ('owner','admin','manager');
DO $policies$
DECLARE
  target text;
  readable text := $expr$org::text=current_setting('app.org',true) AND EXISTS (
    SELECT 1 FROM membership m JOIN role_permission p ON p.role_id=m.role_id
    WHERE m.org_id::text=current_setting('app.org',true) AND m.user_id=current_setting('app.actor',true)
      AND m.revoked_at IS NULL AND p.permission_id='workspace.read')$expr$;
BEGIN
  FOREACH target IN ARRAY ARRAY['decision_revision','decision_source'] LOOP
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',target);
    EXECUTE format('CREATE POLICY decision_read ON %I FOR SELECT USING (%s)',target,readable);
    EXECUTE format('CREATE POLICY decision_insert ON %I FOR INSERT WITH CHECK (%s AND %s)',target,
      replace(readable,'workspace.read','decision.write'),CASE WHEN target='decision_revision' THEN 'actor=current_setting(''app.actor'',true)' ELSE 'true' END);
  END LOOP;
END $policies$;