/**
 * Raw sentences whose digits and wording vary.
 * The stored command is still centimetres. The structure model reads the
 * sentence and writes the unit that was typed.
 */

import type { ObjectType } from "@fp/types";
import { feetToCm } from "./edge-utterances";
import { mayAddObject } from "./selection-rules";
import type { CorpusLang, CorpusSelection, CorpusUtterance, EditorCommand } from "./types";

const LANGS: readonly CorpusLang[] = ["en", "pt", "es"];

interface Bag {
  rows: CorpusUtterance[];
  seen: Set<string>;
}

interface Thing {
  type: ObjectType;
  noun: Record<CorpusLang, string>;
  name: Record<CorpusLang, string>;
  widthCm: number;
  depthCm: number;
  width: Record<CorpusLang, readonly string[]>;
  depth: Record<CorpusLang, readonly string[]>;
}

const SOFA: Thing = {
  type: "furniture",
  noun: { en: "a sofa", pt: "um sofá", es: "un sofá" },
  name: { en: "Sofa", pt: "Sofá", es: "Sofá" },
  widthCm: 240,
  depthCm: 90,
  width: {
    en: ["2.4 m", "2.4 meters", "240 cm", "2m40"],
    pt: ["2,4 m", "2,4 metros", "240 cm", "2m40"],
    es: ["2,4 m", "2,4 metros", "240 cm", "2m40"],
  },
  depth: {
    en: ["90 cm", "0.9 m", "90 centimeters", "90cm"],
    pt: ["90 cm", "0,9 m", "90 centímetros", "90cm"],
    es: ["90 cm", "0,9 m", "90 centímetros", "90cm"],
  },
};

const BED: Thing = {
  type: "furniture",
  noun: { en: "a bed", pt: "uma cama", es: "una cama" },
  name: { en: "Bed", pt: "Cama", es: "Cama" },
  widthCm: 200,
  depthCm: 200,
  width: {
    en: ["2 m", "2m", "200 cm", "2 meters"],
    pt: ["2 m", "2m", "200 cm", "2 metros"],
    es: ["2 m", "2m", "200 cm", "2 metros"],
  },
  depth: {
    en: ["2 m", "2m", "200 cm", "2 meters"],
    pt: ["2 m", "2m", "200 cm", "2 metros"],
    es: ["2 m", "2m", "200 cm", "2 metros"],
  },
};

const DOOR: Thing = {
  type: "door",
  noun: { en: "a door", pt: "uma porta", es: "una puerta" },
  name: { en: "Door", pt: "Porta", es: "Puerta" },
  widthCm: 90,
  depthCm: 210,
  width: {
    en: ["0.9 m", "90 cm", "0.9 meters"],
    pt: ["0,9 m", "90 cm", "0,9 metros"],
    es: ["0,9 m", "90 cm", "0,9 metros"],
  },
  depth: {
    en: ["2.1 m", "210 cm", "2.1 meters"],
    pt: ["2,1 m", "210 cm", "2,1 metros"],
    es: ["2,1 m", "210 cm", "2,1 metros"],
  },
};

const BEDROOM: Thing = {
  type: "room",
  noun: { en: "a bedroom", pt: "um quarto", es: "una habitación" },
  name: { en: "Bedroom", pt: "Quarto", es: "Habitación" },
  widthCm: 400,
  depthCm: 300,
  width: {
    en: ["4 m", "400 cm", "4 meters"],
    pt: ["4 m", "400 cm", "4 metros"],
    es: ["4 m", "400 cm", "4 metros"],
  },
  depth: {
    en: ["3 m", "300 cm", "3 meters"],
    pt: ["3 m", "300 cm", "3 metros"],
    es: ["3 m", "300 cm", "3 metros"],
  },
};

/**
 * @param bag - Rows collected so far
 * @param row - One labeled sentence
 */
function emit(bag: Bag, row: CorpusUtterance): void {
  const key = `${row.lang}\u0000${row.text}\u0000${row.selection}`;
  if (bag.seen.has(key)) {
    throw new Error(`Duplicate structure utterance: [${row.lang}] ${row.text} (${row.selection})`);
  }
  bag.seen.add(key);
  bag.rows.push(row);
}

