// Version-controlled schema for the "TAV-AIP Project Tracker" Notion database.
// This is the single source of truth used by bootstrap.ts to create or
// reconcile the database. Edit here, then re-run `npm run notion:bootstrap`.

import type { Client } from "@notionhq/client";

export const DATABASE_TITLE = "TAV-AIP Project Tracker";

export const DATABASE_DESCRIPTION =
  "Work-item tracker for the TAV-AIP build (features, bugs, tech debt, follow-ups). " +
  "The repo is the source of truth for code; this database tracks the work. " +
  "Schema is version-controlled in scripts/notion-sync/schema.ts.";

type SelectColor =
  | "default"
  | "gray"
  | "brown"
  | "orange"
  | "yellow"
  | "green"
  | "blue"
  | "purple"
  | "pink"
  | "red";

type Opt = { name: string; color: SelectColor };
const o = (name: string, color: SelectColor): Opt => ({ name, color });

export type CreateDatabaseProperties = NonNullable<
  Parameters<Client["databases"]["create"]>[0]
>["properties"];

// Module / layer, mirroring docs/architecture.md §2.
const AREA_OPTIONS: Opt[] = [
  o("Worker/Ingestion", "blue"),
  o("Sources", "blue"),
  o("Normalize", "purple"),
  o("Dedupe", "purple"),
  o("Stale", "orange"),
  o("Valuation", "green"),
  o("Scoring", "green"),
  o("Assignment", "yellow"),
  o("Persistence", "brown"),
  o("Alerts", "red"),
  o("Auth/HMAC", "red"),
  o("Supabase/Schema", "brown"),
  o("Tests", "gray"),
  o("CI/CD", "gray"),
  o("Docs", "default"),
  o("Infra", "default"),
];

// The four-concept rule (CLAUDE.md §2).
const CONCEPT_OPTIONS: Opt[] = [
  o("Raw Listing", "gray"),
  o("Normalized Listing", "blue"),
  o("Vehicle Candidate", "purple"),
  o("Lead", "green"),
];

const TYPE_OPTIONS: Opt[] = [
  o("Feature", "green"),
  o("Bug", "red"),
  o("Tech debt", "orange"),
  o("Follow-up", "yellow"),
  o("Spike", "purple"),
  o("Docs", "blue"),
  o("Infra", "gray"),
  o("Test", "default"),
];

const PRIORITY_OPTIONS: Opt[] = [
  o("P0", "red"),
  o("P1", "orange"),
  o("P2", "yellow"),
  o("P3", "gray"),
];

const SOURCE_OPTIONS: Opt[] = [
  o("followups.md", "gray"),
  o("reviewer", "blue"),
  o("ADR", "purple"),
  o("user", "green"),
  o("CI", "orange"),
  o("planning", "yellow"),
];

// NOTE: "Status" is a `select` here on purpose — the public Notion API cannot
// create a native `status` property (it can only update existing ones). The
// canonical instance (created via the Notion app) uses a real `status`
// property; if you bootstrap a fresh database with this script, convert
// "Status" to a status property in the Notion UI afterwards.
const STATUS_OPTIONS: Opt[] = [
  o("Backlog", "gray"),
  o("In progress", "blue"),
  o("In review", "purple"),
  o("Blocked", "red"),
  o("Done", "green"),
  o("Won't do", "default"),
];

export const DATABASE_PROPERTIES = {
  Name: { title: {} },
  Status: { select: { options: STATUS_OPTIONS } },
  Area: { select: { options: AREA_OPTIONS } },
  Concepts: { multi_select: { options: CONCEPT_OPTIONS } },
  Type: { select: { options: TYPE_OPTIONS } },
  Priority: { select: { options: PRIORITY_OPTIONS } },
  Assignee: { people: {} },
  "Repo path": { rich_text: {} },
  "Link / PR": { url: {} },
  Source: { select: { options: SOURCE_OPTIONS } },
  Notes: { rich_text: {} },
  "Done date": { date: {} },
  Created: { created_time: {} },
  Updated: { last_edited_time: {} },
} satisfies CreateDatabaseProperties;

// Views the canonical instance carries. The public API cannot create or
// configure views, so a freshly bootstrapped database starts with only the
// default table view — recreate these in the Notion UI:
export const INTENDED_VIEWS = [
  'Board — by Status   (board; group by "Status"; sort "Priority" ascending)',
  'Board — by Area     (board; group by "Area"; sort "Priority" ascending)',
  'Open work           (table; filter "Done date" is empty; sort "Priority" ascending)',
  'Follow-ups          (table; filter "Type" is "Follow-up"; sort "Priority" ascending)',
] as const;
