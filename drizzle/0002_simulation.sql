CREATE TABLE "sim_revision" (
	"org" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"actor" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"scenario" uuid NOT NULL,
	"number" integer NOT NULL,
	"snapshot" uuid NOT NULL,
	"baseline" uuid,
	"parent" uuid,
	"operation" text NOT NULL,
	"plan" jsonb NOT NULL,
	CONSTRAINT "sim_revision_org_id_pk" PRIMARY KEY("org","id"),
	CONSTRAINT "sim_revision_org_scenario_number_unique" UNIQUE("org","scenario","number"),
	CONSTRAINT "valid_revision" CHECK ("sim_revision"."number" > 0)
);
--> statement-breakpoint
ALTER TABLE "sim_revision" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sim_run" (
	"org" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"actor" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"revision" uuid NOT NULL,
	"replay" uuid,
	"engine" text NOT NULL,
	"runtime" text NOT NULL,
	"digest" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"started" timestamp with time zone,
	"finished" timestamp with time zone,
	"lease" uuid,
	"expires" timestamp with time zone,
	"progress" integer DEFAULT 0 NOT NULL,
	"error" text,
	"result" jsonb,
	CONSTRAINT "sim_run_org_id_pk" PRIMARY KEY("org","id"),
	CONSTRAINT "progress_range" CHECK ("sim_run"."progress" between 0 and 100),
	CONSTRAINT "run_state" CHECK ("sim_run"."status" in ('queued','running','cancelled','failed','complete','incomplete')),
	CONSTRAINT "run_output" CHECK (("sim_run"."status" in ('complete','incomplete')) = ("sim_run"."result" is not null))
);
--> statement-breakpoint
ALTER TABLE "sim_run" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sim_scenario" (
	"org" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"actor" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"archived" timestamp with time zone,
	"head" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "sim_scenario_org_id_pk" PRIMARY KEY("org","id"),
	CONSTRAINT "valid_head" CHECK ("sim_scenario"."head" > 0)
);
--> statement-breakpoint
ALTER TABLE "sim_scenario" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sim_snapshot" (
	"org" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"actor" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"digest" text NOT NULL,
	"facts" jsonb NOT NULL,
	CONSTRAINT "sim_snapshot_org_id_pk" PRIMARY KEY("org","id")
);
--> statement-breakpoint
ALTER TABLE "sim_snapshot" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sim_revision" ADD CONSTRAINT "sim_revision_org_organization_id_fk" FOREIGN KEY ("org") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_revision" ADD CONSTRAINT "sim_revision_org_actor_membership_org_id_user_id_fk" FOREIGN KEY ("org","actor") REFERENCES "public"."membership"("org_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_revision" ADD CONSTRAINT "sim_revision_org_scenario_sim_scenario_org_id_fk" FOREIGN KEY ("org","scenario") REFERENCES "public"."sim_scenario"("org","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_revision" ADD CONSTRAINT "sim_revision_org_snapshot_sim_snapshot_org_id_fk" FOREIGN KEY ("org","snapshot") REFERENCES "public"."sim_snapshot"("org","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_revision" ADD CONSTRAINT "sim_revision_org_parent_sim_revision_org_id_fk" FOREIGN KEY ("org","parent") REFERENCES "public"."sim_revision"("org","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_revision" ADD CONSTRAINT "sim_revision_org_baseline_sim_revision_org_id_fk" FOREIGN KEY ("org","baseline") REFERENCES "public"."sim_revision"("org","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_run" ADD CONSTRAINT "sim_run_org_organization_id_fk" FOREIGN KEY ("org") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_run" ADD CONSTRAINT "sim_run_org_actor_membership_org_id_user_id_fk" FOREIGN KEY ("org","actor") REFERENCES "public"."membership"("org_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_run" ADD CONSTRAINT "sim_run_org_revision_sim_revision_org_id_fk" FOREIGN KEY ("org","revision") REFERENCES "public"."sim_revision"("org","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_run" ADD CONSTRAINT "sim_run_org_replay_sim_run_org_id_fk" FOREIGN KEY ("org","replay") REFERENCES "public"."sim_run"("org","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_scenario" ADD CONSTRAINT "sim_scenario_org_organization_id_fk" FOREIGN KEY ("org") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_scenario" ADD CONSTRAINT "sim_scenario_org_actor_membership_org_id_user_id_fk" FOREIGN KEY ("org","actor") REFERENCES "public"."membership"("org_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_snapshot" ADD CONSTRAINT "sim_snapshot_org_organization_id_fk" FOREIGN KEY ("org") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_snapshot" ADD CONSTRAINT "sim_snapshot_org_actor_membership_org_id_user_id_fk" FOREIGN KEY ("org","actor") REFERENCES "public"."membership"("org_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sim_run_org_created_index" ON "sim_run" USING btree ("org","created");--> statement-breakpoint
CREATE UNIQUE INDEX "one_live_run" ON "sim_run" USING btree ("org","revision") WHERE "sim_run"."status" in ('queued','running');
--> statement-breakpoint
INSERT INTO permission (id) VALUES ('simulation.write');
INSERT INTO role_permission (role_id,permission_id)
SELECT id, 'simulation.write' FROM role WHERE id IN ('owner','admin','manager');
--> statement-breakpoint
DO $policies$
DECLARE
  target text;
  readable text := $expr$org::text = current_setting('app.org', true) AND EXISTS (
    SELECT 1 FROM membership m JOIN role_permission p ON p.role_id=m.role_id
    WHERE m.org_id::text=current_setting('app.org',true) AND m.user_id=current_setting('app.actor',true)
      AND m.revoked_at IS NULL AND p.permission_id='workspace.read')$expr$;
  writable text := replace(readable, 'workspace.read', 'simulation.write');
BEGIN
  FOREACH target IN ARRAY ARRAY['sim_snapshot','sim_scenario','sim_revision','sim_run'] LOOP
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', target);
    EXECUTE format('CREATE POLICY sim_read ON %I FOR SELECT USING (%s)', target, readable);
    EXECUTE format('CREATE POLICY sim_insert ON %I FOR INSERT WITH CHECK (%s AND actor=current_setting(''app.actor'',true))', target, writable);
    IF target = 'sim_scenario' THEN
      EXECUTE format('CREATE POLICY sim_edit ON %I FOR UPDATE USING (%s) WITH CHECK (%s)',target,writable,writable);
    ELSIF target = 'sim_run' THEN
      EXECUTE format('CREATE POLICY sim_execute ON %I FOR UPDATE USING (%s AND status IN (''queued'',''running'')) WITH CHECK (%s)',target,writable,writable);
    END IF;
  END LOOP;
END $policies$;
--> statement-breakpoint
-- Deny model writes on every simulation transaction, even for an organization owner.
DO $guard$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['model_revision','model_batch','model_profile','model_branch','model_unit','model_period','model_category','model_item','model_variant','model_price','model_party','model_employee','model_location','model_stock','model_resource','model_capacity','model_order','model_line','model_invoice','model_payment','model_expense','model_account','model_entry','model_commitment']
  LOOP
    EXECUTE format('CREATE POLICY simulation_no_insert ON public.%I AS RESTRICTIVE FOR INSERT WITH CHECK (current_setting(''app.simulation_only'',true) IS DISTINCT FROM ''yes'')',target);
    EXECUTE format('CREATE POLICY simulation_no_update ON public.%I AS RESTRICTIVE FOR UPDATE USING (current_setting(''app.simulation_only'',true) IS DISTINCT FROM ''yes'')',target);
  END LOOP;
END $guard$;
