CREATE TABLE "model_contract" (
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
	"party" text NOT NULL,
	"terms" text NOT NULL,
	CONSTRAINT "model_contract_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_contract"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_contract"."name") <> '' AND "model_contract"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_contract"."status" in ('active','archived') AND "model_contract"."basis" in ('fact','assumption','forecast','calculated'))
);
--> statement-breakpoint
ALTER TABLE "model_contract" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_project" (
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
	"description" text,
	CONSTRAINT "model_project_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_project"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_project"."name") <> '' AND "model_project"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_project"."status" in ('active','archived') AND "model_project"."basis" in ('fact','assumption','forecast','calculated'))
);
--> statement-breakpoint
ALTER TABLE "model_project" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_movement" (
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
	"kind" text NOT NULL,
	"item" text NOT NULL,
	"variant" text,
	"origin" text,
	"destination" text,
	"occurred" date NOT NULL,
	"quantity" numeric(24, 6) NOT NULL,
	CONSTRAINT "model_movement_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_movement"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_movement"."name") <> '' AND "model_movement"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_movement"."status" in ('active','archived') AND "model_movement"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "positive_quantity" CHECK ("model_movement"."quantity" > 0),
	CONSTRAINT "movement_sites" CHECK (("model_movement"."kind"='receipt' AND "model_movement"."origin" IS NULL AND "model_movement"."destination" IS NOT NULL) OR
    ("model_movement"."kind"='issue' AND "model_movement"."destination" IS NULL AND "model_movement"."origin" IS NOT NULL) OR
    ("model_movement"."kind"='transfer' AND "model_movement"."origin" IS NOT NULL AND "model_movement"."destination" IS NOT NULL AND "model_movement"."origin"<>"model_movement"."destination"))
);
--> statement-breakpoint
ALTER TABLE "model_movement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_recipe" (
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
	"output" text NOT NULL,
	"input" text NOT NULL,
	"quantity" numeric(24, 6) NOT NULL,
	CONSTRAINT "model_recipe_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_recipe"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_recipe"."name") <> '' AND "model_recipe"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_recipe"."status" in ('active','archived') AND "model_recipe"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "recipe_inputs" CHECK ("model_recipe"."input" <> "model_recipe"."output" AND "model_recipe"."quantity">0)
);
--> statement-breakpoint
ALTER TABLE "model_recipe" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_reservation" (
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
	"line_ref" text NOT NULL,
	"location" text NOT NULL,
	"starts" date NOT NULL,
	"ends" date,
	"quantity" numeric(24, 6) NOT NULL,
	CONSTRAINT "model_reservation_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_reservation"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_reservation"."name") <> '' AND "model_reservation"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_reservation"."status" in ('active','archived') AND "model_reservation"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "reservation_range" CHECK ("model_reservation"."quantity">0 AND "model_reservation"."ends">="model_reservation"."starts")
);
--> statement-breakpoint
ALTER TABLE "model_reservation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "model_entry" ADD COLUMN "reverses" text;--> statement-breakpoint
ALTER TABLE "model_line" ADD COLUMN "line_number" integer;--> statement-breakpoint
ALTER TABLE "model_order" ADD COLUMN "project_ref" text;--> statement-breakpoint
ALTER TABLE "model_order" ADD COLUMN "contract_ref" text;--> statement-breakpoint
ALTER TABLE "model_party" ADD COLUMN "source_connection" text;--> statement-breakpoint
ALTER TABLE "model_party" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "model_revision" ADD COLUMN "lineage" jsonb;--> statement-breakpoint
ALTER TABLE "model_contract" ADD CONSTRAINT "model_contract_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_contract" ADD CONSTRAINT "model_contract_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_contract" ADD CONSTRAINT "model_contract_org_id_party_model_party_org_id_code_fk" FOREIGN KEY ("org_id","party") REFERENCES "public"."model_party"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_project" ADD CONSTRAINT "model_project_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_project" ADD CONSTRAINT "model_project_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_movement" ADD CONSTRAINT "model_movement_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_movement" ADD CONSTRAINT "model_movement_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_movement" ADD CONSTRAINT "model_movement_org_id_item_model_item_org_id_code_fk" FOREIGN KEY ("org_id","item") REFERENCES "public"."model_item"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_movement" ADD CONSTRAINT "model_movement_org_id_variant_model_variant_org_id_code_fk" FOREIGN KEY ("org_id","variant") REFERENCES "public"."model_variant"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_movement" ADD CONSTRAINT "model_movement_org_id_origin_model_location_org_id_code_fk" FOREIGN KEY ("org_id","origin") REFERENCES "public"."model_location"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_movement" ADD CONSTRAINT "model_movement_org_id_destination_model_location_org_id_code_fk" FOREIGN KEY ("org_id","destination") REFERENCES "public"."model_location"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_recipe" ADD CONSTRAINT "model_recipe_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_recipe" ADD CONSTRAINT "model_recipe_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_recipe" ADD CONSTRAINT "model_recipe_org_id_input_model_item_org_id_code_fk" FOREIGN KEY ("org_id","input") REFERENCES "public"."model_item"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_recipe" ADD CONSTRAINT "model_recipe_org_id_output_model_item_org_id_code_fk" FOREIGN KEY ("org_id","output") REFERENCES "public"."model_item"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_reservation" ADD CONSTRAINT "model_reservation_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_reservation" ADD CONSTRAINT "model_reservation_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_reservation" ADD CONSTRAINT "model_reservation_org_id_line_ref_model_line_org_id_code_fk" FOREIGN KEY ("org_id","line_ref") REFERENCES "public"."model_line"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_reservation" ADD CONSTRAINT "model_reservation_org_id_location_model_location_org_id_code_fk" FOREIGN KEY ("org_id","location") REFERENCES "public"."model_location"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "model_contract_org_id_status_index" ON "model_contract" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_contract_org_id_party_index" ON "model_contract" USING btree ("org_id","party");--> statement-breakpoint
CREATE INDEX "model_project_org_id_status_index" ON "model_project" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_movement_org_id_status_index" ON "model_movement" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_movement_org_id_item_occurred_index" ON "model_movement" USING btree ("org_id","item","occurred");--> statement-breakpoint
CREATE INDEX "model_movement_org_id_variant_index" ON "model_movement" USING btree ("org_id","variant");--> statement-breakpoint
CREATE INDEX "model_movement_org_id_origin_index" ON "model_movement" USING btree ("org_id","origin");--> statement-breakpoint
CREATE INDEX "model_movement_org_id_destination_index" ON "model_movement" USING btree ("org_id","destination");--> statement-breakpoint
CREATE INDEX "model_recipe_org_id_status_index" ON "model_recipe" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_recipe_org_id_input_index" ON "model_recipe" USING btree ("org_id","input");--> statement-breakpoint
CREATE INDEX "model_recipe_org_id_output_index" ON "model_recipe" USING btree ("org_id","output");--> statement-breakpoint
CREATE INDEX "model_reservation_org_id_status_index" ON "model_reservation" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_reservation_org_id_line_ref_index" ON "model_reservation" USING btree ("org_id","line_ref");--> statement-breakpoint
CREATE INDEX "model_reservation_org_id_location_index" ON "model_reservation" USING btree ("org_id","location");--> statement-breakpoint
ALTER TABLE "model_entry" ADD CONSTRAINT "model_entry_org_id_reverses_model_entry_org_id_code_fk" FOREIGN KEY ("org_id","reverses") REFERENCES "public"."model_entry"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_order" ADD CONSTRAINT "model_order_org_id_project_ref_model_project_org_id_code_fk" FOREIGN KEY ("org_id","project_ref") REFERENCES "public"."model_project"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_order" ADD CONSTRAINT "model_order_org_id_contract_ref_model_contract_org_id_code_fk" FOREIGN KEY ("org_id","contract_ref") REFERENCES "public"."model_contract"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "model_order_org_id_project_ref_index" ON "model_order" USING btree ("org_id","project_ref");--> statement-breakpoint
CREATE INDEX "model_order_org_id_contract_ref_index" ON "model_order" USING btree ("org_id","contract_ref");--> statement-breakpoint
ALTER TABLE "model_entry" ADD CONSTRAINT "model_entry_org_id_reverses_unique" UNIQUE("org_id","reverses");--> statement-breakpoint
ALTER TABLE "model_line" ADD CONSTRAINT "model_line_org_id_order_ref_line_number_unique" UNIQUE("org_id","order_ref","line_number");--> statement-breakpoint
ALTER TABLE "model_party" ADD CONSTRAINT "model_party_source_identity" UNIQUE("org_id","source_connection","external_id");--> statement-breakpoint
ALTER TABLE "model_line" ADD CONSTRAINT "line_number_valid" CHECK ("model_line"."line_number" > 0);--> statement-breakpoint
ALTER TABLE "model_party" ADD CONSTRAINT "source_pair" CHECK (("model_party"."external_id" IS NULL) = ("model_party"."source_connection" IS NULL));
--> statement-breakpoint
DO $policies$
DECLARE
  target text;
  readable text := $expr$org_id::text=current_setting('app.org',true) AND EXISTS (
    SELECT 1 FROM membership m JOIN role_permission p ON p.role_id=m.role_id
    WHERE m.org_id::text=current_setting('app.org',true) AND m.user_id=current_setting('app.actor',true)
    AND m.revoked_at IS NULL AND p.permission_id='workspace.read')$expr$;
  writable text := replace(readable,'workspace.read','model.write') || ' AND current_setting(''app.simulation_only'',true) IS DISTINCT FROM ''yes''';
