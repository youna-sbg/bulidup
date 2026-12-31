CREATE TABLE "identity_account" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"password" text,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"scope" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "identity_account_provider_id_account_id_unique" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "invitation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"invited_by" text NOT NULL,
	"email" text NOT NULL,
	"role_id" text NOT NULL,
	"token_digest" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitation_token_digest_unique" UNIQUE("token_digest"),
	CONSTRAINT "invite_expiration" CHECK ("invitation"."expires_at" > "invitation"."created_at"),
	CONSTRAINT "invite_state" CHECK ("invitation"."accepted_at" is null or "invitation"."revoked_at" is null)
);
--> statement-breakpoint
ALTER TABLE "invitation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "membership" (
	"org_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role_id" text NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_org_id_user_id_pk" PRIMARY KEY("org_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "membership" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "organization" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_name" CHECK (length(trim("organization"."name")) between 1 and 120)
);
--> statement-breakpoint
ALTER TABLE "organization" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "permission" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role_permission" (
	"role_id" text NOT NULL,
	"permission_id" text NOT NULL,
	CONSTRAINT "role_permission_role_id_permission_id_pk" PRIMARY KEY("role_id","permission_id")
);
--> statement-breakpoint
CREATE TABLE "auth_session" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "app_user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "identity_account" ADD CONSTRAINT "identity_account_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_org_id_invited_by_membership_org_id_user_id_fk" FOREIGN KEY ("org_id","invited_by") REFERENCES "public"."membership"("org_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_permission_id_permission_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permission"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user" ON "identity_account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "invitation_lookup" ON "invitation" USING btree ("org_id","email");--> statement-breakpoint
CREATE INDEX "membership_user" ON "membership" USING btree ("user_id","org_id");--> statement-breakpoint
CREATE INDEX "session_user" ON "auth_session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_expiration" ON "auth_session" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_email_folded" ON "app_user" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "verification_identifier" ON "verification" USING btree ("identifier");
--> statement-breakpoint
INSERT INTO role (id) VALUES ('owner'), ('admin'), ('manager'), ('member');
INSERT INTO permission (id) VALUES ('workspace.read'), ('organization.rename'),
  ('invitations.read'), ('ownership.transfer');
INSERT INTO role_permission (role_id, permission_id)
SELECT id, 'workspace.read' FROM role;
INSERT INTO role_permission (role_id, permission_id) VALUES
  ('manager','organization.rename'), ('admin','organization.rename'),
  ('owner','organization.rename'), ('admin','invitations.read'),
  ('owner','invitations.read'), ('owner','ownership.transfer');
--> statement-breakpoint
ALTER TABLE membership FORCE ROW LEVEL SECURITY;
ALTER TABLE organization FORCE ROW LEVEL SECURITY;
ALTER TABLE invitation FORCE ROW LEVEL SECURITY;

-- A blank transaction-local organization allows only the actor's selection list.
CREATE POLICY own_memberships ON membership FOR SELECT USING (
  user_id = nullif(current_setting('app.actor', true), '') AND revoked_at IS NULL
  AND (current_setting('app.org', true) = '' OR org_id::text = current_setting('app.org', true))
);
CREATE POLICY visible_organizations ON organization FOR SELECT USING (
  EXISTS (SELECT 1 FROM membership m WHERE m.org_id = organization.id)
);
CREATE POLICY rename_organization ON organization FOR UPDATE USING (
  id::text = current_setting('app.org', true) AND EXISTS (
    SELECT 1 FROM membership m JOIN role_permission rp ON m.role_id = rp.role_id
    WHERE m.org_id = organization.id AND rp.permission_id = 'organization.rename'
  )
) WITH CHECK (id::text = current_setting('app.org', true));
CREATE POLICY read_invites ON invitation FOR SELECT USING (
  org_id::text = current_setting('app.org', true) AND EXISTS (
    SELECT 1 FROM membership m JOIN role_permission rp ON rp.role_id = m.role_id
    WHERE m.org_id = invitation.org_id AND rp.permission_id = 'invitations.read'
  )
);
--> statement-breakpoint
-- Only the definer can provision a new tenant, including under FORCE RLS.
CREATE POLICY provision_org ON organization FOR INSERT WITH CHECK (
  current_user = pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid = 'public.organization'::regclass))
);
CREATE POLICY provision_member ON membership FOR INSERT WITH CHECK (
  current_user = pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid = 'public.membership'::regclass))
);
CREATE FUNCTION public.provision_workspace() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE workspace uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.organization (id, name)
  VALUES (workspace, left(coalesce(nullif(trim(NEW.name), ''), 'Personal'), 100) || ' workspace');
  INSERT INTO public.membership (org_id, user_id, role_id) VALUES (workspace, NEW.id, 'owner');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.provision_workspace() FROM PUBLIC;
CREATE TRIGGER provision_workspace AFTER INSERT ON public.app_user
FOR EACH ROW EXECUTE FUNCTION public.provision_workspace();
