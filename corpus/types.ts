/**
 * Labels for the floor-plan command corpus.
 *
 * Centimetres match the editor: 1 world px = 1 cm. A null size means the
 * catalog default, not zero.
 */

import type { ObjectType } from "@fp/types";

/** Language of the user sentence. */
export type CorpusLang = "en" | "pt" | "es";

/** What is selected when the sentence is sent. `none` means no selection. */
export type CorpusSelection =
  | "none"
  | "terrain"
  | "room"
  | "furniture"
  | "wall"
  | "window"
  | "door";

/**
 * How the sentence relates to a clean command.
 * Execute patterns are still applied. Suggest, clarify, and refuse are not.
 */
export type CorpusPattern =
  | "exact"
  | "typo"
  | "missing_word"
  | "size_variant"
  | "synonym"
  | "suggest"
  | "clarify"
  | "refuse";

/** What the app should do with the sentence. */
export type CorpusOutcome = "execute" | "suggest" | "clarify" | "refuse";

/** Why a suggestion should be confirmed. */
export type SuggestReason = "typo" | "synonym" | "unit_conversion" | "near_miss";

/**
 * The request is in scope, but it cannot be applied as written.
 * `incompatible` means the selection cannot take that action.
 * `does_not_fit` means the requested size is larger than the stated host.
 */
export type ClarifyReason =
  | "needs_selection"
  | "needs_object"
  | "needs_size"
  | "needs_angle"
  | "ambiguous"
  | "incompatible"
  | "does_not_fit";

/**
 * The request is outside the command list.
 * `help` means the user asked which commands exist. The reply still lists them.
 */
export type RefuseReason = "unsupported" | "out_of_domain" | "help";

/**
 * Editor command a confident parse may run.
 * `rotate.degrees` is a clockwise delta. Negative means counter-clockwise.
 */
export type EditorCommand =
  | {
      action: "addObject";
      type: ObjectType;
      name: string;
      widthCm: number | null;
      heightCm: number | null;
      /** Vertical size in centimetres. Absent on a terrain. */
      riseCm?: number | null;
    }
  | { action: "addFloor" }
  | { action: "renameFloor"; name: string }
  | { action: "deleteFloor" }
  | { action: "resize"; widthCm: number | null; heightCm: number | null; riseCm?: number | null }
  | { action: "rename"; name: string }
  | { action: "rotate"; degrees: number }
  | { action: "delete" }
  | { action: "duplicate" };

/** Full label stored in `response_json`. */
export type CorpusResponse =
  | { outcome: "execute"; command: EditorCommand }
  | { outcome: "suggest"; reason: SuggestReason; command: EditorCommand }
  | { outcome: "clarify"; reason: ClarifyReason }
  | { outcome: "refuse"; reason: RefuseReason };

/** One training and evaluation row. */
export interface CorpusUtterance {
  template: string;
  lang: CorpusLang;
  text: string;
  selection: CorpusSelection;
  pattern: CorpusPattern;
  response: CorpusResponse;
  note?: string;
}

/** One supported action, used when a refusal lists what the app can do. */
export interface CorpusAction {
  id: EditorCommand["action"];
  requiresSelection: boolean;
  summaryEn: string;
  summaryPt: string;
  summaryEs: string;
}