/**
 * @param lang - Sentence language
 * @param noun - Object phrase, including its article
 * @param width - Width as written
 * @param depth - Depth as written
 * @param frame - Which sentence shape to use
 * @returns A sized add sentence
 */
function sizedSentence(lang: CorpusLang, noun: string, width: string, depth: string, frame: number): string {
  const lines: Record<CorpusLang, readonly ((a: string, b: string, c: string) => string)[]> = {
    en: [
      (object, wide, deep) => `add ${object} with ${wide} by ${deep}`,
      (object, wide, deep) => `please add ${object} measuring ${wide} by ${deep}`,
      (object, wide, deep) => `I would like ${object} sized ${wide} by ${deep}`,
      (object, wide, deep) => `add ${object} with ${wide} x ${deep}`,
    ],
    pt: [
      (object, wide, deep) => `adiciona ${object} com ${wide} por ${deep}`,
      (object, wide, deep) => `por favor adiciona ${object} medindo ${wide} por ${deep}`,
      (object, wide, deep) => `eu quero ${object} no tamanho ${wide} por ${deep}`,
      (object, wide, deep) => `adiciona ${object} com ${wide} x ${deep}`,
    ],
    es: [
      (object, wide, deep) => `añade ${object} con ${wide} por ${deep}`,
      (object, wide, deep) => `por favor añade ${object} midiendo ${wide} por ${deep}`,
      (object, wide, deep) => `quisiera ${object} de tamaño ${wide} por ${deep}`,
      (object, wide, deep) => `añade ${object} con ${wide} x ${deep}`,
    ],
  };
  return lines[lang][frame](noun, width, depth);
}

/**
 * The same sentence on an allowed selection and on a forbidden one.
 * @param bag - Rows collected so far
 * @param thing - Object, size, and the spellings of that size
 */
function sizedThing(bag: Bag, thing: Thing): void {
  const forbidden: CorpusSelection = thing.type === "room" ? "room" : "door";
  const count = thing.width.en.length;
  for (let frame = 0; frame < 4; frame += 1) {
    for (let index = 0; index < count; index += 1) {
      for (const lang of LANGS) {
        const text = sizedSentence(
          lang,
          thing.noun[lang],
          thing.width[lang][index] ?? thing.width[lang][0],
          thing.depth[lang][index] ?? thing.depth[lang][0],
          frame,
        );
        for (const selection of ["none", forbidden] as const) {
          const allowed = selection === "none" || mayAddObject(selection, thing.type);
          const response: CorpusUtterance["response"] = allowed
            ? {
                outcome: "execute",
                command: {
                  action: "addObject",
                  type: thing.type,
                  name: thing.name[lang],
                  widthCm: thing.widthCm,
                  heightCm: thing.depthCm,
                },
              }
            : { outcome: "clarify", reason: "incompatible" };
          emit(bag, {
            template: allowed ? "structure-size" : "structure-size-forbidden",
            lang,
            text,
            selection,
            pattern: response.outcome === "execute" ? "exact" : "clarify",
            response,
            note: "The digits stay in the sentence so the structure model can read them.",
          });
        }
      }
    }
  }
}

/**
 * @param bag - Rows collected so far
 * @param lang - Sentence language
 * @param text - Raw sentence
 * @param selection - Selection snapshot
 * @param response - Label for this pair
 * @param note - Why the row exists
 */
function one(
  bag: Bag,
  lang: CorpusLang,
  text: string,
  selection: CorpusSelection,
  response: CorpusUtterance["response"],
  note: string,
): void {
  emit(bag, {
    template: "structure-raw",
    lang,
    text,
    selection,
    pattern: response.outcome === "execute" ? "exact" : response.outcome,
    response,
    note,
  });
}

/**
 * Extra raw sentences for number spellings, spoken lengths, feet, and one-side sizes.
 * @returns Structure rows in English, Portuguese, and Spanish
 */
