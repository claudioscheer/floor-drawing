/**
 * Checks the corpus before it is written.
 * The SQLite checks repeat these rules so a hand-edited file cannot drift.
 */

import { CORPUS_ACTIONS } from "./actions";
import { floorDecision, mayAddObject } from "./selection-rules";
import type { CorpusUtterance, EditorCommand } from "./types";

const SELECTION_ACTIONS = new Set<EditorCommand["action"]>(
  CORPUS_ACTIONS.filter((action) => action.requiresSelection).map((action) => action.id),
);

const EXECUTE_PATTERNS = new Set([
  "exact",
  "typo",
  "missing_word",
  "size_variant",
  "synonym",
]);

/**
 * @param rows - Utterances about to be inserted
 * @returns The same rows when every label is internally consistent
 */
export function assertCorpus(rows: readonly CorpusUtterance[]): readonly CorpusUtterance[] {
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.lang}\u0000${row.text}\u0000${row.selection}`;
    if (seen.has(key)) {
      throw new Error(`Duplicate utterance: [${row.lang}] ${row.text} (${row.selection})`);
    }
    seen.add(key);
    if (row.text.trim() !== row.text || row.text.length === 0) {
      throw new Error(`Utterance text must be trimmed: ${row.template}`);
    }
    assertResponse(row);
  }
  const langs = new Set(rows.map((row) => row.lang));
  for (const lang of ["en", "pt", "es"] as const) {
    if (!langs.has(lang)) throw new Error(`Corpus has no ${lang} rows`);
  }
  for (const outcome of ["execute", "suggest", "clarify", "refuse"] as const) {
    for (const lang of ["en", "pt", "es"] as const) {
      const found = rows.some((row) => row.response.outcome === outcome && row.lang === lang);
      if (!found) throw new Error(`Corpus has no ${lang} ${outcome} rows`);
    }
  }
  return rows;
}

/**
 * @param row - One utterance
 */
function assertResponse(row: CorpusUtterance): void {
  const response = row.response;
  if (response.outcome === "execute") {
    if (!EXECUTE_PATTERNS.has(row.pattern)) {
      throw new Error(`${row.template} executes with pattern ${row.pattern}`);
    }
    assertCommand(row, response.command);
    return;
  }
  if (response.outcome === "suggest") {
    if (row.pattern !== "suggest") throw new Error(`${row.template} suggestion pattern`);
    assertCommand(row, response.command);
    return;
  }
  if (row.pattern !== response.outcome) {
    throw new Error(`${row.template} pattern ${row.pattern} does not match ${response.outcome}`);
  }
  if (response.reason === "incompatible" && row.selection === "none") {
    throw new Error(`${row.template} rejects an add when nothing is selected`);
  }
}

/**
 * @param row - Utterance that carries a command
 * @param command - Command to check
 */
function assertCommand(row: CorpusUtterance, command: EditorCommand): void {
  if (SELECTION_ACTIONS.has(command.action) && row.selection === "none" && row.response.outcome === "execute") {
    throw new Error(`${row.template} executes ${command.action} with no selection`);
  }
  if (command.action === "addObject" && !mayAddObject(row.selection, command.type)) {
    throw new Error(`${row.template} adds ${command.type} on ${row.selection}`);
  }
  if (command.action === "addFloor") {
    const explicitNewStory = (row.note ?? "").includes("explicit new story");
    if (floorDecision(row.selection, explicitNewStory) !== "execute") {
      throw new Error(`${row.template} adds a floor on ${row.selection}`);
    }
  }
  if (command.action === "addObject") {
    assertCm(row, command.widthCm);
    assertCm(row, command.heightCm);
    assertCm(row, command.riseCm ?? null);
    if (command.type === "terrain" && command.riseCm != null) {
      throw new Error(`${row.template} gives a terrain a height`);
    }
    if (command.name.trim().length === 0) throw new Error(`${row.template} has an empty name`);
  }
  if (command.action === "resize") {
    assertCm(row, command.widthCm);
    assertCm(row, command.heightCm);
    assertCm(row, command.riseCm ?? null);
    if (command.widthCm === null && command.heightCm === null && command.riseCm == null) {
      throw new Error(`${row.template} resize has no dimension`);
    }
  }
  if (command.action === "rotate" && !Number.isFinite(command.degrees)) {
    throw new Error(`${row.template} has a bad angle`);
  }
  if (
    (command.action === "rename" || command.action === "renameFloor") &&
    command.name.trim().length === 0
  ) {
    throw new Error(`${row.template} has an empty name`);
  }
}

/**
 * @param row - Utterance being checked
 * @param value - Centimetre field. Null means the catalog default.
 */
function assertCm(row: CorpusUtterance, value: number | null): void {
  if (value === null) return;
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${row.template} has a bad centimetre value ${value}`);
  }
}
