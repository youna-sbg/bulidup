CREATE TABLE "export_audit" (
	"org" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"actor" text NOT NULL,
	"kind" text NOT NULL,
	"inputs" jsonb NOT NULL,
	"output_digest" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "export_audit_org_id_pk" PRIMARY KEY("org","id"),
	CONSTRAINT "export_kind" CHECK ("export_audit"."kind" in ('actuals','forecast')),
	CONSTRAINT "export_digest" CHECK ("export_audit"."output_digest" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "export_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "export_audit" ADD CONSTRAINT "export_audit_org_actor_membership_org_id_user_id_fk" FOREIGN KEY ("org","actor") REFERENCES "public"."membership"("org_id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE export_audit FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY export_own_read ON export_audit FOR SELECT USING (
  org::text=current_setting('app.org',true) AND actor=current_setting('app.actor',true) AND EXISTS (
    SELECT 1 FROM membership m JOIN role_permission p ON p.role_id=m.role_id
    WHERE m.org_id=org AND m.user_id=actor AND m.revoked_at IS NULL AND p.permission_id='workspace.read'));
--> statement-breakpoint
CREATE POLICY export_own_append ON export_audit FOR INSERT WITH CHECK (
  org::text=current_setting('app.org',true) AND actor=current_setting('app.actor',true) AND EXISTS (
    SELECT 1 FROM membership m JOIN role_permission p ON p.role_id=m.role_id
    WHERE m.org_id=org AND m.user_id=actor AND m.revoked_at IS NULL AND p.permission_id='workspace.read'));
--> statement-breakpoint
CREATE FUNCTION reject_export_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Export audit is append-only' USING ERRCODE='55000'; END $$;
--> statement-breakpoint
CREATE TRIGGER export_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON export_audit
  FOR EACH STATEMENT EXECUTE FUNCTION reject_export_audit_mutation();