/**
 * Which adds each selection can take.
 * The same sentence can execute, ask, or be rejected depending on the selection.
 * A host size never makes a forbidden pair legal.
 */

import type { ObjectType } from "@fp/types";
import type { CorpusSelection } from "./types";

const ADDABLE: Record<CorpusSelection, readonly ObjectType[]> = {
  none: ["terrain", "room", "wall", "door", "window", "furniture"],
  terrain: ["room", "furniture"],
  room: ["furniture", "wall", "door", "window"],
  wall: ["door", "window"],
  door: [],
  window: [],
  furniture: ["furniture"],
};

/** What to do with a request to add a building story. */
export type FloorDecision = "execute" | "ambiguous" | "incompatible";

/**
 * @param selection - Selected object, or `none`
 * @param type - Catalog type the sentence wants to add
 * @returns Whether that pair is in the Can list
 */
export function mayAddObject(selection: CorpusSelection, type: ObjectType): boolean {
  return ADDABLE[selection].includes(type);
}

/**
 * A floor on a room is a question, unless the sentence says it is a new story.
 * A floor on a terrain or on nothing is a new story. Every other selection rejects it.
 * @param selection - Selected object, or `none`
 * @param explicitNewStory - The sentence itself says this is a new story
 * @returns Whether to add the story, ask, or reject the pair
 */
export function floorDecision(
  selection: CorpusSelection,
  explicitNewStory: boolean,
): FloorDecision {
  if (selection === "none" || selection === "terrain") return "execute";
  if (selection === "room") return explicitNewStory ? "execute" : "ambiguous";
  return "incompatible";
}

/**
 * The request fits when both sides are within the host. One larger side rejects it.
 * @param request - Requested width and depth in centimetres
 * @param host - Host width and depth in centimetres
 * @returns Whether both sides are less than or equal to the host
 */
export function requestFits(
  request: readonly [number, number],
  host: readonly [number, number],
): boolean {
  return request[0] <= host[0] && request[1] <= host[1];
}
