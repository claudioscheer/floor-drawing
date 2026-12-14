/**
 * The full command corpus, before it is stored in SQLite.
 */

import { catalogUtterances } from "./catalog-utterances";
import { contextUtterances } from "./context-utterances";
import { edgeUtterances } from "./edge-utterances";
import { generatedUtterances } from "./generate";
import { ruleUtterances } from "./rule-utterances";
import { structureUtterances } from "./structure-utterances";
import type { CorpusUtterance } from "./types";
import { assertCorpus } from "./validate";

/**
 * @returns Every labeled sentence in the corpus
 */
export function collectUtterances(): readonly CorpusUtterance[] {
  const base = [
    ...catalogUtterances(),
    ...edgeUtterances(),
    ...contextUtterances(),
    ...ruleUtterances(),
    ...structureUtterances(),
  ];
  return assertCorpus([...base, ...generatedUtterances(base)]);
}
