/**
 * Requests that are incompatible with the selection, or too big for the host.
 * Which pairs are legal lives in selection-rules.ts.
 * A new floor on a terrain is a real construction. A floor on a door is not.
 * A 24 m object inside a 10 m room does not fit. The same shape at the host
 * size, or smaller, does. A missing request size does not.
 */

import type { ObjectType } from "@fp/types";
import { floorDecision, mayAddObject, requestFits } from "./selection-rules";
import type { CorpusLang, CorpusSelection, CorpusUtterance, EditorCommand } from "./types";

const LANGS: readonly CorpusLang[] = ["en", "pt", "es"];

interface Thing {
  type: ObjectType;
  phrase: Record<CorpusLang, string>;
  name: Record<CorpusLang, string>;
}

const THINGS: readonly Thing[] = [
  {
    type: "furniture",
    phrase: { en: "a sofa", pt: "um sofá", es: "un sofá" },
    name: { en: "Sofa", pt: "Sofá", es: "Sofá" },
  },
  {
    type: "furniture",
    phrase: { en: "a bed", pt: "uma cama", es: "una cama" },
    name: { en: "Bed", pt: "Cama", es: "Cama" },
  },
  {
    type: "furniture",
    phrase: { en: "a table", pt: "uma mesa", es: "una mesa" },
    name: { en: "Table", pt: "Mesa", es: "Mesa" },
  },
  {
    type: "room",
    phrase: { en: "a bedroom", pt: "um quarto", es: "una habitación" },
    name: { en: "Bedroom", pt: "Quarto", es: "Habitación" },
  },
  {
    type: "room",
    phrase: { en: "a kitchen", pt: "uma cozinha", es: "una cocina" },
    name: { en: "Kitchen", pt: "Cozinha", es: "Cocina" },
  },
];

/** Request is larger than the host in at least one side. Centimetres. */
const TOO_BIG: readonly { request: readonly [number, number]; host: readonly [number, number] }[] = [
  { request: [2400, 2400], host: [1000, 1000] },
  { request: [2000, 2000], host: [800, 800] },
  { request: [1500, 1200], host: [1000, 1000] },
  { request: [2400, 900], host: [1000, 1000] },
  { request: [500, 500], host: [400, 300] },
  { request: [1200, 800], host: [600, 600] },
  { request: [3000, 2000], host: [2000, 1500] },
  { request: [1800, 1800], host: [1000, 400] },
];

/** Request fits inside the host. */
const FITS: readonly { request: readonly [number, number]; host: readonly [number, number] }[] = [
  { request: [240, 90], host: [1000, 1000] },
  { request: [200, 140], host: [500, 400] },
  { request: [160, 90], host: [400, 400] },
  { request: [400, 300], host: [2000, 1500] },
  { request: [300, 250], host: [800, 600] },
  { request: [120, 60], host: [500, 400] },
  { request: [1000, 1000], host: [1000, 1000] },
];

const BAD_SELECTION: readonly CorpusSelection[] = ["door", "window", "furniture", "wall"];

/**
 * @param cm - Length in centimetres
 * @param lang - Decimal comma for Portuguese and Spanish
 * @returns A metre label the measure parser accepts
 */
function formatLength(cm: number, lang: CorpusLang): string {
  if (cm % 100 === 0) return `${cm / 100} m`;
  let text = (cm / 100).toFixed(1).replace(/\.0$/, "");
  if (lang !== "en") text = text.replace(".", ",");
  return `${text} m`;
}

/**
 * @param widthCm - Width in centimetres
 * @param heightCm - Depth in centimetres
 * @param lang - Sentence language
 * @returns `24 m by 24 m` or `24 m por 24 m`
 */
function formatPair(widthCm: number, heightCm: number, lang: CorpusLang): string {
  const join = lang === "en" ? "by" : "por";
  return `${formatLength(widthCm, lang)} ${join} ${formatLength(heightCm, lang)}`;
}

/**
 * @param lang - Sentence language
 * @param thing - Object phrase, including its article
 * @param request - Requested size text
 * @param host - Host size text
 * @param index - Which sentence frame to use
 * @param hostKind - Whether the sentence names a room or a terrain
 * @returns A sentence whose request comes before `inside`/`dentro` and whose host comes after
 */
