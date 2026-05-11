// Idempotently provisions the "TAV-AIP Project Tracker" Notion database from
// the version-controlled schema in ./schema.ts.
//
//   npm run notion:bootstrap
//
// Behaviour:
//   1. If NOTION_DATABASE_ID is set, use that database.
//   2. Otherwise search for a database titled "TAV-AIP Project Tracker".
//   3. Otherwise create it under a parent page (NOTION_PARENT_PAGE_ID, or an
//      existing "TAV Enterprise (TAV-AIP)" / "TAV-AIP" page the integration can
//      see). If no parent can be resolved, it errors with instructions.
//   4. Reconcile: add any properties from schema.ts that are missing. Existing
//      properties (including a manually-created native "Status") are left alone.
//   5. Write { databaseId, parentPageId } to .notion-state.json (gitignored).
//
// The public Notion API cannot create views — recreate the views listed by
// schema.ts INTENDED_VIEWS in the Notion UI on a fresh database.

import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client, isFullDatabase, isFullPage } from "@notionhq/client";
import { getNotionClient, withRetry } from "./notion-client";
import {
  DATABASE_DESCRIPTION,
  DATABASE_PROPERTIES,
  DATABASE_TITLE,
  INTENDED_VIEWS,
} from "./schema";

const STATE_FILE = resolve(process.cwd(), ".notion-state.json");
const PARENT_PAGE_CANDIDATES = ["TAV Enterprise (TAV-AIP)", "TAV-AIP"] as const;

type RichTextLike = ReadonlyArray<{ plain_text: string }>;

function plainText(richText: RichTextLike): string {
  return richText
    .map((t) => t.plain_text)
    .join("")
    .trim();
}

function envId(name: string): string | null {
  const raw = process.env[name]?.trim();
  if (!raw || raw === "replace_me") return null;
  return raw;
}

async function findDatabaseByTitle(
  client: Client,
  title: string,
): Promise<string | null> {
  const response = await withRetry("search databases", () =>
    client.search({
      query: title,
      filter: { value: "database", property: "object" },
    }),
  );
  for (const result of response.results) {
    if (isFullDatabase(result) && plainText(result.title) === title) {
      return result.id;
    }
  }
  return null;
}

async function findPageByTitle(
  client: Client,
  title: string,
): Promise<string | null> {
  const response = await withRetry("search pages", () =>
    client.search({
      query: title,
      filter: { value: "page", property: "object" },
    }),
  );
  for (const result of response.results) {
    if (!isFullPage(result)) continue;
    for (const property of Object.values(result.properties)) {
      if (property.type === "title" && plainText(property.title) === title) {
        return result.id;
      }
    }
  }
  return null;
}

async function resolveParentPageId(client: Client): Promise<string> {
  const explicit = envId("NOTION_PARENT_PAGE_ID");
  if (explicit) return explicit;

  for (const candidate of PARENT_PAGE_CANDIDATES) {
    const found = await findPageByTitle(client, candidate);
    if (found) return found;
  }

  throw new Error(
    `No "${DATABASE_TITLE}" database found, and no parent page is available to ` +
      `create one under. Set NOTION_PARENT_PAGE_ID to the id of the Notion page ` +
      `the tracker should live under (and share that page with the integration), ` +
      `then re-run "npm run notion:bootstrap".`,
  );
}

async function createDatabase(
  client: Client,
  parentPageId: string,
): Promise<string> {
  const database = await withRetry("create database", () =>
    client.databases.create({
      parent: { type: "page_id", page_id: parentPageId },
      title: [{ type: "text", text: { content: DATABASE_TITLE } }],
      description: [{ type: "text", text: { content: DATABASE_DESCRIPTION } }],
      properties: DATABASE_PROPERTIES,
      is_inline: false,
    }),
  );
  return database.id;
}

async function reconcileProperties(
  client: Client,
  databaseId: string,
): Promise<string[]> {
  const database = await withRetry("fetch database", () =>
    client.databases.retrieve({ database_id: databaseId }),
  );
  const existing = isFullDatabase(database)
    ? new Set(Object.keys(database.properties))
    : new Set<string>();

  const added: string[] = [];
  for (const [name, definition] of Object.entries(DATABASE_PROPERTIES)) {
    if (existing.has(name)) continue;
    await withRetry(`add property "${name}"`, () =>
      client.databases.update({
        database_id: databaseId,
        properties: { [name]: definition },
      }),
    );
    added.push(name);
  }
  return added;
}

function persistState(databaseId: string, parentPageId: string | null): void {
  const state = {
    title: DATABASE_TITLE,
    databaseId,
    parentPageId,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

async function main(): Promise<void> {
  const client = getNotionClient();

  let parentPageId = envId("NOTION_PARENT_PAGE_ID");
  let databaseId =
    envId("NOTION_DATABASE_ID") ??
    (await findDatabaseByTitle(client, DATABASE_TITLE));
  let created = false;

  if (!databaseId) {
    parentPageId = await resolveParentPageId(client);
    databaseId = await createDatabase(client, parentPageId);
    created = true;
  }

  const addedProperties = await reconcileProperties(client, databaseId);
  persistState(databaseId, parentPageId);

  const url = `https://www.notion.so/${databaseId.replace(/-/g, "")}`;
  console.log(
    `${created ? "Created" : "Found existing"} database "${DATABASE_TITLE}".`,
  );
  console.log(`  id:   ${databaseId}`);
  console.log(`  url:  ${url}`);
  if (parentPageId) console.log(`  parent page: ${parentPageId}`);
  console.log(
    addedProperties.length > 0
      ? `  added properties: ${addedProperties.join(", ")}`
      : "  properties already in sync",
  );
  console.log(`  state written to ${STATE_FILE}`);

  if (created) {
    console.log("");
    console.log("Finish in the Notion UI (the public API cannot do these):");
    console.log(
      '  - convert the "Status" property to a native status property',
    );
    console.log(
      '  - add an "ID" auto-number property if you want stable item ids',
    );
    console.log("  - recreate these views:");
    for (const view of INTENDED_VIEWS) console.log(`      ${view}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
