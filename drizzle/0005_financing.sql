CREATE TABLE "model_facility" (
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"basis" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"updated" timestamp with time zone DEFAULT now() NOT NULL,
	"batch" uuid,
	"source_row" integer,
	"unknown" text[] DEFAULT '{}'::text[] NOT NULL,
	"principal" numeric(24, 6) NOT NULL,
	"currency" text NOT NULL,
	"starts" date NOT NULL,
	"maturity" date NOT NULL,
	"rate_type" text NOT NULL,
	"annual_rate" numeric(24, 6) NOT NULL,
	"variable_terms" text,
	"frequency" text NOT NULL,
	"grace_end" date,
	"balloon" numeric(24, 6),
	"state" text NOT NULL,
	"drawn" date,
	CONSTRAINT "model_facility_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_facility"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_facility"."name") <> '' AND "model_facility"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_facility"."status" in ('active','archived') AND "model_facility"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "principal_valid" CHECK ("model_facility"."principal" > 0 and "model_facility"."balloon" between 0 and "model_facility"."principal"),
	CONSTRAINT "currency_valid" CHECK ("model_facility"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "facility_dates" CHECK ("model_facility"."maturity" >= "model_facility"."starts" and ("model_facility"."grace_end" is null or "model_facility"."grace_end" between "model_facility"."starts" and "model_facility"."maturity") and ("model_facility"."drawn" is null or "model_facility"."drawn" between "model_facility"."starts" and "model_facility"."maturity")),
	CONSTRAINT "facility_rate" CHECK ("model_facility"."annual_rate" >= 0 and (("model_facility"."rate_type" = 'fixed' and "model_facility"."variable_terms" is null) or ("model_facility"."rate_type" = 'variable' and nullif(trim("model_facility"."variable_terms"), '') is not null))),
	CONSTRAINT "frequency_valid" CHECK ("model_facility"."frequency" in ('weekly','monthly','quarterly','yearly','custom','once')),
	CONSTRAINT "facility_draw" CHECK (("model_facility"."state" = 'planned' and "model_facility"."drawn" is null) or ("model_facility"."state" in ('active','closed') and "model_facility"."drawn" is not null and "model_facility"."basis" = 'fact'))
);
--> statement-breakpoint
ALTER TABLE "model_facility" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_installment" (
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"basis" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"updated" timestamp with time zone DEFAULT now() NOT NULL,
	"batch" uuid,
	"source_row" integer,
	"unknown" text[] DEFAULT '{}'::text[] NOT NULL,
	"facility" text NOT NULL,
	"due" date NOT NULL,
	"principal" numeric(24, 6) NOT NULL,
	"interest" numeric(24, 6) NOT NULL,
	"fee" numeric(24, 6) NOT NULL,
	CONSTRAINT "model_installment_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_installment"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_installment"."name") <> '' AND "model_installment"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_installment"."status" in ('active','archived') AND "model_installment"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "allocation_valid" CHECK ("model_installment"."principal" >= 0 and "model_installment"."interest" >= 0 and "model_installment"."fee" >= 0 and "model_installment"."principal" + "model_installment"."interest" + "model_installment"."fee" > 0)
);
--> statement-breakpoint
ALTER TABLE "model_installment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_repayment" (
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"basis" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"updated" timestamp with time zone DEFAULT now() NOT NULL,
	"batch" uuid,
	"source_row" integer,
	"unknown" text[] DEFAULT '{}'::text[] NOT NULL,
	"installment" text NOT NULL,
	"paid" date NOT NULL,
	"principal" numeric(24, 6) NOT NULL,
	"interest" numeric(24, 6) NOT NULL,
	"fee" numeric(24, 6) NOT NULL,
	CONSTRAINT "model_repayment_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_repayment"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_repayment"."name") <> '' AND "model_repayment"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_repayment"."status" in ('active','archived') AND "model_repayment"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "allocation_valid" CHECK ("model_repayment"."principal" >= 0 and "model_repayment"."interest" >= 0 and "model_repayment"."fee" >= 0 and "model_repayment"."principal" + "model_repayment"."interest" + "model_repayment"."fee" > 0),
	CONSTRAINT "actual_repayment" CHECK ("model_repayment"."basis" = 'fact')
);
--> statement-breakpoint
ALTER TABLE "model_repayment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "model_facility" ADD CONSTRAINT "model_facility_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_facility" ADD CONSTRAINT "model_facility_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_installment" ADD CONSTRAINT "model_installment_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_installment" ADD CONSTRAINT "model_installment_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_installment" ADD CONSTRAINT "model_installment_org_id_facility_model_facility_org_id_code_fk" FOREIGN KEY ("org_id","facility") REFERENCES "public"."model_facility"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_repayment" ADD CONSTRAINT "model_repayment_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_repayment" ADD CONSTRAINT "model_repayment_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_repayment" ADD CONSTRAINT "model_repayment_org_id_installment_model_installment_org_id_code_fk" FOREIGN KEY ("org_id","installment") REFERENCES "public"."model_installment"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "model_facility_org_id_status_index" ON "model_facility" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_installment_org_id_status_index" ON "model_installment" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_installment_org_id_facility_index" ON "model_installment" USING btree ("org_id","facility");--> statement-breakpoint
CREATE INDEX "model_repayment_org_id_status_index" ON "model_repayment" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_repayment_org_id_installment_index" ON "model_repayment" USING btree ("org_id","installment");
--> statement-breakpoint
DO $policies$
DECLARE
  target text;
  readable text := $expr$org_id::text = current_setting('app.org', true) AND EXISTS (
    SELECT 1 FROM membership m JOIN role_permission p ON p.role_id=m.role_id
    WHERE m.org_id::text=current_setting('app.org',true) AND m.user_id=current_setting('app.actor',true)
      AND m.revoked_at IS NULL AND p.permission_id='workspace.read')$expr$;
  writable text := replace(readable, 'workspace.read', 'model.write');
BEGIN
  FOREACH target IN ARRAY ARRAY['model_facility','model_installment','model_repayment'] LOOP
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', target);
    EXECUTE format('CREATE POLICY read_model ON %I FOR SELECT USING (%s)', target, readable);
    EXECUTE format('CREATE POLICY insert_model ON %I FOR INSERT WITH CHECK (%s)', target, writable);
    EXECUTE format('CREATE POLICY update_model ON %I FOR UPDATE USING (%s) WITH CHECK (%s)', target, writable, writable);
    EXECUTE format('CREATE POLICY simulation_no_insert ON public.%I AS RESTRICTIVE FOR INSERT WITH CHECK (current_setting(''app.simulation_only'',true) IS DISTINCT FROM ''yes'')',target);
    EXECUTE format('CREATE POLICY simulation_no_update ON public.%I AS RESTRICTIVE FOR UPDATE USING (current_setting(''app.simulation_only'',true) IS DISTINCT FROM ''yes'')',target);
  END LOOP;
END $policies$;