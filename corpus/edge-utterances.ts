/**
 * Messy and out-of-scope sentences.
 *
 * A typo that is still obvious is an execute row. A guess the app should
 * confirm is a suggest row. A missing piece is clarify. Anything outside the
 * action list is refuse, including a request for the list itself.
 */

import type {
  CorpusLang,
  CorpusSelection,
  CorpusUtterance,
  EditorCommand,
  RefuseReason,
  SuggestReason,
} from "./types";

const LANGS: readonly CorpusLang[] = ["en", "pt", "es"];

/** Centimetres in one international foot. Suggestions round to the nearest centimetre. */
export const CM_PER_FOOT = 30.48;

/**
 * @param feet - Length in feet
 * @returns Nearest centimetre
 */
export function feetToCm(feet: number): number {
  return Math.round(feet * CM_PER_FOOT);
}

/**
 * @param template - Family id used to keep paraphrases out of both train and test
 * @param selection - Selection snapshot that accompanies the sentence
 * @param response - Shared label for every language
 * @param text - Sentence in each language
 * @param note - Optional reason the row exists
 * @returns One row per language
 */
function same(
  template: string,
  selection: CorpusSelection,
  response: CorpusUtterance["response"],
  text: Record<CorpusLang, string>,
  note?: string,
): CorpusUtterance[] {
  const pattern =
    response.outcome === "execute"
      ? "exact"
      : response.outcome;
  return LANGS.map((lang) => ({
    template,
    lang,
    text: text[lang],
    selection,
    pattern,
    response,
    note,
  }));
}

/**
 * @param template - Family id
 * @param pattern - Execute pattern. Suggest, clarify, and refuse set their own.
 * @param selection - Selection snapshot
 * @param text - Sentence in each language
 * @param command - Editor command in each language
 * @param note - Optional reason the row exists
 * @returns Execute rows
 */
function executeEach(
  template: string,
  pattern: "typo" | "missing_word" | "size_variant" | "synonym",
  selection: CorpusSelection,
  text: Record<CorpusLang, string>,
  command: Record<CorpusLang, EditorCommand> | EditorCommand,
  note?: string,
): CorpusUtterance[] {
  return LANGS.map((lang) => ({
    template,
    lang,
    text: text[lang],
    selection,
    pattern,
    response: {
      outcome: "execute" as const,
      command: isSharedCommand(command) ? command : command[lang],
    },
    note,
  }));
}

/**
 * @param template - Family id
 * @param reason - Why the app should ask before applying
 * @param selection - Selection snapshot
 * @param text - Sentence in each language
 * @param command - Likely command in each language
 * @param note - Optional reason the row exists
 * @returns Suggest rows
 */
function suggestEach(
  template: string,
  reason: SuggestReason,
  selection: CorpusSelection,
  text: Record<CorpusLang, string>,
  command: Record<CorpusLang, EditorCommand> | EditorCommand,
  note?: string,
): CorpusUtterance[] {
  return LANGS.map((lang) => ({
    template,
    lang,
    text: text[lang],
    selection,
    pattern: "suggest" as const,
    response: {
      outcome: "suggest" as const,
      reason,
      command: isSharedCommand(command) ? command : command[lang],
    },
    note,
  }));
}

/**
 * @param command - Shared command or a command per language
 * @returns Whether every language uses the same object
 */
function isSharedCommand(
  command: Record<CorpusLang, EditorCommand> | EditorCommand,
): command is EditorCommand {
  return "action" in command;
}