export function structureUtterances(): CorpusUtterance[] {
  const bag: Bag = { rows: [], seen: new Set() };
  for (const thing of [SOFA, BED, DOOR, BEDROOM]) {
    sizedThing(bag, thing);
  }

  const sofa = (widthCm: number, depthCm: number): EditorCommand => ({
    action: "addObject",
    type: "furniture",
    name: "Sofa",
    widthCm,
    heightCm: depthCm,
  });
  one(
    bag,
    "en",
    "add a sofa with 2m by 2 metros",
    "none",
    { outcome: "execute", command: sofa(200, 200) },
    "Mixed metre spellings are one sofa of 2 m by 2 m.",
  );
  one(bag, "en", "add a sofa with 2m by 2 metros", "door", { outcome: "clarify", reason: "incompatible" }, "A door cannot take a sofa.");
  one(
    bag,
    "pt",
    "adiciona um sofá com 2m por 2 metros",
    "none",
    {
      outcome: "execute",
      command: { action: "addObject", type: "furniture", name: "Sofá", widthCm: 200, heightCm: 200 },
    },
    "Mixed metre spellings are one sofa of 2 m by 2 m.",
  );
  one(
    bag,
    "es",
    "añade un sofá con 2m por 2 metros",
    "none",
    {
      outcome: "execute",
      command: { action: "addObject", type: "furniture", name: "Sofá", widthCm: 200, heightCm: 200 },
    },
    "Mixed metre spellings are one sofa of 2 m by 2 m.",
  );

  one(
    bag,
    "en",
    "add a sofa that is two point four meters by ninety centimeters",
    "none",
    { outcome: "execute", command: sofa(240, 90) },
    "written width 2.4 m depth 90 cm",
  );
  one(
    bag,
    "pt",
    "adiciona um sofá de dois vírgula quatro metros por noventa centímetros",
    "none",
    {
      outcome: "execute",
      command: { action: "addObject", type: "furniture", name: "Sofá", widthCm: 240, heightCm: 90 },
    },
    "written width 2.4 m depth 90 cm",
  );
  one(
    bag,
    "es",
    "añade un sofá de dos coma cuatro metros por noventa centímetros",
    "none",
    {
      outcome: "execute",
      command: { action: "addObject", type: "furniture", name: "Sofá", widthCm: 240, heightCm: 90 },
    },
    "written width 2.4 m depth 90 cm",
  );
  one(
    bag,
    "en",
    "add a bed that is two meters by two meters",
    "room",
    {
      outcome: "execute",
      command: { action: "addObject", type: "furniture", name: "Bed", widthCm: 200, heightCm: 200 },
    },
    "written width 2 m depth 2 m",
  );
  one(
    bag,
    "pt",
    "adiciona uma cama de dois metros por dois metros",
    "room",
    {
      outcome: "execute",
      command: { action: "addObject", type: "furniture", name: "Cama", widthCm: 200, heightCm: 200 },
    },
    "written width 2 m depth 2 m",
  );
  one(
    bag,
    "es",
    "añade una cama de dos metros por dos metros",
    "room",
    {
      outcome: "execute",
      command: { action: "addObject", type: "furniture", name: "Cama", widthCm: 200, heightCm: 200 },
    },
    "written width 2 m depth 2 m",
  );

  one(
    bag,
    "en",
    "add a sofa with 6 feet by 3 feet",
    "none",
    { outcome: "suggest", reason: "unit_conversion", command: sofa(feetToCm(6), feetToCm(3)) },
    "Feet stay in the JSON until the user confirms.",
  );
  one(bag, "en", "add a sofa with 6 feet by 3 feet", "door", { outcome: "clarify", reason: "incompatible" }, "A door cannot take a sofa.");
  one(
    bag,
    "pt",
    "adiciona um sofá com 6 pés por 3 pés",
    "none",
    {
      outcome: "suggest",
      reason: "unit_conversion",
      command: {
        action: "addObject",
        type: "furniture",
        name: "Sofá",
        widthCm: feetToCm(6),
        heightCm: feetToCm(3),
      },
    },
    "Feet stay in the JSON until the user confirms.",
  );
  one(
    bag,
    "es",
    "añade un sofá con 6 pies por 3 pies",
    "none",
    {
      outcome: "suggest",
      reason: "unit_conversion",
      command: {
        action: "addObject",
        type: "furniture",
        name: "Sofá",
        widthCm: feetToCm(6),
        heightCm: feetToCm(3),
      },
    },
    "Feet stay in the JSON until the user confirms.",
  );

  const wide = (cm: number): EditorCommand => ({ action: "resize", widthCm: cm, heightCm: null });
  const deep = (cm: number): EditorCommand => ({ action: "resize", widthCm: null, heightCm: cm });
  one(bag, "en", "please set the chosen piece to 3.5 m wide", "furniture", { outcome: "execute", command: wide(350) }, "One side is enough.");
  one(bag, "en", "please set the chosen piece to 3.5 m wide", "none", { outcome: "clarify", reason: "needs_selection" }, "Resize needs a selection.");
  one(bag, "en", "please set the chosen piece to 350 cm wide", "furniture", { outcome: "execute", command: wide(350) }, "One side is enough.");
  one(bag, "pt", "por favor deixa a peça escolhida com 3,5 m de largura", "furniture", { outcome: "execute", command: wide(350) }, "One side is enough.");
  one(bag, "es", "por favor deja la pieza elegida a 3,5 m de ancho", "furniture", { outcome: "execute", command: wide(350) }, "One side is enough.");
  one(bag, "en", "please make this three point five meters wide", "furniture", { outcome: "execute", command: wide(350) }, "written width 3.5 m");
  one(bag, "en", "please set the chosen piece to 80 cm deep", "furniture", { outcome: "execute", command: deep(80) }, "One side is enough.");
  one(bag, "pt", "por favor deixa a peça escolhida com 80 cm de profundidade", "furniture", { outcome: "execute", command: deep(80) }, "One side is enough.");
  one(bag, "es", "por favor deja la pieza elegida a 80 cm de fondo", "furniture", { outcome: "execute", command: deep(80) }, "One side is enough.");

  const floorText: Record<CorpusLang, string> = {
    en: "add a floor with 12 m by 10 m",
    pt: "adiciona um andar com 12 m por 10 m",
    es: "añade un piso con 12 m por 10 m",
  };
  for (const lang of LANGS) {
    one(bag, lang, floorText[lang], "none", { outcome: "execute", command: { action: "addFloor" } }, "The sentence carries a floor size.");
    one(bag, lang, floorText[lang], "room", { outcome: "clarify", reason: "ambiguous" }, "A floor on a room asks which floor is meant.");
    one(bag, lang, floorText[lang], "door", { outcome: "clarify", reason: "incompatible" }, "A door cannot take a floor.");
  }

  one(
    bag,
    "en",
    "add a bed with 5 m by 3 m inside a 4 m by 3 m room",
    "room",
    { outcome: "clarify", reason: "does_not_fit" },
    "One side is larger than the host.",
  );
  one(
    bag,
    "en",
    "add a bed with 5 m by 3 m inside a 4 m by 3 m room",
    "none",
    { outcome: "clarify", reason: "does_not_fit" },
    "One side is larger than the host.",
  );
  one(
    bag,
    "en",
    "add a bed with 2 m by 1 m inside a 4 m by 3 m room",
    "room",
    {
      outcome: "execute",
      command: { action: "addObject", type: "furniture", name: "Bed", widthCm: 200, heightCm: 100 },
    },
    "Both sides are within the host.",
  );

  addVolumes(bag);
  return bag.rows;
}

