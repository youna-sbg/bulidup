CREATE TABLE "model_account" (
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
	"currency" text NOT NULL,
	CONSTRAINT "model_account_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_account"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_account"."name") <> '' AND "model_account"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_account"."status" in ('active','archived') AND "model_account"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "kind_valid" CHECK ("model_account"."kind" in ('asset','liability','equity','revenue','expense')),
	CONSTRAINT "currency_valid" CHECK ("model_account"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "model_account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_batch" (
	"org_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"kind" text NOT NULL,
	"file" text NOT NULL,
	"actor" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"digest" text NOT NULL,
	"mapping" jsonb NOT NULL,
	"imported" integer NOT NULL,
	"errors" jsonb NOT NULL,
	CONSTRAINT "model_batch_org_id_id_pk" PRIMARY KEY("org_id","id"),
	CONSTRAINT "model_batch_org_id_digest_unique" UNIQUE("org_id","digest")
);
--> statement-breakpoint
ALTER TABLE "model_batch" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_branch" (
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
	"address" text NOT NULL,
	"country" text NOT NULL,
	"timezone" text,
	CONSTRAINT "model_branch_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_branch"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_branch"."name") <> '' AND "model_branch"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_branch"."status" in ('active','archived') AND "model_branch"."basis" in ('fact','assumption','forecast','calculated'))
);
--> statement-breakpoint
ALTER TABLE "model_branch" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_capacity" (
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
	"resource" text NOT NULL,
	"starts" date NOT NULL,
	"ends" date NOT NULL,
	"available" numeric(24, 6) NOT NULL,
	"reserved" numeric(24, 6),
	CONSTRAINT "model_capacity_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_capacity"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_capacity"."name") <> '' AND "model_capacity"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_capacity"."status" in ('active','archived') AND "model_capacity"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "available_valid" CHECK ("model_capacity"."available" >= 0),
	CONSTRAINT "reserved_valid" CHECK ("model_capacity"."reserved" >= 0),
	CONSTRAINT "ends_range" CHECK ("model_capacity"."ends" >= "model_capacity"."starts"),
	CONSTRAINT "available_range" CHECK ("model_capacity"."available" >= "model_capacity"."reserved")
);
--> statement-breakpoint
ALTER TABLE "model_capacity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_category" (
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
	CONSTRAINT "model_category_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_category"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_category"."name") <> '' AND "model_category"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_category"."status" in ('active','archived') AND "model_category"."basis" in ('fact','assumption','forecast','calculated'))
);
--> statement-breakpoint
ALTER TABLE "model_category" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_commitment" (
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
	"direction" text NOT NULL,
	"party" text,
	"amount" numeric(24, 6) NOT NULL,
	"currency" text NOT NULL,
	"frequency" text NOT NULL,
	"starts" date NOT NULL,
	"ends" date,
	CONSTRAINT "model_commitment_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_commitment"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_commitment"."name") <> '' AND "model_commitment"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_commitment"."status" in ('active','archived') AND "model_commitment"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "direction_valid" CHECK ("model_commitment"."direction" in ('inflow','outflow')),
	CONSTRAINT "amount_valid" CHECK ("model_commitment"."amount" > 0),
	CONSTRAINT "currency_valid" CHECK ("model_commitment"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "frequency_valid" CHECK ("model_commitment"."frequency" in ('weekly','monthly','quarterly','yearly')),
	CONSTRAINT "ends_range" CHECK ("model_commitment"."ends" >= "model_commitment"."starts")
);
--> statement-breakpoint
ALTER TABLE "model_commitment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_employee" (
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
	"business_unit" text,
	"job_title" text NOT NULL,
	"hire_date" date NOT NULL,
	"end_date" date,
	"hourly_cost" numeric(24, 6),
	"currency" text,
	CONSTRAINT "model_employee_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_employee"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_employee"."name") <> '' AND "model_employee"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_employee"."status" in ('active','archived') AND "model_employee"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "hourly_cost_valid" CHECK ("model_employee"."hourly_cost" >= 0),
	CONSTRAINT "currency_valid" CHECK ("model_employee"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "end_date_range" CHECK ("model_employee"."end_date" >= "model_employee"."hire_date")
);
--> statement-breakpoint
ALTER TABLE "model_employee" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_entry" (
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
	"debit" text NOT NULL,
	"credit" text NOT NULL,
	"amount" numeric(24, 6) NOT NULL,
	"currency" text NOT NULL,
	"posted" date NOT NULL,
	"period" text NOT NULL,
	"payment" text,
	"expense" text,
	CONSTRAINT "model_entry_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_entry"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_entry"."name") <> '' AND "model_entry"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_entry"."status" in ('active','archived') AND "model_entry"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "amount_valid" CHECK ("model_entry"."amount" > 0),
	CONSTRAINT "currency_valid" CHECK ("model_entry"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "distinct_accounts" CHECK ("model_entry"."debit" <> "model_entry"."credit")
);
--> statement-breakpoint
ALTER TABLE "model_entry" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_expense" (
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
	"incurred" date NOT NULL,
	"amount" numeric(24, 6) NOT NULL,
	"currency" text NOT NULL,
	"invoice" text,
	"item" text,
	"business_unit" text,
	"period" text,
	CONSTRAINT "model_expense_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_expense"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_expense"."name") <> '' AND "model_expense"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_expense"."status" in ('active','archived') AND "model_expense"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "kind_valid" CHECK ("model_expense"."kind" in ('fixed','variable','direct','indirect')),
	CONSTRAINT "amount_valid" CHECK ("model_expense"."amount" >= 0),
	CONSTRAINT "currency_valid" CHECK ("model_expense"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "model_expense" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_invoice" (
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
	"direction" text NOT NULL,
	"party" text NOT NULL,
	"order_ref" text,
	"issued" date NOT NULL,
	"due" date NOT NULL,
	"amount" numeric(24, 6) NOT NULL,
	"currency" text NOT NULL,
	"period" text,
	"state" text NOT NULL,
	CONSTRAINT "model_invoice_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_invoice"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_invoice"."name") <> '' AND "model_invoice"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_invoice"."status" in ('active','archived') AND "model_invoice"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "direction_valid" CHECK ("model_invoice"."direction" in ('sale','purchase')),
	CONSTRAINT "amount_valid" CHECK ("model_invoice"."amount" > 0),
	CONSTRAINT "currency_valid" CHECK ("model_invoice"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "state_valid" CHECK ("model_invoice"."state" in ('draft','issued','void')),
	CONSTRAINT "due_range" CHECK ("model_invoice"."due" >= "model_invoice"."issued")
);
--> statement-breakpoint
ALTER TABLE "model_invoice" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_item" (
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
	"category" text,
	"unit_of_measure" text NOT NULL,
	"unit_cost" numeric(24, 6),
	"currency" text,
	CONSTRAINT "model_item_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_item"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_item"."name") <> '' AND "model_item"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_item"."status" in ('active','archived') AND "model_item"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "kind_valid" CHECK ("model_item"."kind" in ('product','service','material')),
	CONSTRAINT "unit_cost_valid" CHECK ("model_item"."unit_cost" >= 0),
	CONSTRAINT "currency_valid" CHECK ("model_item"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "model_item" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_line" (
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
	"order_ref" text NOT NULL,
	"item" text NOT NULL,
	"variant" text,
	"quantity" numeric(24, 6) NOT NULL,
	"unit_price" numeric(24, 6) NOT NULL,
	CONSTRAINT "model_line_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_line"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_line"."name") <> '' AND "model_line"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_line"."status" in ('active','archived') AND "model_line"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "quantity_valid" CHECK ("model_line"."quantity" > 0),
	CONSTRAINT "unit_price_valid" CHECK ("model_line"."unit_price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "model_line" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_location" (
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
	"branch" text,
	"address" text,
	CONSTRAINT "model_location_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_location"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_location"."name") <> '' AND "model_location"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_location"."status" in ('active','archived') AND "model_location"."basis" in ('fact','assumption','forecast','calculated'))
);
--> statement-breakpoint
ALTER TABLE "model_location" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_order" (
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
	"direction" text NOT NULL,
	"party" text NOT NULL,
	"ordered" date NOT NULL,
	"delivery" date,
	"currency" text NOT NULL,
	"state" text NOT NULL,
	"project" text,
	CONSTRAINT "model_order_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_order"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_order"."name") <> '' AND "model_order"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_order"."status" in ('active','archived') AND "model_order"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "direction_valid" CHECK ("model_order"."direction" in ('sale','purchase')),
	CONSTRAINT "currency_valid" CHECK ("model_order"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "state_valid" CHECK ("model_order"."state" in ('draft','confirmed','fulfilled','cancelled')),
	CONSTRAINT "delivery_range" CHECK ("model_order"."delivery" >= "model_order"."ordered")
);
--> statement-breakpoint
ALTER TABLE "model_order" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_party" (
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
	"email" text,
	"phone" text,
	"payment_days" integer,
	"address" text,
	CONSTRAINT "model_party_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_party"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_party"."name") <> '' AND "model_party"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_party"."status" in ('active','archived') AND "model_party"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "kind_valid" CHECK ("model_party"."kind" in ('customer','supplier','both')),
	CONSTRAINT "payment_days_valid" CHECK ("model_party"."payment_days" between 0 and 36500)
);
--> statement-breakpoint
ALTER TABLE "model_party" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_payment" (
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
	"invoice" text NOT NULL,
	"paid" date NOT NULL,
	"amount" numeric(24, 6) NOT NULL,
	"currency" text NOT NULL,
	"reference" text,
	CONSTRAINT "model_payment_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_payment"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_payment"."name") <> '' AND "model_payment"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_payment"."status" in ('active','archived') AND "model_payment"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "amount_valid" CHECK ("model_payment"."amount" > 0),
	CONSTRAINT "currency_valid" CHECK ("model_payment"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "model_payment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_period" (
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
	"starts" date NOT NULL,
	"ends" date NOT NULL,
	"state" text NOT NULL,
	CONSTRAINT "model_period_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_period"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_period"."name") <> '' AND "model_period"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_period"."status" in ('active','archived') AND "model_period"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "state_valid" CHECK ("model_period"."state" in ('open','closed')),
	CONSTRAINT "ends_range" CHECK ("model_period"."ends" >= "model_period"."starts")
);
--> statement-breakpoint
ALTER TABLE "model_period" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_price" (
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
	"item" text NOT NULL,
	"variant" text,
	"amount" numeric(24, 6) NOT NULL,
	"currency" text NOT NULL,
	"starts" date NOT NULL,
	"ends" date,
	CONSTRAINT "model_price_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_price"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_price"."name") <> '' AND "model_price"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_price"."status" in ('active','archived') AND "model_price"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "amount_valid" CHECK ("model_price"."amount" >= 0),
	CONSTRAINT "currency_valid" CHECK ("model_price"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "ends_range" CHECK ("model_price"."ends" >= "model_price"."starts")
);
--> statement-breakpoint
ALTER TABLE "model_price" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_profile" (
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
	"industry" text NOT NULL,
	"country" text NOT NULL,
	"currency" text NOT NULL,
	"timezone" text NOT NULL,
	"fiscal_month" integer NOT NULL,
	"operating_days" text,
	"website" text,
	CONSTRAINT "model_profile_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "model_profile_org_id_unique" UNIQUE("org_id"),
	CONSTRAINT "record_identity" CHECK ("model_profile"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_profile"."name") <> '' AND "model_profile"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_profile"."status" in ('active','archived') AND "model_profile"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "currency_valid" CHECK ("model_profile"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "fiscal_month_valid" CHECK ("model_profile"."fiscal_month" between 1 and 12)
);
--> statement-breakpoint
ALTER TABLE "model_profile" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_resource" (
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
	"business_unit" text,
	"employee" text,
	"capacity_unit" text NOT NULL,
	CONSTRAINT "model_resource_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_resource"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_resource"."name") <> '' AND "model_resource"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_resource"."status" in ('active','archived') AND "model_resource"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "kind_valid" CHECK ("model_resource"."kind" in ('labor','machine','facility'))
);
--> statement-breakpoint
ALTER TABLE "model_resource" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_revision" (
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"code" text NOT NULL,
	"version" integer NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"record" jsonb NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "model_revision_org_id_kind_code_version_pk" PRIMARY KEY("org_id","kind","code","version")
);
--> statement-breakpoint
ALTER TABLE "model_revision" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_stock" (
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
	"location" text NOT NULL,
	"item" text NOT NULL,
	"variant" text,
	"as_of" date NOT NULL,
	"quantity" numeric(24, 6) NOT NULL,
	"reorder_level" numeric(24, 6),
	CONSTRAINT "model_stock_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_stock"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_stock"."name") <> '' AND "model_stock"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_stock"."status" in ('active','archived') AND "model_stock"."basis" in ('fact','assumption','forecast','calculated')),
	CONSTRAINT "quantity_valid" CHECK ("model_stock"."quantity" >= 0),
	CONSTRAINT "reorder_level_valid" CHECK ("model_stock"."reorder_level" >= 0)
);
--> statement-breakpoint
ALTER TABLE "model_stock" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_unit" (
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
	"branch" text NOT NULL,
	"department" text,
	CONSTRAINT "model_unit_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_unit"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_unit"."name") <> '' AND "model_unit"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_unit"."status" in ('active','archived') AND "model_unit"."basis" in ('fact','assumption','forecast','calculated'))
);
--> statement-breakpoint
ALTER TABLE "model_unit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "model_variant" (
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
	"item" text NOT NULL,
	"attributes" text NOT NULL,
	CONSTRAINT "model_variant_org_id_code_pk" PRIMARY KEY("org_id","code"),
	CONSTRAINT "record_identity" CHECK ("model_variant"."code" ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim("model_variant"."name") <> '' AND "model_variant"."version" > 0),
	CONSTRAINT "record_state" CHECK ("model_variant"."status" in ('active','archived') AND "model_variant"."basis" in ('fact','assumption','forecast','calculated'))
);
--> statement-breakpoint
ALTER TABLE "model_variant" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "model_account" ADD CONSTRAINT "model_account_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_account" ADD CONSTRAINT "model_account_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_batch" ADD CONSTRAINT "model_batch_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_batch" ADD CONSTRAINT "model_batch_org_id_actor_membership_org_id_user_id_fk" FOREIGN KEY ("org_id","actor") REFERENCES "public"."membership"("org_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_branch" ADD CONSTRAINT "model_branch_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_branch" ADD CONSTRAINT "model_branch_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_capacity" ADD CONSTRAINT "model_capacity_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_capacity" ADD CONSTRAINT "model_capacity_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_capacity" ADD CONSTRAINT "model_capacity_org_id_resource_model_resource_org_id_code_fk" FOREIGN KEY ("org_id","resource") REFERENCES "public"."model_resource"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_category" ADD CONSTRAINT "model_category_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_category" ADD CONSTRAINT "model_category_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_commitment" ADD CONSTRAINT "model_commitment_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_commitment" ADD CONSTRAINT "model_commitment_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_commitment" ADD CONSTRAINT "model_commitment_org_id_party_model_party_org_id_code_fk" FOREIGN KEY ("org_id","party") REFERENCES "public"."model_party"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_employee" ADD CONSTRAINT "model_employee_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_employee" ADD CONSTRAINT "model_employee_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_employee" ADD CONSTRAINT "model_employee_org_id_business_unit_model_unit_org_id_code_fk" FOREIGN KEY ("org_id","business_unit") REFERENCES "public"."model_unit"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_entry" ADD CONSTRAINT "model_entry_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_entry" ADD CONSTRAINT "model_entry_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_entry" ADD CONSTRAINT "model_entry_org_id_debit_model_account_org_id_code_fk" FOREIGN KEY ("org_id","debit") REFERENCES "public"."model_account"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_entry" ADD CONSTRAINT "model_entry_org_id_credit_model_account_org_id_code_fk" FOREIGN KEY ("org_id","credit") REFERENCES "public"."model_account"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_entry" ADD CONSTRAINT "model_entry_org_id_period_model_period_org_id_code_fk" FOREIGN KEY ("org_id","period") REFERENCES "public"."model_period"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_entry" ADD CONSTRAINT "model_entry_org_id_payment_model_payment_org_id_code_fk" FOREIGN KEY ("org_id","payment") REFERENCES "public"."model_payment"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_entry" ADD CONSTRAINT "model_entry_org_id_expense_model_expense_org_id_code_fk" FOREIGN KEY ("org_id","expense") REFERENCES "public"."model_expense"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_expense" ADD CONSTRAINT "model_expense_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_expense" ADD CONSTRAINT "model_expense_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_expense" ADD CONSTRAINT "model_expense_org_id_invoice_model_invoice_org_id_code_fk" FOREIGN KEY ("org_id","invoice") REFERENCES "public"."model_invoice"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_expense" ADD CONSTRAINT "model_expense_org_id_item_model_item_org_id_code_fk" FOREIGN KEY ("org_id","item") REFERENCES "public"."model_item"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_expense" ADD CONSTRAINT "model_expense_org_id_business_unit_model_unit_org_id_code_fk" FOREIGN KEY ("org_id","business_unit") REFERENCES "public"."model_unit"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_expense" ADD CONSTRAINT "model_expense_org_id_period_model_period_org_id_code_fk" FOREIGN KEY ("org_id","period") REFERENCES "public"."model_period"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_invoice" ADD CONSTRAINT "model_invoice_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_invoice" ADD CONSTRAINT "model_invoice_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_invoice" ADD CONSTRAINT "model_invoice_org_id_party_model_party_org_id_code_fk" FOREIGN KEY ("org_id","party") REFERENCES "public"."model_party"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_invoice" ADD CONSTRAINT "model_invoice_org_id_order_ref_model_order_org_id_code_fk" FOREIGN KEY ("org_id","order_ref") REFERENCES "public"."model_order"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_invoice" ADD CONSTRAINT "model_invoice_org_id_period_model_period_org_id_code_fk" FOREIGN KEY ("org_id","period") REFERENCES "public"."model_period"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_item" ADD CONSTRAINT "model_item_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_item" ADD CONSTRAINT "model_item_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_item" ADD CONSTRAINT "model_item_org_id_category_model_category_org_id_code_fk" FOREIGN KEY ("org_id","category") REFERENCES "public"."model_category"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_line" ADD CONSTRAINT "model_line_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_line" ADD CONSTRAINT "model_line_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_line" ADD CONSTRAINT "model_line_org_id_order_ref_model_order_org_id_code_fk" FOREIGN KEY ("org_id","order_ref") REFERENCES "public"."model_order"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_line" ADD CONSTRAINT "model_line_org_id_item_model_item_org_id_code_fk" FOREIGN KEY ("org_id","item") REFERENCES "public"."model_item"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_line" ADD CONSTRAINT "model_line_org_id_variant_model_variant_org_id_code_fk" FOREIGN KEY ("org_id","variant") REFERENCES "public"."model_variant"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_location" ADD CONSTRAINT "model_location_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_location" ADD CONSTRAINT "model_location_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_location" ADD CONSTRAINT "model_location_org_id_branch_model_branch_org_id_code_fk" FOREIGN KEY ("org_id","branch") REFERENCES "public"."model_branch"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_order" ADD CONSTRAINT "model_order_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_order" ADD CONSTRAINT "model_order_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_order" ADD CONSTRAINT "model_order_org_id_party_model_party_org_id_code_fk" FOREIGN KEY ("org_id","party") REFERENCES "public"."model_party"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_party" ADD CONSTRAINT "model_party_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_party" ADD CONSTRAINT "model_party_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_payment" ADD CONSTRAINT "model_payment_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_payment" ADD CONSTRAINT "model_payment_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_payment" ADD CONSTRAINT "model_payment_org_id_invoice_model_invoice_org_id_code_fk" FOREIGN KEY ("org_id","invoice") REFERENCES "public"."model_invoice"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_period" ADD CONSTRAINT "model_period_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_period" ADD CONSTRAINT "model_period_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_price" ADD CONSTRAINT "model_price_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_price" ADD CONSTRAINT "model_price_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_price" ADD CONSTRAINT "model_price_org_id_item_model_item_org_id_code_fk" FOREIGN KEY ("org_id","item") REFERENCES "public"."model_item"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_price" ADD CONSTRAINT "model_price_org_id_variant_model_variant_org_id_code_fk" FOREIGN KEY ("org_id","variant") REFERENCES "public"."model_variant"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_profile" ADD CONSTRAINT "model_profile_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_profile" ADD CONSTRAINT "model_profile_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_resource" ADD CONSTRAINT "model_resource_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_resource" ADD CONSTRAINT "model_resource_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_resource" ADD CONSTRAINT "model_resource_org_id_business_unit_model_unit_org_id_code_fk" FOREIGN KEY ("org_id","business_unit") REFERENCES "public"."model_unit"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_resource" ADD CONSTRAINT "model_resource_org_id_employee_model_employee_org_id_code_fk" FOREIGN KEY ("org_id","employee") REFERENCES "public"."model_employee"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_revision" ADD CONSTRAINT "model_revision_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_revision" ADD CONSTRAINT "model_revision_org_id_actor_membership_org_id_user_id_fk" FOREIGN KEY ("org_id","actor") REFERENCES "public"."membership"("org_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_stock" ADD CONSTRAINT "model_stock_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_stock" ADD CONSTRAINT "model_stock_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_stock" ADD CONSTRAINT "model_stock_org_id_location_model_location_org_id_code_fk" FOREIGN KEY ("org_id","location") REFERENCES "public"."model_location"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_stock" ADD CONSTRAINT "model_stock_org_id_item_model_item_org_id_code_fk" FOREIGN KEY ("org_id","item") REFERENCES "public"."model_item"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_stock" ADD CONSTRAINT "model_stock_org_id_variant_model_variant_org_id_code_fk" FOREIGN KEY ("org_id","variant") REFERENCES "public"."model_variant"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_unit" ADD CONSTRAINT "model_unit_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_unit" ADD CONSTRAINT "model_unit_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_unit" ADD CONSTRAINT "model_unit_org_id_branch_model_branch_org_id_code_fk" FOREIGN KEY ("org_id","branch") REFERENCES "public"."model_branch"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_variant" ADD CONSTRAINT "model_variant_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_variant" ADD CONSTRAINT "model_variant_org_id_batch_model_batch_org_id_id_fk" FOREIGN KEY ("org_id","batch") REFERENCES "public"."model_batch"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_variant" ADD CONSTRAINT "model_variant_org_id_item_model_item_org_id_code_fk" FOREIGN KEY ("org_id","item") REFERENCES "public"."model_item"("org_id","code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "model_account_org_id_status_index" ON "model_account" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_branch_org_id_status_index" ON "model_branch" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_capacity_org_id_status_index" ON "model_capacity" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_capacity_org_id_resource_index" ON "model_capacity" USING btree ("org_id","resource");--> statement-breakpoint
CREATE INDEX "model_category_org_id_status_index" ON "model_category" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_commitment_org_id_status_index" ON "model_commitment" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_commitment_org_id_party_index" ON "model_commitment" USING btree ("org_id","party");--> statement-breakpoint
CREATE INDEX "model_employee_org_id_status_index" ON "model_employee" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_employee_org_id_business_unit_index" ON "model_employee" USING btree ("org_id","business_unit");--> statement-breakpoint
CREATE INDEX "model_entry_org_id_status_index" ON "model_entry" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_entry_org_id_debit_index" ON "model_entry" USING btree ("org_id","debit");--> statement-breakpoint
CREATE INDEX "model_entry_org_id_credit_index" ON "model_entry" USING btree ("org_id","credit");--> statement-breakpoint
CREATE INDEX "model_entry_org_id_period_index" ON "model_entry" USING btree ("org_id","period");--> statement-breakpoint
CREATE INDEX "model_entry_org_id_payment_index" ON "model_entry" USING btree ("org_id","payment");--> statement-breakpoint
CREATE INDEX "model_entry_org_id_expense_index" ON "model_entry" USING btree ("org_id","expense");--> statement-breakpoint
CREATE INDEX "model_expense_org_id_status_index" ON "model_expense" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_expense_org_id_invoice_index" ON "model_expense" USING btree ("org_id","invoice");--> statement-breakpoint
CREATE INDEX "model_expense_org_id_item_index" ON "model_expense" USING btree ("org_id","item");--> statement-breakpoint
CREATE INDEX "model_expense_org_id_business_unit_index" ON "model_expense" USING btree ("org_id","business_unit");--> statement-breakpoint
CREATE INDEX "model_expense_org_id_period_index" ON "model_expense" USING btree ("org_id","period");--> statement-breakpoint
CREATE INDEX "model_invoice_org_id_status_index" ON "model_invoice" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_invoice_org_id_party_index" ON "model_invoice" USING btree ("org_id","party");--> statement-breakpoint
CREATE INDEX "model_invoice_org_id_order_ref_index" ON "model_invoice" USING btree ("org_id","order_ref");--> statement-breakpoint
CREATE INDEX "model_invoice_org_id_period_index" ON "model_invoice" USING btree ("org_id","period");--> statement-breakpoint
CREATE INDEX "model_item_org_id_status_index" ON "model_item" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_item_org_id_category_index" ON "model_item" USING btree ("org_id","category");--> statement-breakpoint
CREATE INDEX "model_line_org_id_status_index" ON "model_line" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_line_org_id_order_ref_index" ON "model_line" USING btree ("org_id","order_ref");--> statement-breakpoint
CREATE INDEX "model_line_org_id_item_index" ON "model_line" USING btree ("org_id","item");--> statement-breakpoint
CREATE INDEX "model_line_org_id_variant_index" ON "model_line" USING btree ("org_id","variant");--> statement-breakpoint
CREATE INDEX "model_location_org_id_status_index" ON "model_location" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_location_org_id_branch_index" ON "model_location" USING btree ("org_id","branch");--> statement-breakpoint
CREATE INDEX "model_order_org_id_status_index" ON "model_order" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_order_org_id_party_index" ON "model_order" USING btree ("org_id","party");--> statement-breakpoint
CREATE INDEX "model_party_org_id_status_index" ON "model_party" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_payment_org_id_status_index" ON "model_payment" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_payment_org_id_invoice_index" ON "model_payment" USING btree ("org_id","invoice");--> statement-breakpoint
CREATE INDEX "model_period_org_id_status_index" ON "model_period" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_price_org_id_status_index" ON "model_price" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_price_org_id_item_index" ON "model_price" USING btree ("org_id","item");--> statement-breakpoint
CREATE INDEX "model_price_org_id_variant_index" ON "model_price" USING btree ("org_id","variant");--> statement-breakpoint
CREATE INDEX "model_profile_org_id_status_index" ON "model_profile" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_resource_org_id_status_index" ON "model_resource" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_resource_org_id_business_unit_index" ON "model_resource" USING btree ("org_id","business_unit");--> statement-breakpoint
CREATE INDEX "model_resource_org_id_employee_index" ON "model_resource" USING btree ("org_id","employee");--> statement-breakpoint
CREATE INDEX "model_history" ON "model_revision" USING btree ("org_id","created");--> statement-breakpoint
CREATE INDEX "model_stock_org_id_status_index" ON "model_stock" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_stock_org_id_location_index" ON "model_stock" USING btree ("org_id","location");--> statement-breakpoint
CREATE INDEX "model_stock_org_id_item_index" ON "model_stock" USING btree ("org_id","item");--> statement-breakpoint
CREATE INDEX "model_stock_org_id_variant_index" ON "model_stock" USING btree ("org_id","variant");--> statement-breakpoint
CREATE INDEX "model_unit_org_id_status_index" ON "model_unit" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_unit_org_id_branch_index" ON "model_unit" USING btree ("org_id","branch");--> statement-breakpoint
CREATE INDEX "model_variant_org_id_status_index" ON "model_variant" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "model_variant_org_id_item_index" ON "model_variant" USING btree ("org_id","item");
--> statement-breakpoint
INSERT INTO permission (id) VALUES ('model.write');
INSERT INTO role_permission (role_id,permission_id)
SELECT id, 'model.write' FROM role WHERE id IN ('owner','admin','manager');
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
  FOREACH target IN ARRAY ARRAY['model_revision','model_batch','model_profile','model_branch','model_unit','model_period','model_category','model_item','model_variant','model_price','model_party','model_employee','model_location','model_stock','model_resource','model_capacity','model_order','model_line','model_invoice','model_payment','model_expense','model_account','model_entry','model_commitment'] LOOP
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', target);
    EXECUTE format('CREATE POLICY read_model ON %I FOR SELECT USING (%s)', target, readable);
    IF target IN ('model_revision','model_batch') THEN
      EXECUTE format('CREATE POLICY append_model ON %I FOR INSERT WITH CHECK (%s AND actor=current_setting(''app.actor'',true))', target, writable);
    ELSE
      EXECUTE format('CREATE POLICY insert_model ON %I FOR INSERT WITH CHECK (%s)', target, writable);
      EXECUTE format('CREATE POLICY update_model ON %I FOR UPDATE USING (%s) WITH CHECK (%s)', target, writable, writable);
    END IF;
  END LOOP;
END $policies$;