function insideSentence(
  lang: CorpusLang,
  thing: string,
  request: string,
  host: string,
  index: number,
  hostKind: "room" | "terrain",
): string {
  const room: Record<CorpusLang, readonly ((thing: string, request: string, host: string) => string)[]> = {
    en: [
      (noun, ask, box) => `add ${noun} that is ${ask} inside a ${box} room`,
      (noun, ask, box) => `place ${noun} ${ask} inside a ${box} room`,
      (noun, ask, box) => `put ${noun} that is ${ask} inside this ${box} floor`,
      (noun, ask, box) => `I need ${noun} ${ask} inside a ${box} room`,
    ],
    pt: [
      (noun, ask, box) => `adiciona ${noun} de ${ask} dentro de uma sala de ${box}`,
      (noun, ask, box) => `coloca ${noun} de ${ask} dentro de um cômodo de ${box}`,
      (noun, ask, box) => `põe ${noun} de ${ask} dentro de uma sala de ${box}`,
      (noun, ask, box) => `quero ${noun} de ${ask} dentro deste piso de ${box}`,
    ],
    es: [
      (noun, ask, box) => `añade ${noun} de ${ask} dentro de una sala de ${box}`,
      (noun, ask, box) => `agrega ${noun} de ${ask} dentro de una habitación de ${box}`,
      (noun, ask, box) => `pon ${noun} de ${ask} dentro de una sala de ${box}`,
      (noun, ask, box) => `necesito ${noun} de ${ask} dentro de este piso de ${box}`,
    ],
  };
  const terrain: Record<CorpusLang, readonly ((thing: string, request: string, host: string) => string)[]> = {
    en: [
      (noun, ask, box) => `add ${noun} that is ${ask} inside a ${box} terrain`,
      (noun, ask, box) => `place ${noun} ${ask} inside a ${box} terrain`,
      (noun, ask, box) => `put ${noun} that is ${ask} inside this ${box} terrain`,
      (noun, ask, box) => `I need ${noun} ${ask} inside a ${box} terrain`,
    ],
    pt: [
      (noun, ask, box) => `adiciona ${noun} de ${ask} dentro de um terreno de ${box}`,
      (noun, ask, box) => `coloca ${noun} de ${ask} dentro de um terreno de ${box}`,
      (noun, ask, box) => `põe ${noun} de ${ask} dentro deste terreno de ${box}`,
      (noun, ask, box) => `quero ${noun} de ${ask} dentro de um terreno de ${box}`,
    ],
    es: [
      (noun, ask, box) => `añade ${noun} de ${ask} dentro de un terreno de ${box}`,
      (noun, ask, box) => `agrega ${noun} de ${ask} dentro de un terreno de ${box}`,
      (noun, ask, box) => `pon ${noun} de ${ask} dentro de este terreno de ${box}`,
      (noun, ask, box) => `necesito ${noun} de ${ask} dentro de un terreno de ${box}`,
    ],
  };
  const frames = hostKind === "terrain" ? terrain : room;
  return frames[lang][index % frames[lang].length](thing, request, host);
}

/**
 * @param thing - Object to add
 * @param request - Requested size in centimetres
 * @param host - Host size in centimetres
 * @param selection - Selection that accompanies the sentence
 * @param hostKind - Whether the sentence names a room or a terrain
 * @param frame - Which sentence frame to use
 * @returns One row per language. A forbidden type is incompatible even when it would fit.
 */
function sizedHostRows(
  thing: Thing,
  request: readonly [number, number],
  host: readonly [number, number],
  selection: CorpusSelection,
  hostKind: "room" | "terrain",
  frame: number,
): CorpusUtterance[] {
  const fits = requestFits(request, host);
  const allowed = mayAddObject(selection, thing.type);
  return LANGS.map((lang) => {
    const text = insideSentence(
      lang,
      thing.phrase[lang],
      formatPair(request[0], request[1], lang),
      formatPair(host[0], host[1], lang),
      frame,
      hostKind,
    );
    const note = `host ${host[0]}x${host[1]}`;
    if (!allowed) {
      return {
        template: "context-incompatible",
        lang,
        text,
        selection,
        pattern: "clarify" as const,
        response: { outcome: "clarify" as const, reason: "incompatible" as const },
        note: `${note}. The selection cannot take this object.`,
      };
    }
    if (!fits) {
      return {
        template: "context-too-big",
        lang,
        text,
        selection,
        pattern: "clarify" as const,
        response: { outcome: "clarify" as const, reason: "does_not_fit" as const },
        note,
      };
    }
    const command: EditorCommand = {
      action: "addObject",
      type: thing.type,
      name: thing.name[lang],
      widthCm: request[0],
      heightCm: request[1],
    };
    return {
      template: "context-fits",
      lang,
      text,
      selection,
      pattern: "exact" as const,
      response: { outcome: "execute" as const, command },
      note,
    };
  });
}

