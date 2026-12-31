import { sql } from "drizzle-orm";
import {
  boolean, check, foreignKey, index, pgTable, primaryKey, text, timestamp,
  unique, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true });
const stamps = () => ({
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});

export const user = pgTable("app_user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  locale: text("locale", {enum:["en","fa"]}),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text(),
  ...stamps(),
}, t => [uniqueIndex("user_email_folded").on(sql`lower(${t.email})`),
  check("user_locale",sql`${t.locale} in ('en','fa')`)]);

const userRef = () => text("user_id").notNull().references(() => user.id, { onDelete: "cascade" });

export const session = pgTable("auth_session", {
  id: text().primaryKey(), userId: userRef(),
  token: text().notNull().unique(), expiresAt: time("expires_at").notNull(),
  ipAddress: text("ip_address"), userAgent: text("user_agent"), ...stamps(),
}, t => [index("session_user").on(t.userId), index("session_expiration").on(t.expiresAt)]);

export const account = pgTable("identity_account", {
  id: text().primaryKey(), userId: userRef(),
  accountId: text("account_id").notNull(), providerId: text("provider_id").notNull(),
  password: text(), accessToken: text("access_token"), refreshToken: text("refresh_token"),
  idToken: text("id_token"), scope: text(),
  accessTokenExpiresAt: time("access_token_expires_at"),
  refreshTokenExpiresAt: time("refresh_token_expires_at"), ...stamps(),
}, t => [unique().on(t.providerId, t.accountId), index("account_user").on(t.userId)]);

export const verification = pgTable("verification", {
  id: text().primaryKey(), identifier: text().notNull(),
  value: text().notNull(), expiresAt: time("expires_at").notNull(), ...stamps(),
}, t => [index("verification_identifier").on(t.identifier)]);

export const organization = pgTable("organization", {
  id: uuid().primaryKey().defaultRandom(), name: text().notNull(), ...stamps(),
  demoOwner:text("demo_owner").references(()=>user.id),
  demoSeed:text("demo_seed"), retiredAt:time("demo_retired_at"), replaces:uuid("demo_replaces"),
}, t => [
  check("organization_name", sql`length(trim(${t.name})) between 1 and 120`),
  check("demo_provenance",sql`(${t.demoOwner} is not null and ${t.demoSeed} is not null)
    or (${t.demoOwner} is null and ${t.demoSeed} is null and ${t.retiredAt} is null and ${t.replaces} is null)`),
  uniqueIndex("active_demo_owner").on(t.demoOwner).where(sql`${t.retiredAt} is null and ${t.demoOwner} is not null`),
]).enableRLS();

export const role = pgTable("role", { id: text().primaryKey(), ...stamps() });
export const permission = pgTable("permission", { id: text().primaryKey(), ...stamps() });
export const rolePermission = pgTable("role_permission", {
  roleId: text("role_id").notNull().references(() => role.id),
  permissionId: text("permission_id").notNull().references(() => permission.id),
}, t => [primaryKey({ columns: [t.roleId, t.permissionId] })]);

export const membership = pgTable("membership", {
  orgId: uuid("org_id").notNull().references(() => organization.id),
  userId: userRef(), roleId: text("role_id").notNull().references(() => role.id),
  revokedAt: time("revoked_at"), ...stamps(),
}, t => [
  primaryKey({ columns: [t.orgId, t.userId] }),
  index("membership_user").on(t.userId, t.orgId),
]).enableRLS();

export const invitation = pgTable("invitation", {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull(), invitedBy: text("invited_by").notNull(),
  email: text().notNull(), roleId: text("role_id").notNull().references(() => role.id),
  tokenDigest: text("token_digest").notNull().unique(), expiresAt: time("expires_at").notNull(),
  acceptedAt: time("accepted_at"), revokedAt: time("revoked_at"), ...stamps(),
}, t => [
  foreignKey({ columns: [t.orgId, t.invitedBy], foreignColumns: [membership.orgId, membership.userId] }),
  index("invitation_lookup").on(t.orgId, t.email),
  check("invite_expiration", sql`${t.expiresAt} > ${t.createdAt}`),
  check("invite_state", sql`${t.acceptedAt} is null or ${t.revokedAt} is null`),
]).enableRLS();
