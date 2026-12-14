/**
 * Writes `corpus/floor-commands.sqlite` from the labeled sentences.
 *
 * Run with `npm run corpus:build`. The phrase modules are the source of truth.
 */

import { DatabaseSync } from "node:sqlite";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CORPUS_ACTIONS } from "./actions";
import type { CorpusUtterance, EditorCommand } from "./types";
import { collectUtterances } from "./utterances";

const corpusDir = path.dirname(fileURLToPath(import.meta.url));

/**
 * @param command - Editor command stored beside the full response
 * @returns Stable JSON for the command column
 */
export function commandJson(command: EditorCommand): string {
  switch (command.action) {
    case "addObject":
      return JSON.stringify({
        action: command.action,
        type: command.type,
        name: command.name,
        widthCm: command.widthCm,
        heightCm: command.heightCm,
        ...(typeof command.riseCm === "number" ? { riseCm: command.riseCm } : {}),
      });
    case "addFloor":
    case "deleteFloor":
    case "delete":
    case "duplicate":
      return JSON.stringify({ action: command.action });
    case "renameFloor":
    case "rename":
      return JSON.stringify({ action: command.action, name: command.name });
    case "resize":
      return JSON.stringify({
        action: command.action,
        widthCm: command.widthCm,
        heightCm: command.heightCm,
        ...(typeof command.riseCm === "number" ? { riseCm: command.riseCm } : {}),
      });
    case "rotate":
      return JSON.stringify({ action: command.action, degrees: command.degrees });
    default: {
      const unreachable: never = command;
      return unreachable;
    }
  }
}

/**
 * @param row - Labeled utterance
 * @returns JSON stored in `response_json`
 */
export function responseJson(row: CorpusUtterance): string {
  const response = row.response;
  switch (response.outcome) {
    case "execute":
      return JSON.stringify({
        outcome: response.outcome,
        command: JSON.parse(commandJson(response.command)) as EditorCommand,
      });
    case "suggest":
      return JSON.stringify({
        outcome: response.outcome,
        reason: response.reason,
        command: JSON.parse(commandJson(response.command)) as EditorCommand,
      });
    case "clarify":
    case "refuse":
      return JSON.stringify({ outcome: response.outcome, reason: response.reason });
    default: {
      const unreachable: never = response;
      return unreachable;
    }
  }
}

/**
 * Creates the corpus database, replacing any file already at `filename`.
 *
 * @param filename - Destination SQLite path, or `:memory:`
 * @returns Open database positioned at the start of the file
 */
export function createCorpus(filename: string): DatabaseSync {
  if (filename !== ":memory:") rmSync(filename, { force: true });
  const db = new DatabaseSync(filename);
  db.exec("PRAGMA foreign_keys = ON");
  rebuild(db);
  return db;
}

/**
 * @param db - Empty or existing database. Existing user tables are dropped.
 */
function rebuild(db: DatabaseSync): void {
  db.exec(`
    DROP VIEW IF EXISTS utterance_counts;
    DROP TABLE IF EXISTS utterances;
    DROP TABLE IF EXISTS actions;
  `);
  db.exec(readFileSync(path.join(corpusDir, "schema.sql"), "utf8"));
  const insertAction = db.prepare(`
    INSERT INTO actions (
      id, requires_selection, summary_en, summary_pt, summary_es, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertUtterance = db.prepare(`
    INSERT INTO utterances (
      template, lang, text, selection, pattern, outcome, reason,
      command_json, response_json, note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const rows = collectUtterances();
  db.exec("BEGIN");
  try {
    CORPUS_ACTIONS.forEach((action, index) => {
      insertAction.run(
        action.id,
        action.requiresSelection ? 1 : 0,
        action.summaryEn,
        action.summaryPt,
        action.summaryEs,
        index + 1,
      );
    });
    for (const row of rows) {
      const response = row.response;
      const reason = response.outcome === "execute" ? null : response.reason;
      const command =
        response.outcome === "execute" || response.outcome === "suggest"
          ? commandJson(response.command)
          : null;
      insertUtterance.run(
        row.template,
        row.lang,
        row.text,
        row.selection,
        row.pattern,
        response.outcome,
        reason,
        command,
        responseJson(row),
        row.note ?? null,
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/**
 * @param entry - argv path of the node process
 * @returns Whether this module was started as a script
 */
function invokedDirectly(entry: string | undefined): boolean {
  if (!entry) return false;
  return path.resolve(entry) === fileURLToPath(import.meta.url);
}

if (invokedDirectly(process.argv[1])) {
  const destination = path.join(corpusDir, "floor-commands.sqlite");
  const db = createCorpus(destination);
  const counts = db
    .prepare(
      `SELECT lang, outcome, count(*) AS n
       FROM utterances
       GROUP BY lang, outcome
       ORDER BY lang, outcome`,
    )
    .all() as Array<{ lang: string; outcome: string; n: number }>;
  const total = db.prepare(`SELECT count(*) AS n FROM utterances`).get() as { n: number };
  db.close();
  console.log(`Wrote ${total.n} utterances to ${destination}`);
  for (const row of counts) {
    console.log(`${row.lang} ${row.outcome} ${row.n}`);
  }
}