/** Selection and wording combinations that cannot be applied. */
function incompatibleRows(): CorpusUtterance[] {
  const lines: Record<CorpusLang, readonly string[]> = {
    en: [
      "add a floor to this",
      "add a floor to this room",
      "add a floor here",
      "add a new floor on this",
      "put a floor on this",
      "add a floor to this room with 24 m by 24 m",
      "add a floor to this room with 24m by 24m",
      "add a bedroom to this",
      "create a room on this",
      "add a 24 m by 24 m bedroom here",
      "add a terrain here",
      "draw a terrain on this",
    ],
    pt: [
      "adiciona um andar aqui",
      "adiciona um andar nesta sala",
      "coloca um piso aqui",
      "adiciona um piso novo nisto",
      "põe um andar nisto",
      "adiciona um andar de 24 m por 24 m aqui",
      "adiciona um andar de 24m por 24m nesta sala",
      "adiciona um quarto aqui",
      "cria uma sala nisto",
      "adiciona um quarto de 24 m por 24 m aqui",
      "adiciona um terreno aqui",
      "desenha um terreno nisto",
    ],
    es: [
      "añade un piso aquí",
      "añade un piso a esta habitación",
      "agrega un piso aquí",
      "añade un piso nuevo a esto",
      "pon un piso en esto",
      "añade un piso de 24 m por 24 m aquí",
      "añade un piso de 24m por 24m a esta habitación",
      "añade una habitación aquí",
      "crea una sala en esto",
      "añade una habitación de 24 m por 24 m aquí",
      "añade un terreno aquí",
      "dibuja un terreno en esto",
    ],
  };
  const rows: CorpusUtterance[] = [];
  for (const selection of BAD_SELECTION) {
    for (const lang of LANGS) {
      for (const text of lines[lang]) {
        rows.push({
          template: "context-incompatible",
          lang,
          text,
          selection,
          pattern: "clarify",
          response: { outcome: "clarify", reason: "incompatible" },
          note: "The selection cannot receive a floor, a room, or a terrain.",
        });
      }
    }
  }
  return rows;
}

/** A floor on a room needs more context. A floor on a terrain is a new story. */
function floorContextRows(): CorpusUtterance[] {
  const ambiguous: Record<CorpusLang, readonly string[]> = {
    en: [
      "add a floor to this room",
      "add a floor here",
      "put another floor on this room",
      "can you add a floor to this room?",
      "add a 24 m by 24 m floor to this room",
    ],
    pt: [
      "adiciona um andar nesta sala",
      "adiciona um andar aqui",
      "põe outro piso nesta sala",
      "pode adicionar um andar nesta sala?",
      "adiciona um andar de 24 m por 24 m nesta sala",
    ],
    es: [
      "añade un piso a esta habitación",
      "añade un piso aquí",
      "pon otro piso en esta habitación",
      "puedes añadir un piso a esta habitación?",
      "añade un piso de 24 m por 24 m a esta habitación",
    ],
  };
  const onTerrain: Record<CorpusLang, readonly string[]> = {
    en: [
      "add a floor on this terrain",
      "add another floor here",
      "build a new floor on this terrain",
      "add a new story on this terrain",
      "I need a floor on this terrain",
      "add a 20 m by 15 m floor on this terrain",
      "create another floor on this terrain",
      "put a new building floor on this terrain",
    ],
    pt: [
      "adiciona um andar neste terreno",
      "adiciona outro andar aqui",
      "constrói um andar novo neste terreno",
      "adiciona um novo piso neste terreno",
      "preciso de um andar neste terreno",
      "adiciona um andar de 20 m por 15 m neste terreno",
      "cria outro andar neste terreno",
      "coloca um novo andar neste terreno",
    ],
    es: [
      "añade un piso en este terreno",
      "añade otro piso aquí",
      "construye un piso nuevo en este terreno",
      "añade una planta nueva en este terreno",
      "necesito un piso en este terreno",
      "añade un piso de 20 m por 15 m en este terreno",
      "crea otro piso en este terreno",
      "pon un piso nuevo en este terreno",
    ],
  };
  const rows: CorpusUtterance[] = [];
  for (const lang of LANGS) {
    for (const text of ambiguous[lang]) {
      rows.push({
        template: "context-floor-on-room",
        lang,
        text,
        selection: "room",
        pattern: "clarify",
        response: { outcome: "clarify", reason: "ambiguous" },
        note: "A floor on a room can mean a new story or a slab. Ask which.",
      });
    }
    for (const text of onTerrain[lang]) {
      rows.push({
        template: "context-floor-on-terrain",
        lang,
        text,
        selection: "terrain",
        pattern: "exact",
        response: { outcome: "execute", command: { action: "addFloor" } },
        note: "Another floor on the terrain is a new construction.",
      });
    }
  }
  return rows;
}