/** Size spellings, typos, guesses, clarifications, and refusals. */
export function edgeUtterances(): CorpusUtterance[] {
  const sofa = {
    en: "Sofa",
    pt: "Sofá",
    es: "Sofá",
  } as const;

  const sofaCommand = (widthCm: number | null, heightCm: number | null) =>
    ({
      en: {
        action: "addObject" as const,
        type: "furniture" as const,
        name: sofa.en,
        widthCm,
        heightCm,
      },
      pt: {
        action: "addObject" as const,
        type: "furniture" as const,
        name: sofa.pt,
        widthCm,
        heightCm,
      },
      es: {
        action: "addObject" as const,
        type: "furniture" as const,
        name: sofa.es,
        widthCm,
        heightCm,
      },
    });

  const sizeGallery: Array<{ en: string; pt: string; es: string }> = [
    {
      en: "add a sofa 2.4 m by 90 cm",
      pt: "adiciona um sofá de 2,4 m por 90 cm, por favor",
      es: "añade un sofá de 2,4 m por 90 cm, por favor",
    },
    {
      en: "add a sofa 2.40 m by 0.90 m",
      pt: "adiciona um sofá de 2,40 m por 0,90 m",
      es: "añade un sofá de 2,40 m por 0,90 m",
    },
    {
      en: "add a sofa 240 cm by 90 cm",
      pt: "adiciona um sofá de 240 cm por 90 cm",
      es: "añade un sofá de 240 cm por 90 cm",
    },
    {
      en: "add a sofa 240cm x 90cm",
      pt: "adiciona um sofá de 240cm x 90cm",
      es: "añade un sofá de 240cm x 90cm",
    },
    {
      en: "add a sofa 2.4m × 90cm",
      pt: "adiciona um sofá de 2,4m × 90cm",
      es: "añade un sofá de 2,4m × 90cm",
    },
    {
      en: "add a sofa 2 m 40 cm by 90 cm",
      pt: "adiciona um sofá de 2 m 40 cm por 90 cm",
      es: "añade un sofá de 2 m 40 cm por 90 cm",
    },
    {
      en: "add a sofa 2m40 by 90cm",
      pt: "adiciona um sofá de 2m40 por 90cm",
      es: "añade un sofá de 2m40 por 90cm",
    },
    {
      en: "add a sofa 2.4 meters by 90 centimeters",
      pt: "adiciona um sofá de 2,4 metros por 90 centímetros",
      es: "añade un sofá de 2,4 metros por 90 centímetros",
    },
    {
      en: "add a sofa two point four meters by ninety centimeters",
      pt: "adiciona um sofá de dois metros e quarenta por noventa centímetros",
      es: "añade un sofá de dos metros cuarenta por noventa centímetros",
    },
    {
      en: "add a sofa 2.4 m wide and 90 cm deep",
      pt: "adiciona um sofá com 2,4 m de largura e 90 cm de profundidade",
      es: "añade un sofá de 2,4 m de ancho y 90 cm de fondo",
    },
    {
      en: "add a sofa, width 2.4 m, depth 0.9 m",
      pt: "adiciona um sofá, largura 2,4 m, profundidade 0,9 m",
      es: "añade un sofá, ancho 2,4 m, fondo 0,9 m",
    },
    {
      en: "add a sofa 2.4 mts by 90 cms",
      pt: "adiciona um sofá de 2,4 mts por 90 cms",
      es: "añade un sofá de 2,4 mts por 90 cms",
    },
    {
      en: "ADD A SOFA 2.4 M BY 90 CM",
      pt: "ADICIONA UM SOFA DE 2,4 M POR 90 CM",
      es: "AÑADE UN SOFA DE 2,4 M POR 90 CM",
    },
  ];

  const sizes = sizeGallery.flatMap((text, index) =>
    executeEach(
      "size-sofa",
      index === sizeGallery.length - 1 ? "typo" : "size_variant",
      "none",
      text,
      sofaCommand(240, 90),
      "Same sofa. The spelling of the size changes, including words and a comma or a dot.",
    ),
  );

  const typos = [
    ...executeEach(
      "typo-add-sofa",
      "typo",
      "none",
      {
        en: "add a sofa 2.4m by 90cm",
        pt: "adciona um sofa de 2,4 m por 90 cm",
        es: "anade un sofa de 2,4 m por 90 cm",
      },
      sofaCommand(240, 90),
      "Missing accent or a swapped letter. The object and the size are still clear.",
    ),
    ...executeEach(
      "typo-add-bed",
      "typo",
      "none",
      {
        en: "plaese add a bed 2 m by 1.4 m",
        pt: "adicona uma cama de 2 m por 1,4 m",
        es: "agregra una cama de 2 m por 1,4 m",
      },
      {
        en: { action: "addObject", type: "furniture", name: "Bed", widthCm: 200, heightCm: 140 },
        pt: { action: "addObject", type: "furniture", name: "Cama", widthCm: 200, heightCm: 140 },
        es: { action: "addObject", type: "furniture", name: "Cama", widthCm: 200, heightCm: 140 },
      },
    ),
    ...executeEach(
      "typo-door",
      "typo",
      "none",
      {
        en: "crate a door 90 cm wide",
        pt: "adiciona uma porat de 90 cm",
        es: "añade una puert de 90 cm",
      },
      {
        en: { action: "addObject", type: "door", name: "Door", widthCm: 90, heightCm: null },
        pt: { action: "addObject", type: "door", name: "Porta", widthCm: 90, heightCm: null },
        es: { action: "addObject", type: "door", name: "Puerta", widthCm: 90, heightCm: null },
      },
    ),
    ...executeEach(
      "typo-window",
      "typo",
      "none",
      {
        en: "add a windwo 1.2 m wide",
        pt: "adiciona uma janlea de 1,2 m",
        es: "añade una vnetana de 1,2 m",
      },
      {
        en: { action: "addObject", type: "window", name: "Window", widthCm: 120, heightCm: null },
        pt: { action: "addObject", type: "window", name: "Janela", widthCm: 120, heightCm: null },
        es: { action: "addObject", type: "window", name: "Ventana", widthCm: 120, heightCm: null },
      },
    ),
    ...executeEach(
      "typo-resize",
      "typo",
      "furniture",
      {
        en: "mak this 3 m wide",
        pt: "deixa ist com 3 m de largura",
        es: "haz eto de 3 m de ancho",
      },
      { action: "resize", widthCm: 300, heightCm: null },
    ),
    ...executeEach(
      "typo-floor",
      "typo",
      "none",
      {
        en: "add a flor",
        pt: "adiciona um andr",
        es: "agrega un pisso",
      },
      { action: "addFloor" },
      "The misspelling still points at a building story, not a room.",
    ),
  ];

  const missing = [
    ...executeEach(
      "missing-sofa",
      "missing_word",
      "none",
      {
        en: "sofa 2.4 m 90 cm",
        pt: "sofá 2,4 m 90 cm",
        es: "sofá 2,4 m 90 cm",
      },
      sofaCommand(240, 90),
      "The verb and the word by/por are missing. Bare metres and centimetres still name the size.",
    ),
    ...executeEach(
      "missing-sofa-bare",
      "missing_word",
      "none",
      {
        en: "add sofa 2.4 0.9",
        pt: "adiciona sofa 2,4 0,9",
        es: "agrega sofa 2,4 0,9",
      },
      sofaCommand(240, 90),
      "Numbers below 10 with no unit are metres.",
    ),
    ...executeEach(
      "missing-sofa-cm",
      "missing_word",
      "none",
      {
        en: "add sofa 240 90",
        pt: "adiciona sofa 240 90",
        es: "agrega sofa 240 90",
      },
      sofaCommand(240, 90),
      "Bare numbers of 10 or more are centimetres.",
    ),
    ...executeEach(
      "missing-bedroom",
      "missing_word",
      "none",
      {
        en: "bedroom 4 3",
        pt: "quarto 4 3",
        es: "habitación 4 3",
      },
      {
        en: { action: "addObject", type: "room", name: "Bedroom", widthCm: 400, heightCm: 300 },
        pt: { action: "addObject", type: "room", name: "Quarto", widthCm: 400, heightCm: 300 },
        es: { action: "addObject", type: "room", name: "Habitación", widthCm: 400, heightCm: 300 },
      },
      "Bare numbers below 10 are metres.",
    ),
  ];

  const synonyms = [
    ...executeEach(
      "synonym-couch",
      "synonym",
      "none",
      {
        en: "add a couch 2.4 m by 90 cm",
        pt: "adiciona um canapé de 2,4 m por 90 cm",
        es: "añade un couch de 2,4 m por 90 cm",
      },
      sofaCommand(240, 90),
      "A sure alias for a sofa.",
    ),
    ...executeEach(
      "synonym-fridge",
      "synonym",
      "none",
      {
        en: "add a refrigerator 70 cm by 70 cm",
        pt: "adiciona um refrigerador de 70 cm por 70 cm",
        es: "añade una nevera de 70 cm por 70 cm",
      },
      {
        en: { action: "addObject", type: "furniture", name: "Fridge", widthCm: 70, heightCm: 70 },
        pt: { action: "addObject", type: "furniture", name: "Geladeira", widthCm: 70, heightCm: 70 },
        es: {
          action: "addObject",
          type: "furniture",
          name: "Refrigerador",
          widthCm: 70,
          heightCm: 70,
        },
      },
      "Refrigerator and nevera are the fridge.",
    ),
    ...executeEach(
      "synonym-copy",
      "synonym",
      "room",
      {
        en: "make a copy of this",
        pt: "faz uma cópia disto",
        es: "haz una copia de esto",
      },
      { action: "duplicate" },
    ),
    ...executeEach(
      "synonym-quarter-turn",
      "synonym",
      "furniture",
      {
        en: "give this a quarter turn",
        pt: "dá um quarto de volta nisto",
        es: "dale un cuarto de vuelta",
      },
      { action: "rotate", degrees: 90 },
    ),
  ];

  const suggestions = [
    ...suggestEach(
      "suggest-sfa",
      "typo",
      "none",
      {
        en: "add a sfa",
        pt: "adiciona um sfa",
        es: "añade un sfa",
      },
      sofaCommand(null, null),
      "Too short to apply without asking.",
    ),
    ...suggestEach(
      "suggest-soaf",
      "typo",
      "none",
      {
        en: "add a soaf 2 m wide",
        pt: "adiciona um soaf de 2 m de largura",
        es: "añade un soaf de 2 m de ancho",
      },
      sofaCommand(200, null),
    ),
    ...suggestEach(
      "suggest-divan",
      "synonym",
      "none",
      {
        en: "add a divan",
        pt: "adiciona um divã",
        es: "añade un diván",
      },
      sofaCommand(null, null),
    ),
    ...suggestEach(
      "suggest-feet",
      "unit_conversion",
      "none",
      {
        en: "add a sofa 6 feet by 3 feet",
        pt: "adiciona um sofá de 6 pés por 3 pés",
        es: "añade un sofá de 6 pies por 3 pies",
      },
      sofaCommand(feetToCm(6), feetToCm(3)),
      "Feet are not an editor unit. Confirm the centimetre conversion.",
    ),
    ...suggestEach(
      "suggest-rid",
      "near_miss",
      "furniture",
      {
        en: "get rid of this",
        pt: "tira isto daqui",
        es: "quítame esto",
      },
      { action: "delete" },
    ),
    ...suggestEach(
      "suggest-spin",
      "near_miss",
      "furniture",
      {
        en: "spin this",
        pt: "roda isto",
        es: "dale una vuelta a esto",
      },
      { action: "rotate", degrees: 90 },
      "No angle was given. The confirmation uses a quarter turn.",
    ),
    ...suggestEach(
      "suggest-pool",
      "near_miss",
      "none",
      {
        en: "add a pool",
        pt: "adiciona uma piscina",
        es: "añade una piscina",
      },
      {
        en: { action: "addObject", type: "room", name: "Pool", widthCm: null, heightCm: null },
        pt: { action: "addObject", type: "room", name: "Piscina", widthCm: null, heightCm: null },
        es: { action: "addObject", type: "room", name: "Piscina", widthCm: null, heightCm: null },
      },
      "There is no pool type. The nearest supported object is a room with that name.",
    ),
    ...suggestEach(
      "suggest-garden",
      "near_miss",
      "none",
      {
        en: "add a garden",
        pt: "adiciona um jardim",
        es: "añade un jardín",
      },
      {
        en: { action: "addObject", type: "terrain", name: "Garden", widthCm: null, heightCm: null },
        pt: { action: "addObject", type: "terrain", name: "Jardim", widthCm: null, heightCm: null },
        es: { action: "addObject", type: "terrain", name: "Jardín", widthCm: null, heightCm: null },
      },
    ),
  ];

  const clarifications = [
    ...same(
      "clarify-resize-selection",
      "none",
      { outcome: "clarify", reason: "needs_selection" },
      {
        en: "make this 3 m wide",
        pt: "deixa isto com 3 m de largura",
        es: "haz esto de 3 m de ancho",
      },
      "The same words execute when a furniture object is selected.",
    ),
    ...same(
      "clarify-delete-selection",
      "none",
      { outcome: "clarify", reason: "needs_selection" },
      {
        en: "delete this",
        pt: "apaga isto",
        es: "elimina esto",
      },
    ),
    ...same(
      "clarify-rotate-selection",
      "none",
      { outcome: "clarify", reason: "needs_selection" },
      {
        en: "rotate this",
        pt: "gira isto",
        es: "gira esto",
      },
    ),
    ...same(
      "clarify-duplicate-selection",
      "none",
      { outcome: "clarify", reason: "needs_selection" },
      {
        en: "duplicate this",
        pt: "duplica isto",
        es: "duplica esto",
      },
    ),
    ...same(
      "clarify-rename-selection",
      "none",
      { outcome: "clarify", reason: "needs_selection" },
      {
        en: "rename this",
        pt: "renomeia isto",
        es: "renombra esto",
      },
      "Rename needs a selected object and a new name. With nothing selected, ask which object.",
    ),
    ...same(
      "clarify-bigger",
      "furniture",
      { outcome: "clarify", reason: "needs_size" },
      {
        en: "make this bigger",
        pt: "aumenta isto",
        es: "haz esto más grande",
      },
    ),
    ...same(
      "clarify-angle",
      "furniture",
      { outcome: "clarify", reason: "needs_angle" },
      {
        en: "rotate this a bit",
        pt: "gira isto um pouco",
        es: "gira esto un poco",
      },
    ),
    ...same(
      "clarify-object",
      "none",
      { outcome: "clarify", reason: "needs_object" },
      {
        en: "add something 2 m wide",
        pt: "adiciona uma coisa de 2 m de largura",
        es: "añade algo de 2 m de ancho",
      },
    ),
    ...same(
      "clarify-ambiguous",
      "furniture",
      { outcome: "clarify", reason: "ambiguous" },
      {
        en: "change it",
        pt: "muda isto",
        es: "cambia esto",
      },
    ),
  ];

  const refusals: Array<{
    template: string;
    reason: RefuseReason;
    text: Record<CorpusLang, string>;
    note: string;
  }> = [
    {
      template: "refuse-stairs",
      reason: "unsupported",
      text: {
        en: "add a staircase",
        pt: "adiciona uma escada",
        es: "añade una escalera",
      },
      note: "Stairs need their own object type.",
    },
    {
      template: "refuse-elevator",
      reason: "unsupported",
      text: {
        en: "add an elevator",
        pt: "adiciona um elevador",
        es: "añade un ascensor",
      },
      note: "Vertical circulation is not a catalog type.",
    },
    {
      template: "refuse-curve",
      reason: "unsupported",
      text: {
        en: "draw a curved wall",
        pt: "desenha uma parede curva",
        es: "dibuja una pared curva",
      },
      note: "Walls in this editor are rectangles.",
    },
    {
      template: "refuse-round",
      reason: "unsupported",
      text: {
        en: "add a round room",
        pt: "adiciona uma sala redonda",
        es: "añade una habitación redonda",
      },
      note: "Rooms in this editor are rectangles.",
    },
    {
      template: "refuse-l-shape",
      reason: "unsupported",
      text: {
        en: "make an L-shaped room",
        pt: "faz um cômodo em L",
        es: "haz una habitación en L",
      },
      note: "A non-rectangular room is not one room object.",
    },
    {
      template: "refuse-outlet",
      reason: "unsupported",
      text: {
        en: "add an electrical outlet",
        pt: "adiciona uma tomada",
        es: "añade un enchufe",
      },
      note: "Electrical fixtures are not in the catalog.",
    },
    {
      template: "refuse-plumbing",
      reason: "unsupported",
      text: {
        en: "draw the plumbing",
        pt: "desenha o encanamento",
        es: "dibuja la tubería",
      },
      note: "Pipes are not in the catalog.",
    },
    {
      template: "refuse-paint",
      reason: "unsupported",
      text: {
        en: "paint this wall blue",
        pt: "pinta esta parede de azul",
        es: "pinta esta pared de azul",
      },
      note: "Materials and colours are not commands.",
    },
    {
      template: "refuse-flooring",
      reason: "unsupported",
      text: {
        en: "add wood flooring",
        pt: "coloca piso de madeira",
        es: "pon suelo de madera",
      },
      note: "A finish is not a building floor and not a room.",
    },
    {
      template: "refuse-cost",
      reason: "unsupported",
      text: {
        en: "how much does this plan cost",
        pt: "quanto custa esta planta",
        es: "cuánto cuesta este plano",
      },
      note: "Cost is not an editor action.",
    },
    {
      template: "refuse-furnish",
      reason: "unsupported",
      text: {
        en: "furnish this room for me",
        pt: "mobilia este quarto para mim",
        es: "amuebla esta habitación",
      },
      note: "Automatic furnishing is not a command.",
    },
    {
      template: "refuse-zoom",
      reason: "unsupported",
      text: {
        en: "zoom in",
        pt: "aumenta o zoom",
        es: "acerca el zoom",
      },
      note: "View changes are outside this command list.",
    },
    {
      template: "refuse-undo",
      reason: "unsupported",
      text: {
        en: "undo that",
        pt: "desfaz isso",
        es: "deshaz eso",
      },
      note: "Undo stays on the editor history, not in this command list.",
    },
    {
      template: "refuse-pdf",
      reason: "unsupported",
      text: {
        en: "export this to pdf",
        pt: "exporta isto para pdf",
        es: "exporta esto a pdf",
      },
      note: "Export is outside this command list.",
    },
    {
      template: "refuse-dragon",
      reason: "out_of_domain",
      text: {
        en: "draw a dragon",
        pt: "desenha um dragão",
        es: "dibuja un dragón",
      },
      note: "Not a plan edit.",
    },
    {
      template: "refuse-greeting",
      reason: "out_of_domain",
      text: {
        en: "hello there",
        pt: "oi tudo bem",
        es: "hola qué tal",
      },
      note: "No edit was requested.",
    },
    {
      template: "refuse-gibberish",
      reason: "out_of_domain",
      text: {
        en: "asdfgh",
        pt: "asdfgh jkl",
        es: "qwertyuiop",
      },
      note: "No recoverable command.",
    },
    {
      template: "refuse-help",
      reason: "help",
      text: {
        en: "what can you do",
        pt: "o que você pode fazer",
        es: "qué puedes hacer",
      },
      note: "Reply with the action list.",
    },
  ];

  const refused = refusals.flatMap((row) =>
    same(
      row.template,
      "none",
      { outcome: "refuse", reason: row.reason },
      row.text,
      row.note,
    ),
  );

  return [...sizes, ...typos, ...missing, ...synonyms, ...suggestions, ...clarifications, ...refused];
}
