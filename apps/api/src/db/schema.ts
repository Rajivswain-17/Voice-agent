import {
  pgEnum,
  pgTable,
  text,
  boolean,
  timestamp,
  index,
  integer,
  uuid,
  vector,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import {
  createInsertSchema,
  createSelectSchema,
  createUpdateSchema,
} from "drizzle-zod";

export const roleEnum = pgEnum("role", ["user", "admin"]);

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  role: roleEnum("role").default("user").notNull(),
  activeDocumentId: uuid("active_document_id").references(
    (): AnyPgColumn => documents.id,
    { onDelete: "set null" },
  ),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const userSelectSchema = createSelectSchema(users);
export const userInsertSchema = createInsertSchema(users);
export const userUpdateSchema = createUpdateSchema(users);

export const sessions = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
);

export const sessionSelectSchema = createSelectSchema(sessions);
export const sessionInsertSchema = createInsertSchema(sessions);

export const accounts = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)],
);

export const accountSelectSchema = createSelectSchema(accounts);
export const accountInsertSchema = createInsertSchema(accounts);

export const verifications = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const verificationSelectSchema = createSelectSchema(verifications);
export const verificationInsertSchema = createInsertSchema(verifications);

export const analyticsEvents = pgTable(
  "analytics_event",
  {
    id: uuid("id").primaryKey(),
    installationHash: text("installation_hash").notNull(),
    visitId: uuid("visit_id").notNull(),
    eventType: text("event_type").notNull(),
    domain: text("domain").notNull(),
    category: text("category").notNull(),
    language: text("language").notNull(),
    browser: text("browser").notNull(),
    countryCode: text("country_code"),
    regionCode: text("region_code"),
    activeSeconds: integer("active_seconds").notNull().default(0),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("analytics_event_occurred_at_idx").on(table.occurredAt),
    index("analytics_event_installation_occurred_at_idx").on(
      table.installationHash,
      table.occurredAt,
    ),
    index("analytics_event_domain_occurred_at_idx").on(
      table.domain,
      table.occurredAt,
    ),
  ],
);

export const analyticsEventSelectSchema = createSelectSchema(analyticsEvents);
export const analyticsEventInsertSchema = createInsertSchema(analyticsEvents);

export const documentStatusEnum = pgEnum("document_status", [
  "ready",
  "failed",
]);

export const documents = pgTable(
  "document",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    sourceName: text("source_name"),
    status: documentStatusEnum("status").default("ready").notNull(),
    pageCount: integer("page_count").default(0).notNull(),
    chunkCount: integer("chunk_count").default(0).notNull(),
    charCount: integer("char_count").default(0).notNull(),
    fileSizeBytes: integer("file_size_bytes").default(0).notNull(),
    language: text("language").default("en-IN").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("document_user_id_idx").on(table.userId)],
);

export const documentSelectSchema = createSelectSchema(documents);
export const documentInsertSchema = createInsertSchema(documents);

export const documentChunks = pgTable(
  "document_chunk",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    page: integer("page").notNull(),
    chunkIndex: integer("chunk_index").notNull(),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: 1536 }).notNull(),
  },
  (table) => [
    index("document_chunk_document_idx").on(table.documentId),
    index("document_chunk_user_idx").on(table.userId),
  ],
);