/**
 * Renaming or deleting the story does not use the selected object.
 * "Delete this" deletes the selection. "Delete this floor" deletes the story.
 * @returns Those sentences on every selection except `none`, which the catalog already covers
 */
function floorEditRows(): CorpusUtterance[] {
  const deleteText: Record<CorpusLang, string> = {
    en: "delete this floor",
    pt: "apaga este andar",
    es: "elimina este piso",
  };
  const renameText: Record<CorpusLang, string> = {
    en: "rename the floor to Ground",
    pt: "renomeia o andar para Térreo",
    es: "renombra el piso a Planta baja",
  };
  const renameName: Record<CorpusLang, string> = {
    en: "Ground",
    pt: "Térreo",
    es: "Planta baja",
  };
  const rows: CorpusUtterance[] = [];
  for (const selection of RULE_SELECTIONS) {
    for (const lang of LANGS) {
      rows.push({
        template: "context-floor-delete",
        lang,
        text: deleteText[lang],
        selection,
        pattern: "exact",
        response: { outcome: "execute", command: { action: "deleteFloor" } },
        note: "The story is deleted. The selection is not.",
      });
      rows.push({
        template: "context-floor-rename",
        lang,
        text: renameText[lang],
        selection,
        pattern: "exact",
        response: {
          outcome: "execute",
          command: { action: "renameFloor", name: renameName[lang] },
        },
        note: "The story is renamed. The selection is not.",
      });
    }
  }
  return rows;
}

/** A sentence that says the floor is a new story, even when a room is selected. */
function newStoryRows(): CorpusUtterance[] {
  const lines: Record<CorpusLang, readonly string[]> = {
    en: ["add a new story to this room", "this room needs a new story"],
    pt: ["adiciona um novo andar neste cômodo", "este cômodo precisa de um novo andar"],
    es: ["añade una planta nueva a esta sala", "esta habitación necesita una planta nueva"],
  };
  const rows: CorpusUtterance[] = [];
  for (const lang of LANGS) {
    for (const text of lines[lang]) {
      rows.push({
        template: "context-floor-new-story",
        lang,
        text,
        selection: "room",
        pattern: "exact",
        response: { outcome: "execute", command: { action: "addFloor" } },
        note: "explicit new story",
      });
    }
  }
  return rows;
}

const ADD_TEXT: Record<ObjectType, Record<CorpusLang, string>> = {
  furniture: { en: "add a sofa", pt: "adiciona um sofá", es: "añade un sofá" },
  room: { en: "add a bedroom", pt: "adiciona um quarto", es: "añade una habitación" },
  wall: { en: "add a wall", pt: "adiciona uma parede", es: "añade una pared" },
  door: { en: "add a door", pt: "adiciona uma porta", es: "añade una puerta" },
  window: { en: "add a window", pt: "adiciona uma janela", es: "añade una ventana" },
  terrain: { en: "add a terrain", pt: "adiciona um terreno", es: "añade un terreno" },
};

const ADD_NAME: Record<ObjectType, Record<CorpusLang, string>> = {
  furniture: { en: "Sofa", pt: "Sofá", es: "Sofá" },
  room: { en: "Bedroom", pt: "Quarto", es: "Habitación" },
  wall: { en: "Wall", pt: "Parede", es: "Pared" },
  door: { en: "Door", pt: "Porta", es: "Puerta" },
  window: { en: "Window", pt: "Janela", es: "Ventana" },
  terrain: { en: "Terrain", pt: "Terreno", es: "Terreno" },
};

const FLOOR_TEXT: Record<CorpusLang, string> = {
  en: "add a floor",
  pt: "adiciona um andar",
  es: "agrega un piso",
};

const RULE_SELECTIONS: readonly CorpusSelection[] = [
  "terrain",
  "room",
  "wall",
  "door",
  "window",
  "furniture",
];

/**
 * The same short sentence on every selection.
 * `add a sofa` with a door selected stays incompatible when the page also sends a host size.
 * @returns One row per language, selection, and add
 */
