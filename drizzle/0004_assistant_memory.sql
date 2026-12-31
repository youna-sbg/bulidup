CREATE TABLE "assistant_event" (
	"org" uuid NOT NULL,
	"actor" text NOT NULL,
	"thread" uuid NOT NULL,
	"id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"data" jsonb,
	"next" text,
	"proposal" jsonb,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_event_org_actor_thread_id_pk" PRIMARY KEY("org","actor","thread","id")
);
--> statement-breakpoint
ALTER TABLE "assistant_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "assistant_thread" (
	"org" uuid NOT NULL,
	"actor" text NOT NULL,
	"id" uuid NOT NULL,
	"title" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_thread_org_actor_id_pk" PRIMARY KEY("org","actor","id")
);
--> statement-breakpoint
ALTER TABLE "assistant_thread" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_event" ADD CONSTRAINT "assistant_event_org_actor_thread_assistant_thread_org_actor_id_fk" FOREIGN KEY ("org","actor","thread") REFERENCES "public"."assistant_thread"("org","actor","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_thread" ADD CONSTRAINT "assistant_thread_org_actor_membership_org_id_user_id_fk" FOREIGN KEY ("org","actor") REFERENCES "public"."membership"("org_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assistant_event_org_actor_thread_created_index" ON "assistant_event" USING btree ("org","actor","thread","created");--> statement-breakpoint
CREATE INDEX "assistant_event_org_actor_kind_created_index" ON "assistant_event" USING btree ("org","actor","kind","created");--> statement-breakpoint
CREATE INDEX "assistant_thread_org_actor_created_index" ON "assistant_thread" USING btree ("org","actor","created");
--> statement-breakpoint
DO $policies$
DECLARE target text;
  visible text := $expr$org::text=current_setting('app.org',true) AND actor=current_setting('app.actor',true) AND EXISTS (
    SELECT 1 FROM membership m JOIN role_permission p ON p.role_id=m.role_id WHERE m.org_id::text=current_setting('app.org',true)
    AND m.user_id=current_setting('app.actor',true) AND m.revoked_at IS NULL AND p.permission_id='workspace.read')$expr$;
BEGIN
  FOREACH target IN ARRAY ARRAY['assistant_thread','assistant_event'] LOOP
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',target);
    EXECUTE format('CREATE POLICY assistant_read ON %I FOR SELECT USING (%s)',target,visible);
    EXECUTE format('CREATE POLICY assistant_append ON %I FOR INSERT WITH CHECK (%s)',target,visible);
  END LOOP;
END $policies$;