interface VolumeRow {
  lang: CorpusLang;
  text: string;
  selection: CorpusSelection;
  response: CorpusUtterance["response"];
  note: string;
}

/**
 * Height is the vertical size. A terrain stays width and depth.
 * @param bag - Rows collected so far
 */
function addVolumes(bag: Bag): void {
  const add = (
    type: ObjectType,
    name: string,
    widthCm: number | null,
    depthCm: number | null,
    riseCm: number,
  ): EditorCommand => ({
    action: "addObject",
    type,
    name,
    widthCm,
    heightCm: depthCm,
    riseCm,
  });
  const rows: VolumeRow[] = [
    {
      lang: "en",
      text: "add a bedroom that is 4 m by 3 m by 2.7 m",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Bedroom", 400, 300, 270) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "en",
      text: "add a bedroom that is 4 m by 3 m by 3 m",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Bedroom", 400, 300, 300) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "en",
      text: "add a bedroom that is 5 m by 4 m by 2.4 m",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Bedroom", 500, 400, 240) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "en",
      text: "please add a bedroom measuring 4 m by 3 m and 2.7 m high",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Bedroom", 400, 300, 270) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "en",
      text: "add a bedroom 4 m wide, 3 m deep, and 2.7 m high",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Bedroom", 400, 300, 270) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "en",
      text: "add a bedroom that is 4 m by 3 m by 2.7 m",
      selection: "door",
      response: { outcome: "clarify", reason: "incompatible" },
      note: "A door cannot take a room. The three sizes stay in the proposal.",
    },
    {
      lang: "pt",
      text: "adiciona um quarto de 4 m por 3 m por 2,7 m",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Quarto", 400, 300, 270) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "pt",
      text: "adiciona um quarto de 4 m por 3 m por 3 m",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Quarto", 400, 300, 300) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "pt",
      text: "adiciona um quarto de 5 m por 4 m por 2,4 m",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Quarto", 500, 400, 240) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "pt",
      text: "adiciona um quarto de 4 m por 3 m e 2,7 m de altura",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Quarto", 400, 300, 270) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "pt",
      text: "adiciona um quarto com pé-direito de 2,7 m e 4 m por 3 m",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Quarto", 400, 300, 270) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "es",
      text: "añade una habitación de 4 m por 3 m por 2,7 m",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Habitación", 400, 300, 270) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "es",
      text: "añade una habitación de 4 m por 3 m por 3 m",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Habitación", 400, 300, 300) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "es",
      text: "añade una habitación de 5 m por 4 m por 2,4 m",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Habitación", 500, 400, 240) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "es",
      text: "añade una habitación de 4 m por 3 m y 2,7 m de alto",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Habitación", 400, 300, 270) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "es",
      text: "añade una habitación con 4 m de ancho, 3 m de fondo y 2,7 m de alto",
      selection: "none",
      response: { outcome: "execute", command: add("room", "Habitación", 400, 300, 270) },
      note: "A room has width, depth, and height.",
    },
    {
      lang: "en",
      text: "add a sofa that is 2.4 m by 0.9 m by 0.85 m",
      selection: "none",
      response: { outcome: "execute", command: add("furniture", "Sofa", 240, 90, 85) },
      note: "Furniture has width, depth, and height.",
    },
    {
      lang: "en",
      text: "add a sofa that is 2 m by 1 m by 85 cm",
      selection: "none",
      response: { outcome: "execute", command: add("furniture", "Sofa", 200, 100, 85) },
      note: "Furniture has width, depth, and height.",
    },
    {
      lang: "en",
      text: "add a bed that is 2 m by 2 m by 45 cm",
      selection: "none",
      response: { outcome: "execute", command: add("furniture", "Bed", 200, 200, 45) },
      note: "Furniture has width, depth, and height.",
    },
    {
      lang: "en",
      text: "add a sofa 2.4 m wide, 90 cm deep, and 85 cm high",
      selection: "none",
      response: { outcome: "execute", command: add("furniture", "Sofa", 240, 90, 85) },
      note: "Furniture has width, depth, and height.",
    },
    {
      lang: "pt",
      text: "adiciona um sofá de 2,4 m por 0,9 m por 0,85 m",
      selection: "none",
      response: { outcome: "execute", command: add("furniture", "Sofá", 240, 90, 85) },
      note: "Furniture has width, depth, and height.",
    },
    {
      lang: "pt",
      text: "adiciona uma cama de 2 m por 2 m por 45 cm",
      selection: "none",
      response: { outcome: "execute", command: add("furniture", "Cama", 200, 200, 45) },
      note: "Furniture has width, depth, and height.",
    },
    {
      lang: "es",
      text: "añade un sofá de 2,4 m por 0,9 m por 0,85 m",
      selection: "none",
      response: { outcome: "execute", command: add("furniture", "Sofá", 240, 90, 85) },
      note: "Furniture has width, depth, and height.",
    },
    {
      lang: "es",
      text: "añade una cama de 2 m por 2 m y 45 cm de alto",
      selection: "none",
      response: { outcome: "execute", command: add("furniture", "Cama", 200, 200, 45) },
      note: "Furniture has width, depth, and height.",
    },
    {
      lang: "en",
      text: "add a wall that is 4 m by 15 cm by 2.7 m",
      selection: "none",
      response: { outcome: "execute", command: add("wall", "Wall", 400, 15, 270) },
      note: "A wall has length, thickness, and height.",
    },
    {
      lang: "en",
      text: "add a wall that is 3 m by 20 cm by 3 m",
      selection: "none",
      response: { outcome: "execute", command: add("wall", "Wall", 300, 20, 300) },
      note: "A wall has length, thickness, and height.",
    },
    {
      lang: "en",
      text: "add a wall 4 m wide, 15 cm deep, and 2.7 m high",
      selection: "none",
      response: { outcome: "execute", command: add("wall", "Wall", 400, 15, 270) },
      note: "A wall has length, thickness, and height.",
    },
    {
      lang: "pt",
      text: "adiciona uma parede de 4 m por 15 cm por 2,7 m",
      selection: "none",
      response: { outcome: "execute", command: add("wall", "Parede", 400, 15, 270) },
      note: "A wall has length, thickness, and height.",
    },
    {
      lang: "es",
      text: "añade una pared de 4 m por 15 cm por 2,7 m",
      selection: "none",
      response: { outcome: "execute", command: add("wall", "Pared", 400, 15, 270) },
      note: "A wall has length, thickness, and height.",
    },
    {
      lang: "en",
      text: "add a door that is 90 cm wide and 2.1 m high",
      selection: "none",
      response: { outcome: "execute", command: add("door", "Door", 90, null, 210) },
      note: "A door opening has width and height.",
    },
    {
      lang: "en",
      text: "add a door that is 80 cm wide and 2.1 m high",
      selection: "none",
      response: { outcome: "execute", command: add("door", "Door", 80, null, 210) },
      note: "A door opening has width and height.",
    },
    {
      lang: "en",
      text: "add a door that is 0.9 m wide and 210 cm high",
      selection: "none",
      response: { outcome: "execute", command: add("door", "Door", 90, null, 210) },
      note: "A door opening has width and height.",
    },
    {
      lang: "pt",
      text: "adiciona uma porta de 90 cm de largura e 2,1 m de altura",
      selection: "none",
      response: { outcome: "execute", command: add("door", "Porta", 90, null, 210) },
      note: "A door opening has width and height.",
    },
    {
      lang: "es",
      text: "añade una puerta de 90 cm de ancho y 2,1 m de alto",
      selection: "none",
      response: { outcome: "execute", command: add("door", "Puerta", 90, null, 210) },
      note: "A door opening has width and height.",
    },
    {
      lang: "en",
      text: "add a window that is 1.2 m wide and 1.2 m high",
      selection: "none",
      response: { outcome: "execute", command: add("window", "Window", 120, null, 120) },
      note: "A window opening has width and height.",
    },
    {
      lang: "en",
      text: "add a window that is 1.5 m wide and 1 m high",
      selection: "none",
      response: { outcome: "execute", command: add("window", "Window", 150, null, 100) },
      note: "A window opening has width and height.",
    },
    {
      lang: "en",
      text: "add a window that is 120 cm wide and 120 cm high",
      selection: "none",
      response: { outcome: "execute", command: add("window", "Window", 120, null, 120) },
      note: "A window opening has width and height.",
    },
    {
      lang: "pt",
      text: "adiciona uma janela de 1,2 m de largura e 1,2 m de altura",
      selection: "none",
      response: { outcome: "execute", command: add("window", "Janela", 120, null, 120) },
      note: "A window opening has width and height.",
    },
    {
      lang: "es",
      text: "añade una ventana de 1,2 m de ancho y 1,2 m de alto",
      selection: "none",
      response: { outcome: "execute", command: add("window", "Ventana", 120, null, 120) },
      note: "A window opening has width and height.",
    },
    {
      lang: "en",
      text: "add a terrain that is 20 m by 15 m",
      selection: "none",
      response: {
        outcome: "execute",
        command: { action: "addObject", type: "terrain", name: "Terrain", widthCm: 2000, heightCm: 1500 },
      },
      note: "A terrain has width and depth.",
    },
    {
      lang: "en",
      text: "add a terrain that is 30 m by 20 m",
      selection: "none",
      response: {
        outcome: "execute",
        command: { action: "addObject", type: "terrain", name: "Terrain", widthCm: 3000, heightCm: 2000 },
      },
      note: "A terrain has width and depth.",
    },
    {
      lang: "en",
      text: "add a terrain 10 m wide and 8 m deep",
      selection: "none",
      response: {
        outcome: "execute",
        command: { action: "addObject", type: "terrain", name: "Terrain", widthCm: 1000, heightCm: 800 },
      },
      note: "A terrain has width and depth.",
    },
    {
      lang: "pt",
      text: "adiciona um terreno que mede 20 m por 15 m",
      selection: "none",
      response: {
        outcome: "execute",
        command: { action: "addObject", type: "terrain", name: "Terreno", widthCm: 2000, heightCm: 1500 },
      },
      note: "A terrain has width and depth.",
    },
    {
      lang: "es",
      text: "añade un terreno que mide 20 m por 15 m",
      selection: "none",
      response: {
        outcome: "execute",
        command: { action: "addObject", type: "terrain", name: "Terreno", widthCm: 2000, heightCm: 1500 },
      },
      note: "A terrain has width and depth.",
    },
    {
      lang: "en",
      text: "add a terrain that is 20 m by 15 m by 3 m",
      selection: "none",
      response: { outcome: "refuse", reason: "unsupported" },
      note: "A terrain has no height.",
    },
    {
      lang: "en",
      text: "add a terrain that is 20 m wide, 15 m deep, and 3 m high",
      selection: "none",
      response: { outcome: "refuse", reason: "unsupported" },
      note: "A terrain has no height.",
    },
    {
      lang: "pt",
      text: "adiciona um terreno de 20 m por 15 m por 3 m",
      selection: "none",
      response: { outcome: "refuse", reason: "unsupported" },
      note: "A terrain has no height.",
    },
    {
      lang: "es",
      text: "añade un terreno de 20 m por 15 m por 3 m",
      selection: "none",
      response: { outcome: "refuse", reason: "unsupported" },
      note: "A terrain has no height.",
    },
    {
      lang: "en",
      text: "make this 2.7 m high",
      selection: "room",
      response: { outcome: "execute", command: { action: "resize", widthCm: null, heightCm: null, riseCm: 270 } },
      note: "The selected room gains a ceiling height.",
    },
    {
      lang: "en",
      text: "make this 2.7 m high",
      selection: "none",
      response: { outcome: "clarify", reason: "needs_selection" },
      note: "A height change needs a selection.",
    },
    {
      lang: "en",
      text: "make this 3 m high",
      selection: "terrain",
      response: { outcome: "refuse", reason: "unsupported" },
      note: "A terrain has no height.",
    },
    {
      lang: "en",
      text: "make this 85 cm high",
      selection: "furniture",
      response: { outcome: "execute", command: { action: "resize", widthCm: null, heightCm: null, riseCm: 85 } },
      note: "The selected piece gains a height.",
    },
    {
      lang: "en",
      text: "make this 2.1 m high",
      selection: "door",
      response: { outcome: "execute", command: { action: "resize", widthCm: null, heightCm: null, riseCm: 210 } },
      note: "The selected door gains an opening height.",
    },
    {
      lang: "pt",
      text: "deixa isto com 2,7 m de altura",
      selection: "room",
      response: { outcome: "execute", command: { action: "resize", widthCm: null, heightCm: null, riseCm: 270 } },
      note: "The selected room gains a ceiling height.",
    },
    {
      lang: "es",
      text: "deja esto a 2,7 m de alto",
      selection: "room",
      response: { outcome: "execute", command: { action: "resize", widthCm: null, heightCm: null, riseCm: 270 } },
      note: "The selected room gains a ceiling height.",
    },
    {
      lang: "en",
      text: "add a floor with 12 m by 10 m and 3 m high",
      selection: "none",
      response: { outcome: "execute", command: { action: "addFloor" } },
      note: "A story can name a height.",
    },
    {
      lang: "pt",
      text: "adiciona um andar com 12 m por 10 m e 3 m de altura",
      selection: "none",
      response: { outcome: "execute", command: { action: "addFloor" } },
      note: "A story can name a height.",
    },
    {
      lang: "es",
      text: "añade un piso con 12 m por 10 m y 3 m de alto",
      selection: "none",
      response: { outcome: "execute", command: { action: "addFloor" } },
      note: "A story can name a height.",
    },
  ];
  for (const row of rows) {
    one(bag, row.lang, row.text, row.selection, row.response, row.note);
  }
}