function selectionMatrixRows(): CorpusUtterance[] {
  const rows: CorpusUtterance[] = [];
  const kinds = Object.keys(ADD_TEXT) as ObjectType[];
  for (const selection of RULE_SELECTIONS) {
    for (const kind of kinds) {
      for (const lang of LANGS) {
        const allowed = mayAddObject(selection, kind);
        const hostNote = kind === "furniture" ? "host 1000x1000. " : "";
        if (allowed) {
          const command: EditorCommand = {
            action: "addObject",
            type: kind,
            name: ADD_NAME[kind][lang],
            widthCm: null,
            heightCm: null,
          };
          rows.push({
            template: "context-allowed-add",
            lang,
            text: ADD_TEXT[kind][lang],
            selection,
            pattern: "exact",
            response: { outcome: "execute", command },
            note: `${hostNote}No size in the sentence. The editor uses the catalog default.`.trim(),
          });
        } else {
          rows.push({
            template: "context-incompatible",
            lang,
            text: ADD_TEXT[kind][lang],
            selection,
            pattern: "clarify",
            response: { outcome: "clarify", reason: "incompatible" },
            note: `${hostNote}The selection cannot take this object.`.trim(),
          });
        }
      }
    }
    for (const lang of LANGS) {
      const decision = floorDecision(selection, false);
      if (decision === "execute") {
        rows.push({
          template: "context-floor-allowed",
          lang,
          text: FLOOR_TEXT[lang],
          selection,
          pattern: "exact",
          response: { outcome: "execute", command: { action: "addFloor" } },
          note: "A floor on this selection is a new story.",
        });
      } else if (decision === "ambiguous") {
        rows.push({
          template: "context-floor-on-room",
          lang,
          text: FLOOR_TEXT[lang],
          selection,
          pattern: "clarify",
          response: { outcome: "clarify", reason: "ambiguous" },
          note: "A floor on a room can mean a new story or a slab. Ask which.",
        });
      } else {
        rows.push({
          template: "context-incompatible",
          lang,
          text: FLOOR_TEXT[lang],
          selection,
          pattern: "clarify",
          response: { outcome: "clarify", reason: "incompatible" },
          note: "The selection cannot take a floor.",
        });
      }
    }
  }
  return rows;
}

/**
 * A door on a wall, and a sofa on a sofa, with a stated host.
 * @returns Fit and too-big rows in each language
 */
function hostedPairRows(): CorpusUtterance[] {
  const fitDoor: Record<CorpusLang, string> = {
    en: "add a door that is 0.9 m by 0.2 m inside a 4 m by 0.3 m wall",
    pt: "adiciona uma porta de 0,9 m por 0,2 m dentro de uma parede de 4 m por 0,3 m",
    es: "añade una puerta de 0,9 m por 0,2 m dentro de una pared de 4 m por 0,3 m",
  };
  const bigDoor: Record<CorpusLang, string> = {
    en: "add a door that is 2 m by 1 m inside a 4 m by 0.2 m wall",
    pt: "adiciona uma porta de 2 m por 1 m dentro de uma parede de 4 m por 0,2 m",
    es: "añade una puerta de 2 m por 1 m dentro de una pared de 4 m por 0,2 m",
  };
  const fitSofa: Record<CorpusLang, string> = {
    en: "add a sofa that is 1 m by 0.5 m inside this 2 m by 1 m sofa",
    pt: "adiciona um sofá de 1 m por 0,5 m dentro deste sofá de 2 m por 1 m",
    es: "añade un sofá de 1 m por 0,5 m dentro de este sofá de 2 m por 1 m",
  };
  const bigSofa: Record<CorpusLang, string> = {
    en: "add a sofa that is 3 m by 2 m inside this 2 m by 1 m sofa",
    pt: "adiciona um sofá de 3 m por 2 m dentro deste sofá de 2 m por 1 m",
    es: "añade un sofá de 3 m por 2 m dentro de este sofá de 2 m por 1 m",
  };
  const doorName: Record<CorpusLang, string> = { en: "Door", pt: "Porta", es: "Puerta" };
  const sofaName: Record<CorpusLang, string> = { en: "Sofa", pt: "Sofá", es: "Sofá" };
  return LANGS.flatMap((lang) => {
    const door: EditorCommand = {
      action: "addObject",
      type: "door",
      name: doorName[lang],
      widthCm: 90,
      heightCm: 20,
    };
    const sofa: EditorCommand = {
      action: "addObject",
      type: "furniture",
      name: sofaName[lang],
      widthCm: 100,
      heightCm: 50,
    };
    return [
      {
        template: "context-opening-fits",
        lang,
        text: fitDoor[lang],
        selection: "wall" as const,
        pattern: "exact" as const,
        response: { outcome: "execute" as const, command: door },
        note: "host 400x30",
      },
      {
        template: "context-opening-too-big",
        lang,
        text: bigDoor[lang],
        selection: "wall" as const,
        pattern: "clarify" as const,
        response: { outcome: "clarify" as const, reason: "does_not_fit" as const },
        note: "host 400x20",
      },
      {
        template: "context-furniture-fits",
        lang,
        text: fitSofa[lang],
        selection: "furniture" as const,
        pattern: "exact" as const,
        response: { outcome: "execute" as const, command: sofa },
        note: "host 200x100",
      },
      {
        template: "context-furniture-too-big",
        lang,
        text: bigSofa[lang],
        selection: "furniture" as const,
        pattern: "clarify" as const,
        response: { outcome: "clarify" as const, reason: "does_not_fit" as const },
        note: "host 200x100",
      },
    ];
  });
}

