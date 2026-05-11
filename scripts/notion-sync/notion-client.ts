// Minimal Notion API client wrapper for the bootstrap script.
// - Reads NOTION_TOKEN from the environment (never logs it).
// - Provides a small retry helper using the project's 250/1000/4000 ms backoff
//   (see CLAUDE.md §2 reliability rule).

import { Client } from "@notionhq/client";

const RETRY_DELAYS_MS = [250, 1000, 4000] as const;

export function getNotionClient(): Client {
  const auth = process.env.NOTION_TOKEN?.trim();
  if (!auth || auth === "replace_me") {
    throw new Error(
      [
        "NOTION_TOKEN is not set.",
        "  1. Create an internal integration at https://www.notion.so/my-integrations",
        "  2. Share the destination Notion page with that integration",
        "  3. Put the token in .dev.vars (see docs/.dev.vars.example) or export NOTION_TOKEN",
      ].join("\n"),
    );
  }
  return new Client({ auth });
}

export async function withRetry<T>(
  label: string,
  fn: () => Promise<T>,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === RETRY_DELAYS_MS.length) break;
      const delayMs = RETRY_DELAYS_MS[attempt] ?? 4000;
      console.warn(
        `[notion] "${label}" failed (attempt ${attempt + 1}/${RETRY_DELAYS_MS.length + 1}); ` +
          `retrying in ${delayMs}ms`,
      );
      await new Promise<void>((res) => setTimeout(res, delayMs));
    }
  }
  throw lastError;
}