BEGIN
  FOREACH target IN ARRAY ARRAY['model_project','model_contract','model_movement','model_recipe','model_reservation'] LOOP
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',target);
    EXECUTE format('CREATE POLICY read_model ON %I FOR SELECT USING (%s)',target,readable);
    EXECUTE format('CREATE POLICY insert_model ON %I FOR INSERT WITH CHECK (%s)',target,writable);
    EXECUTE format('CREATE POLICY update_model ON %I FOR UPDATE USING (%s) WITH CHECK (%s)',target,writable,writable);
  END LOOP;
END $policies$;
--> statement-breakpoint
CREATE FUNCTION model_guard_posted_entry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Posted entries are immutable' USING ERRCODE='23514'; END IF;
  IF NEW.reverses IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM model_entry e WHERE e.org_id=NEW.org_id AND e.code=NEW.reverses AND e.status='active'
      AND e.reverses IS NULL AND e.debit=NEW.credit AND e.credit=NEW.debit AND e.amount=NEW.amount
      AND e.currency=NEW.currency AND e.basis=NEW.basis AND e.posted<=NEW.posted
  ) THEN RAISE EXCEPTION 'Invalid compensating entry' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER guard_posted_entry BEFORE INSERT OR UPDATE OR DELETE ON model_entry FOR EACH ROW EXECUTE FUNCTION model_guard_posted_entry();