/** Context rows for selection clashes and sizes that do not fit. */
export function contextUtterances(): CorpusUtterance[] {
  const sized: CorpusUtterance[] = [];
  const hosts: readonly { selection: CorpusSelection; hostKind: "room" | "terrain" }[] = [
    { selection: "room", hostKind: "room" },
    { selection: "none", hostKind: "room" },
    { selection: "terrain", hostKind: "terrain" },
  ];
  THINGS.forEach((thing, thingIndex) => {
    for (const hostCase of hosts) {
      TOO_BIG.forEach((pair, pairIndex) => {
        sized.push(
          ...sizedHostRows(
            thing,
            pair.request,
            pair.host,
            hostCase.selection,
            hostCase.hostKind,
            thingIndex + pairIndex,
          ),
        );
      });
      FITS.forEach((pair, pairIndex) => {
        sized.push(
          ...sizedHostRows(
            thing,
            pair.request,
            pair.host,
            hostCase.selection,
            hostCase.hostKind,
            thingIndex + pairIndex,
          ),
        );
      });
    }
  });
  return [
    ...incompatibleRows(),
    ...floorContextRows(),
    ...newStoryRows(),
    ...floorEditRows(),
    ...selectionMatrixRows(),
    ...hostedPairRows(),
    ...sized,
    ...hostFieldRows(),
  ];
}

/**
 * The page can supply the host size separately from the sentence.
 * These rows use that form: the request is in the text and the host is in the note.
 * @returns One row per language for each object and size pair
 */
function hostFieldRows(): CorpusUtterance[] {
  const frames: Record<CorpusLang, (thing: string, request: string) => string> = {
    en: (thing, request) => `add ${thing} that is ${request}`,
    pt: (thing, request) => `adiciona ${thing} de ${request}`,
    es: (thing, request) => `añade ${thing} de ${request}`,
  };
  const rows: CorpusUtterance[] = [];
  for (const thing of THINGS) {
    const allowed = mayAddObject("room", thing.type);
    for (const pair of [...TOO_BIG, ...FITS]) {
      for (const lang of LANGS) {
        const text = frames[lang](thing.phrase[lang], formatPair(pair.request[0], pair.request[1], lang));
        const note = `host ${pair.host[0]}x${pair.host[1]}`;
        if (!allowed) {
          rows.push({
            template: "context-incompatible",
            lang,
            text,
            selection: "room",
            pattern: "clarify",
            response: { outcome: "clarify", reason: "incompatible" },
            note: `${note}. The selection cannot take this object.`,
          });
          continue;
        }
        if (!requestFits(pair.request, pair.host)) {
          rows.push({
            template: "context-host-field-too-big",
            lang,
            text,
            selection: "room",
            pattern: "clarify",
            response: { outcome: "clarify", reason: "does_not_fit" },
            note,
          });
          continue;
        }
        const command: EditorCommand = {
          action: "addObject",
          type: thing.type,
          name: thing.name[lang],
          widthCm: pair.request[0],
          heightCm: pair.request[1],
        };
        rows.push({
          template: "context-host-field-fits",
          lang,
          text,
          selection: "room",
          pattern: "exact",
          response: { outcome: "execute", command },
          note,
        });
      }
    }
  }
  return rows;
}
