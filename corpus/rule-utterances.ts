/**
 * Paraphrases that repeat each selection rule in new wording.
 * The label is computed from selection-rules.ts.
 * A short typo or a size in feet asks first when the add is allowed.
 * A forbidden selection stays incompatible.
 * Rename with a selection and no new name asks for the name.
 */

import type { ObjectType } from "@fp/types";
import { feetToCm } from "./edge-utterances";
import { floorDecision, mayAddObject, requestFits } from "./selection-rules";
import type {
  ClarifyReason,
  CorpusLang,
  CorpusSelection,
  CorpusUtterance,
  EditorCommand,
  RefuseReason,
} from "./types";

const LANGS: readonly CorpusLang[] = ["en", "pt", "es"];

const SELECTIONS: readonly CorpusSelection[] = [
  "none",
  "terrain",
  "room",
  "wall",
  "door",
  "window",
  "furniture",
];

interface Thing {
  type: ObjectType;
  phrase: Record<CorpusLang, string>;
  name: Record<CorpusLang, string>;
}

type BoxKind = "room" | "terrain" | "wall" | "sofa";

interface SizeCase {
  thing: Thing;
  request: readonly [number, number];
  host: readonly [number, number];
  box: BoxKind;
  selections: readonly CorpusSelection[];
}

interface Bag {
  rows: CorpusUtterance[];
  seen: Set<string>;
}

const BED: Thing = {
  type: "furniture",
  phrase: { en: "a bed", pt: "uma cama", es: "una cama" },
  name: { en: "Bed", pt: "Cama", es: "Cama" },
};

const DOOR: Thing = {
  type: "door",
  phrase: { en: "a door", pt: "uma porta", es: "una puerta" },
  name: { en: "Door", pt: "Porta", es: "Puerta" },
};

const WINDOW: Thing = {
  type: "window",
  phrase: { en: "a window", pt: "uma janela", es: "una ventana" },
  name: { en: "Window", pt: "Janela", es: "Ventana" },
};

const WALL: Thing = {
  type: "wall",
  phrase: { en: "a wall", pt: "uma parede", es: "una pared" },
  name: { en: "Wall", pt: "Parede", es: "Pared" },
};

const TERRAIN: Thing = {
  type: "terrain",
  phrase: { en: "a terrain", pt: "um terreno", es: "un terreno" },
  name: { en: "Terrain", pt: "Terreno", es: "Terreno" },
};

const BEDROOM: Thing = {
  type: "room",
  phrase: { en: "a bedroom", pt: "um quarto", es: "una habitación" },
  name: { en: "Bedroom", pt: "Quarto", es: "Habitación" },
};

const SOFA_NAME: Record<CorpusLang, string> = { en: "Sofa", pt: "Sofá", es: "Sofá" };
const DESK_NAME: Record<CorpusLang, string> = { en: "Desk", pt: "Escrivaninha", es: "Escritorio" };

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
 * @returns `4 m by 3 m` or `4 m por 3 m`
 */
function formatPair(widthCm: number, heightCm: number, lang: CorpusLang): string {
  const join = lang === "en" ? "by" : "por";
  return `${formatLength(widthCm, lang)} ${join} ${formatLength(heightCm, lang)}`;
}

/**
 * @param type - Catalog type
 * @param name - Display name in the sentence language
 * @param widthCm - Width in centimetres, or null for the catalog default
 * @param heightCm - Depth in centimetres, or null for the catalog default
 * @returns An addObject command
 */
function addCommand(
  type: ObjectType,
  name: string,
  widthCm: number | null,
  heightCm: number | null,
): EditorCommand {
  return { action: "addObject", type, name, widthCm, heightCm };
}

/**
 * @param bag - Rows collected so far
 * @param template - Family id
 * @param lang - Sentence language
 * @param text - User sentence
 * @param selection - Selection snapshot
 * @param response - Label for this pair
 * @param note - Why the row exists
 */
function emit(
  bag: Bag,
  template: string,
  lang: CorpusLang,
  text: string,
  selection: CorpusSelection,
  response: CorpusUtterance["response"],
  note: string,
): void {
  const key = `${lang}\u0000${text}\u0000${selection}`;
  if (bag.seen.has(key)) {
    throw new Error(`Duplicate rule utterance: [${lang}] ${text} (${selection})`);
  }
  bag.seen.add(key);
  const pattern: CorpusUtterance["pattern"] = response.outcome === "execute" ? "exact" : response.outcome;
  bag.rows.push({ template, lang, text, selection, pattern, response, note });
}

/**
 * The same sentence on every selection.
 * Nothing selected asks which object. A selection runs the command.
 * @param bag - Rows collected so far
 * @param template - Family id
 * @param text - Sentence in each language
 * @param commandFor - Editor command for a selected object
 * @param note - Why the row exists
 */
function selectedCommand(
  bag: Bag,
  template: string,
  text: Record<CorpusLang, string>,
  commandFor: (lang: CorpusLang) => EditorCommand,
  note: string,
): void {
  for (const selection of SELECTIONS) {
    for (const lang of LANGS) {
      const response: CorpusUtterance["response"] =
        selection === "none"
          ? { outcome: "clarify", reason: "needs_selection" }
          : { outcome: "execute", command: commandFor(lang) };
      emit(bag, template, lang, text[lang], selection, response, note);
    }
  }
}

/**
 * Nothing selected asks which object. A selection asks for the missing piece.
 * @param bag - Rows collected so far
 * @param template - Family id
 * @param text - Sentence in each language
 * @param reason - What is missing once an object is selected
 * @param note - Why the row exists
 */
function missingPiece(
  bag: Bag,
  template: string,
  text: Record<CorpusLang, string>,
  reason: ClarifyReason,
  note: string,
): void {
  for (const selection of SELECTIONS) {
    for (const lang of LANGS) {
      const response: CorpusUtterance["response"] = {
        outcome: "clarify",
        reason: selection === "none" ? "needs_selection" : reason,
      };
      emit(bag, template, lang, text[lang], selection, response, note);
    }
  }
}

/**
 * @param lang - Sentence language
 * @param noun - Object phrase, including its article
 * @param frame - Which paraphrase to use
 * @returns An unsized add sentence
 */
function addSentence(lang: CorpusLang, noun: string, frame: number): string {
  const lines: Record<CorpusLang, readonly ((phrase: string) => string)[]> = {
    en: [
      (phrase) => `please place ${phrase} in the drawing`,
      (phrase) => `I would like ${phrase} here`,
      (phrase) => `can you put ${phrase} down`,
    ],
    pt: [
      (phrase) => `por favor coloca ${phrase} no desenho`,
      (phrase) => `eu quero ${phrase} aqui`,
      (phrase) => `pode pôr ${phrase}`,
    ],
    es: [
      (phrase) => `por favor pon ${phrase} en el plano`,
      (phrase) => `quisiera ${phrase} aquí`,
      (phrase) => `puedes poner ${phrase}`,
    ],
  };
  return lines[lang][frame](noun);
}

/**
 * Unsized adds on every selection. A host note does not change the label.
 * @param bag - Rows collected so far
 * @param thing - Object to add
 */
function unsizedAdds(bag: Bag, thing: Thing): void {
  for (let frame = 0; frame < 3; frame += 1) {
    for (const selection of SELECTIONS) {
      const allowed = mayAddObject(selection, thing.type);
      for (const lang of LANGS) {
        const response: CorpusUtterance["response"] = allowed
          ? {
              outcome: "execute",
              command: addCommand(thing.type, thing.name[lang], null, null),
            }
          : { outcome: "clarify", reason: "incompatible" };
        emit(
          bag,
          allowed ? "rule-add-allowed" : "rule-add-forbidden",
          lang,
          addSentence(lang, thing.phrase[lang], frame),
          selection,
          response,
          "host 1000x1000 No request size. The host alone does not reject the add.",
        );
      }
    }
  }
}

/**
 * @param lang - Sentence language
 * @param noun - Object phrase, including its article
 * @param request - Requested size text
 * @param host - Host size text
 * @param box - What the sentence calls the host
 * @returns A sentence with the request before inside/dentro and the host after
 */
function sizeSentence(
  lang: CorpusLang,
  noun: string,
  request: string,
  host: string,
  box: BoxKind,
): string {
  if (lang === "en") {
    const place =
      box === "room"
        ? `inside a ${host} room`
        : box === "terrain"
          ? `inside a ${host} terrain`
          : box === "wall"
            ? `inside a ${host} wall`
            : `inside this ${host} sofa`;
    return `add ${noun} that measures ${request} ${place}`;
  }
  if (lang === "pt") {
    const place =
      box === "room"
        ? `dentro de uma sala de ${host}`
        : box === "terrain"
          ? `dentro de um terreno de ${host}`
          : box === "wall"
            ? `dentro de uma parede de ${host}`
            : `dentro deste sofá de ${host}`;
    return `adiciona ${noun} que mede ${request} ${place}`;
  }
  const place =
    box === "room"
      ? `dentro de una sala de ${host}`
      : box === "terrain"
        ? `dentro de un terreno de ${host}`
        : box === "wall"
          ? `dentro de una pared de ${host}`
          : `dentro de este sofá de ${host}`;
  return `añade ${noun} que mide ${request} ${place}`;
}

/**
 * Sized adds. A forbidden type wins over a size that would otherwise fit or overflow.
 * @param bag - Rows collected so far
 * @param item - Request, host, and the selections that see this sentence
 */
function sizedAdd(bag: Bag, item: SizeCase): void {
  for (const selection of item.selections) {
    const allowed = mayAddObject(selection, item.thing.type);
    const fits = requestFits(item.request, item.host);
    for (const lang of LANGS) {
      const text = sizeSentence(
        lang,
        item.thing.phrase[lang],
        formatPair(item.request[0], item.request[1], lang),
        formatPair(item.host[0], item.host[1], lang),
        item.box,
      );
      let response: CorpusUtterance["response"];
      let template: string;
      let note: string;
      if (!allowed) {
        response = { outcome: "clarify", reason: "incompatible" };
        template = "rule-size-forbidden";
        note = "The selection cannot take this object.";
      } else if (!fits) {
        response = { outcome: "clarify", reason: "does_not_fit" };
        template = "rule-size-overflow";
        note = "One side is larger than the host.";
      } else {
        response = {
          outcome: "execute",
          command: addCommand(
            item.thing.type,
            item.thing.name[lang],
            item.request[0],
            item.request[1],
          ),
        };
        template = "rule-size-fits";
        note = "Both sides are within the host.";
      }
      emit(bag, template, lang, text, selection, response, note);
    }
  }
}

/**
 * @param thing - Object to add
 * @param host - Host width and depth in centimetres
 * @param box - What the sentence calls the host
 * @param selections - Selections that share the sentence
 * @param requests - Request sizes in centimetres
 * @returns One case per request
 */
function sizeCases(
  thing: Thing,
  host: readonly [number, number],
  box: BoxKind,
  selections: readonly CorpusSelection[],
  requests: readonly (readonly [number, number])[],
): SizeCase[] {
  return requests.map((request) => ({ thing, request, host, box, selections }));
}

/**
 * A floor phrase on every selection.
 * @param bag - Rows collected so far
 * @param template - Family id
 * @param text - Sentence in each language
 * @param explicitNewStory - The sentence says this is a new story
 */
function floorPhrase(
  bag: Bag,
  template: string,
  text: Record<CorpusLang, string>,
  explicitNewStory: boolean,
): void {
  const note = explicitNewStory
    ? "explicit new story"
    : "The sentence names a floor and does not say it is a new story.";
  for (const selection of SELECTIONS) {
    const decision = floorDecision(selection, explicitNewStory);
    for (const lang of LANGS) {
      const response: CorpusUtterance["response"] =
        decision === "execute"
          ? { outcome: "execute", command: { action: "addFloor" } }
          : decision === "ambiguous"
            ? { outcome: "clarify", reason: "ambiguous" }
            : { outcome: "clarify", reason: "incompatible" };
      emit(bag, template, lang, text[lang], selection, response, note);
    }
  }
}

/**
 * Floor delete and floor rename ignore the selection.
 * @param bag - Rows collected so far
 * @param template - Family id
 * @param text - Sentence in each language
 * @param commandFor - Floor command in the sentence language
 * @param note - Why the row exists
 */
function floorEdit(
  bag: Bag,
  template: string,
  text: Record<CorpusLang, string>,
  commandFor: (lang: CorpusLang) => EditorCommand,
  note: string,
): void {
  for (const selection of SELECTIONS) {
    for (const lang of LANGS) {
      emit(
        bag,
        template,
        lang,
        text[lang],
        selection,
        { outcome: "execute", command: commandFor(lang) },
        note,
      );
    }
  }
}

/**
 * The same refusal on every selection, so a selected room does not turn it into an add.
 * @param bag - Rows collected so far
 * @param template - Family id
 * @param text - Sentence in each language
 * @param reason - Refusal reason
 */
function refuseAll(
  bag: Bag,
  template: string,
  text: Record<CorpusLang, string>,
  reason: RefuseReason,
): void {
  for (const selection of SELECTIONS) {
    for (const lang of LANGS) {
      emit(bag, template, lang, text[lang], selection, { outcome: "refuse", reason }, "Outside the command list.");
    }
  }
}

/**
 * Feet ask first when furniture can be added. A forbidden selection rejects the pair.
 * @param bag - Rows collected so far
 * @param template - Family id
 * @param text - Sentence in each language
 * @param name - Catalog name in each language
 * @param widthFt - Width in feet
 * @param heightFt - Depth in feet
 */
function feetPhrase(
  bag: Bag,
  template: string,
  text: Record<CorpusLang, string>,
  name: Record<CorpusLang, string>,
  widthFt: number,
  heightFt: number,
): void {
  for (const selection of SELECTIONS) {
    const allowed = mayAddObject(selection, "furniture");
    for (const lang of LANGS) {
      const response: CorpusUtterance["response"] = allowed
        ? {
            outcome: "suggest",
            reason: "unit_conversion",
            command: addCommand("furniture", name[lang], feetToCm(widthFt), feetToCm(heightFt)),
          }
        : { outcome: "clarify", reason: "incompatible" };
      emit(
        bag,
        allowed ? template : "rule-feet-forbidden",
        lang,
        text[lang],
        selection,
        response,
        "Feet are stored as centimetres and applied only after a yes.",
      );
    }
  }
}

/**
 * A short sofa typo asks first when furniture can be added.
 * @param bag - Rows collected so far
 */
function sofaTypo(bag: Bag): void {
  const text: Record<CorpusLang, string> = {
    en: "add a sfa here",
    pt: "adiciona um sfa aqui",
    es: "añade un sfa aquí",
  };
  for (const selection of SELECTIONS) {
    const allowed = mayAddObject(selection, "furniture");
    for (const lang of LANGS) {
      const response: CorpusUtterance["response"] = allowed
        ? {
            outcome: "suggest",
            reason: "typo",
            command: addCommand("furniture", SOFA_NAME[lang], null, null),
          }
        : { outcome: "clarify", reason: "incompatible" };
      emit(
        bag,
        allowed ? "rule-typo-sofa" : "rule-typo-forbidden",
        lang,
        text[lang],
        selection,
        response,
        "The wording is one letter off a sofa.",
      );
    }
  }
}

/**
 * An add that names no catalog type. Add does not need a selection, so the missing piece is the object.
 * @param bag - Rows collected so far
 */
function unnamedAdds(bag: Bag): void {
  const lines: Record<CorpusLang, string>[] = [
    {
      en: "please add one here",
      pt: "por favor adiciona um aqui",
      es: "por favor añade uno aquí",
    },
    {
      en: "put something in the plan",
      pt: "põe alguma coisa na planta",
      es: "pon algo en el plano",
    },
    {
      en: "I need an object of 2 m by 1 m",
      pt: "preciso de um objeto de 2 m por 1 m",
      es: "necesito un objeto de 2 m por 1 m",
    },
  ];
  for (const text of lines) {
    for (const selection of SELECTIONS) {
      for (const lang of LANGS) {
        emit(
          bag,
          "rule-needs-object",
          lang,
          text[lang],
          selection,
          { outcome: "clarify", reason: "needs_object" },
          "The sentence does not name a catalog object.",
        );
      }
    }
  }
}

/**
 * Extra labeled sentences for the selection, size, floor, and refusal rules.
 * @returns Rule paraphrases in English, Portuguese, and Spanish
 */
export function ruleUtterances(): CorpusUtterance[] {
  const bag: Bag = { rows: [], seen: new Set() };

  selectedCommand(
    bag,
    "rule-resize-pair",
    {
      en: "make the chosen object 2 m by 1.5 m",
      pt: "ajusta o objeto escolhido para 2 m por 1,5 m",
      es: "ajusta el objeto elegido a 2 m por 1,5 m",
    },
    () => ({ action: "resize", widthCm: 200, heightCm: 150 }),
    "Resize needs a selection and both sides.",
  );
  selectedCommand(
    bag,
    "rule-resize-pair",
    {
      en: "resize the selected piece to 3 m by 2 m",
      pt: "redimensiona a peça selecionada para 3 m por 2 m",
      es: "redimensiona la pieza seleccionada a 3 m por 2 m",
    },
    () => ({ action: "resize", widthCm: 300, heightCm: 200 }),
    "Resize needs a selection and both sides.",
  );
  selectedCommand(
    bag,
    "rule-resize-pair",
    {
      en: "change the selection to 1.2 m by 80 cm",
      pt: "muda a seleção para 1,2 m por 80 cm",
      es: "cambia la selección a 1,2 m por 80 cm",
    },
    () => ({ action: "resize", widthCm: 120, heightCm: 80 }),
    "Resize needs a selection and both sides.",
  );
  selectedCommand(
    bag,
    "rule-resize-side",
    {
      en: "set the chosen object to 4 m wide",
      pt: "define o objeto escolhido com 4 m de largura",
      es: "deja el objeto elegido a 4 m de ancho",
    },
    () => ({ action: "resize", widthCm: 400, heightCm: null }),
    "One side is enough for a resize. The parser may still miss a single side.",
  );
  selectedCommand(
    bag,
    "rule-resize-side",
    {
      en: "make the selection 90 cm deep",
      pt: "deixa a seleção com 90 cm de profundidade",
      es: "deja la selección a 90 cm de fondo",
    },
    () => ({ action: "resize", widthCm: null, heightCm: 90 }),
    "One side is enough for a resize. The parser may still miss a single side.",
  );
  selectedCommand(
    bag,
    "rule-rotate",
    {
      en: "turn the chosen object 45 degrees clockwise",
      pt: "gira o objeto escolhido 45 graus no sentido horário",
      es: "gira el objeto elegido 45 grados en sentido horario",
    },
    () => ({ action: "rotate", degrees: 45 }),
    "A positive angle is clockwise.",
  );
  selectedCommand(
    bag,
    "rule-rotate",
    {
      en: "rotate the selection by 180 degrees",
      pt: "roda a seleção em 180 graus",
      es: "rota la selección 180 grados",
    },
    () => ({ action: "rotate", degrees: 180 }),
    "A positive angle is clockwise.",
  );
  selectedCommand(
    bag,
    "rule-rotate-left",
    {
      en: "turn the chosen object 90 degrees to the left",
      pt: "gira o objeto escolhido 90 graus para a esquerda",
      es: "gira el objeto elegido 90 grados a la izquierda",
    },
    () => ({ action: "rotate", degrees: -90 }),
    "A left turn is a negative clockwise delta.",
  );
  selectedCommand(
    bag,
    "rule-rotate-left",
    {
      en: "rotate the selection 15 degrees counter-clockwise",
      pt: "roda a seleção 15 graus no sentido anti-horário",
      es: "rota la selección 15 grados en sentido antihorario",
    },
    () => ({ action: "rotate", degrees: -15 }),
    "A left turn is a negative clockwise delta.",
  );
  selectedCommand(
    bag,
    "rule-delete",
    {
      en: "please remove the chosen object",
      pt: "por favor remove o objeto escolhido",
      es: "por favor quita el objeto elegido",
    },
    () => ({ action: "delete" }),
    "Delete removes the selection.",
  );
  selectedCommand(
    bag,
    "rule-delete",
    {
      en: "erase the selected piece from the plan",
      pt: "apaga a peça selecionada da planta",
      es: "borra la pieza seleccionada del plano",
    },
    () => ({ action: "delete" }),
    "Delete removes the selection.",
  );
  selectedCommand(
    bag,
    "rule-delete",
    {
      en: "I want the current selection gone",
      pt: "quero a seleção atual removida",
      es: "quiero quitar la selección actual",
    },
    () => ({ action: "delete" }),
    "Delete removes the selection.",
  );
  selectedCommand(
    bag,
    "rule-duplicate",
    {
      en: "please copy the chosen object",
      pt: "por favor copia o objeto escolhido",
      es: "por favor copia el objeto elegido",
    },
    () => ({ action: "duplicate" }),
    "Duplicate copies the selection.",
  );
  selectedCommand(
    bag,
    "rule-duplicate",
    {
      en: "make another of the selected piece",
      pt: "faz outra da peça selecionada",
      es: "haz otra de la pieza seleccionada",
    },
    () => ({ action: "duplicate" }),
    "Duplicate copies the selection.",
  );
  selectedCommand(
    bag,
    "rule-duplicate",
    {
      en: "clone the current selection",
      pt: "clona a seleção atual",
      es: "clona la selección actual",
    },
    () => ({ action: "duplicate" }),
    "Duplicate copies the selection.",
  );
  selectedCommand(
    bag,
    "rule-rename",
    {
      en: "please rename the chosen object to Guest",
      pt: "por favor renomeia o objeto escolhido para Hóspede",
      es: "por favor renombra el objeto elegido a Invitado",
    },
    (lang) => ({
      action: "rename",
      name: lang === "en" ? "Guest" : lang === "pt" ? "Hóspede" : "Invitado",
    }),
    "Rename needs a selection and a new name.",
  );
  selectedCommand(
    bag,
    "rule-rename",
    {
      en: "call the selected piece Nook",
      pt: "chama a peça selecionada de Recanto",
      es: "llama a la pieza seleccionada Rincón",
    },
    (lang) => ({
      action: "rename",
      name: lang === "en" ? "Nook" : lang === "pt" ? "Recanto" : "Rincón",
    }),
    "Rename needs a selection and a new name.",
  );
  missingPiece(
    bag,
    "rule-rename-missing",
    {
      en: "rename the chosen object",
      pt: "renomeia o objeto escolhido",
      es: "renombra el objeto elegido",
    },
    "needs_object",
    "A selected object with no new name asks for the name.",
  );
  missingPiece(
    bag,
    "rule-rename-missing",
    {
      en: "please give the selected piece a new name",
      pt: "por favor dá um nome novo à peça selecionada",
      es: "por favor dale un nombre nuevo a la pieza seleccionada",
    },
    "needs_object",
    "A selected object with no new name asks for the name.",
  );
  missingPiece(
    bag,
    "rule-needs-size",
    {
      en: "make the chosen object bigger",
      pt: "aumenta o objeto escolhido",
      es: "agranda el objeto elegido",
    },
    "needs_size",
    "A resize with no measurement asks for the size.",
  );
  missingPiece(
    bag,
    "rule-needs-size",
    {
      en: "please resize the selection",
      pt: "por favor redimensiona a seleção",
      es: "por favor redimensiona la selección",
    },
    "needs_size",
    "A resize with no measurement asks for the size.",
  );
  missingPiece(
    bag,
    "rule-needs-angle",
    {
      en: "rotate the chosen object a little",
      pt: "roda o objeto escolhido um pouco",
      es: "rota el objeto elegido un poco",
    },
    "needs_angle",
    "A rotation with no angle asks for the angle.",
  );
  missingPiece(
    bag,
    "rule-needs-angle",
    {
      en: "please turn the selection",
      pt: "por favor gira a seleção",
      es: "por favor gira la selección",
    },
    "needs_angle",
    "A rotation with no angle asks for the angle.",
  );

  for (const thing of [BED, DOOR, WINDOW, WALL, TERRAIN, BEDROOM]) {
    unsizedAdds(bag, thing);
  }
  unnamedAdds(bag);

  const roomHost = [1000, 800] as const;
  const roomRequests = [
    [400, 300],
    [1000, 800],
    [1200, 300],
    [400, 900],
  ] as const;
  const roomSelections = ["room", "none"] as const;
  for (const thing of [BED, DOOR, WINDOW, WALL]) {
    for (const item of sizeCases(thing, roomHost, "room", roomSelections, roomRequests)) {
      sizedAdd(bag, item);
    }
  }
  for (const item of sizeCases(BEDROOM, roomHost, "room", roomSelections, roomRequests)) {
    sizedAdd(bag, item);
  }
  sizedAdd(bag, {
    thing: BED,
    request: [500, 300],
    host: [400, 300],
    box: "room",
    selections: roomSelections,
  });

  const terrainHost = [2000, 1500] as const;
  const terrainRequests = [
    [400, 300],
    [3000, 3000],
  ] as const;
  for (const item of sizeCases(BED, terrainHost, "terrain", ["terrain", "none"], terrainRequests)) {
    sizedAdd(bag, item);
  }
  for (const item of sizeCases(BEDROOM, terrainHost, "terrain", ["terrain", "none", "room"], terrainRequests)) {
    sizedAdd(bag, item);
  }

  const wallHost = [400, 30] as const;
  const wallRequests = [
    [90, 20],
    [400, 30],
    [500, 20],
    [90, 50],
  ] as const;
  for (const thing of [DOOR, WINDOW]) {
    for (const item of sizeCases(thing, wallHost, "wall", ["wall", "none"], wallRequests)) {
      sizedAdd(bag, item);
    }
  }

  const pieceHost = [200, 100] as const;
  const pieceRequests = [
    [100, 50],
    [200, 100],
    [300, 50],
    [100, 200],
  ] as const;
  for (const item of sizeCases(BED, pieceHost, "sofa", ["furniture", "none"], pieceRequests)) {
    sizedAdd(bag, item);
  }

  floorPhrase(
    bag,
    "rule-floor-ask",
    {
      en: "please add another level",
      pt: "por favor adiciona mais um nível",
      es: "por favor añade otro nivel",
    },
    false,
  );
  floorPhrase(
    bag,
    "rule-floor-ask",
    {
      en: "I need one more building floor",
      pt: "preciso de mais um andar do prédio",
      es: "necesito un piso más del edificio",
    },
    false,
  );
  floorPhrase(
    bag,
    "rule-floor-ask",
    {
      en: "can you insert an extra floor",
      pt: "pode inserir um piso extra",
      es: "puedes insertar un piso extra",
    },
    false,
  );
  floorPhrase(
    bag,
    "rule-floor-new-story",
    {
      en: "please add a new story on top",
      pt: "por favor adiciona um novo andar em cima",
      es: "por favor añade una planta nueva arriba",
    },
    true,
  );
  floorPhrase(
    bag,
    "rule-floor-new-story",
    {
      en: "this place needs a new building story",
      pt: "este lugar precisa de um novo andar",
      es: "este lugar necesita una planta nueva",
    },
    true,
  );
  floorPhrase(
    bag,
    "rule-floor-new-story",
    {
      en: "create a new story above the plan",
      pt: "cria um novo andar acima da planta",
      es: "crea una planta nueva encima del plano",
    },
    true,
  );
  floorEdit(
    bag,
    "rule-floor-delete",
    {
      en: "please remove the current story",
      pt: "por favor remove o andar atual",
      es: "por favor quita la planta actual",
    },
    () => ({ action: "deleteFloor" }),
    "Deleting the story ignores the selection.",
  );
  floorEdit(
    bag,
    "rule-floor-delete",
    {
      en: "erase this building floor",
      pt: "apaga este andar do prédio",
      es: "borra este piso del edificio",
    },
    () => ({ action: "deleteFloor" }),
    "Deleting the story ignores the selection.",
  );
  floorEdit(
    bag,
    "rule-floor-rename",
    {
      en: "please call the current floor Lower level",
      pt: "por favor chama o andar atual de Pavimento inferior",
      es: "por favor llama al piso actual Planta inferior",
    },
    (lang) => ({
      action: "renameFloor",
      name: lang === "en" ? "Lower level" : lang === "pt" ? "Pavimento inferior" : "Planta inferior",
    }),
    "Renaming the story ignores the selection.",
  );
  floorEdit(
    bag,
    "rule-floor-rename",
    {
      en: "I want the current story called Mezzanine",
      pt: "quero o andar atual chamado Mezanino",
      es: "quiero la planta actual llamada Entresuelo",
    },
    (lang) => ({
      action: "renameFloor",
      name: lang === "en" ? "Mezzanine" : lang === "pt" ? "Mezanino" : "Entresuelo",
    }),
    "Renaming the story ignores the selection.",
  );

  const unsupported: Record<CorpusLang, string>[] = [
    {
      en: "please add a staircase beside this",
      pt: "por favor adiciona uma escada ao lado disto",
      es: "por favor añade una escalera al lado de esto",
    },
    {
      en: "please add an elevator beside this",
      pt: "por favor adiciona um elevador ao lado disto",
      es: "por favor añade un ascensor al lado de esto",
    },
    {
      en: "please add a ramp beside this",
      pt: "por favor adiciona uma rampa ao lado disto",
      es: "por favor añade una rampa al lado de esto",
    },
    {
      en: "please draw a curved wall here",
      pt: "por favor desenha uma parede curva aqui",
      es: "por favor dibuja una pared curva aquí",
    },
    {
      en: "please make an L-shaped room here",
      pt: "por favor faz um cômodo em L aqui",
      es: "por favor haz una habitación en L aquí",
    },
    {
      en: "please add an outlet on this wall",
      pt: "por favor adiciona uma tomada nesta parede",
      es: "por favor añade un enchufe en esta pared",
    },
    {
      en: "please draw the pipes for this room",
      pt: "por favor desenha os canos deste cômodo",
      es: "por favor dibuja las tuberías de esta habitación",
    },
    {
      en: "please paint this wall blue",
      pt: "por favor pinta esta parede de azul",
      es: "por favor pinta esta pared de azul",
    },
    {
      en: "please tell me what this plan costs",
      pt: "por favor diz quanto esta planta custa",
      es: "por favor dime cuánto cuesta este plano",
    },
    {
      en: "please zoom in on the plan",
      pt: "por favor aproxima o desenho",
      es: "por favor acerca el plano",
    },
    {
      en: "please undo the last edit",
      pt: "por favor desfaz a última edição",
      es: "por favor deshaz la última edición",
    },
    {
      en: "please redo that edit",
      pt: "por favor refaz essa edição",
      es: "por favor rehaz esa edición",
    },
    {
      en: "please export this plan to pdf",
      pt: "por favor exporta esta planta para pdf",
      es: "por favor exporta este plano a pdf",
    },
    {
      en: "please move this sofa to the right",
      pt: "por favor move este sofá para a direita",
      es: "por favor mueve este sofá a la derecha",
    },
    {
      en: "please group these as Kitchen",
      pt: "por favor agrupa estes como Cozinha",
      es: "por favor agrupa estos como Cocina",
    },
  ];
  for (const text of unsupported) {
    refuseAll(bag, "rule-unsupported", text, "unsupported");
  }
  const outside: Record<CorpusLang, string>[] = [
    {
      en: "good morning there",
      pt: "bom dia por aqui",
      es: "buenos días por aquí",
    },
    {
      en: "please draw me a unicorn",
      pt: "por favor desenha um unicórnio",
      es: "por favor dibújame un unicornio",
    },
    {
      en: "thanks, that is all",
      pt: "obrigado, é só isso",
      es: "gracias, eso es todo",
    },
    {
      en: "what is the weather today",
      pt: "como está o tempo hoje",
      es: "qué tiempo hace hoy",
    },
  ];
  for (const text of outside) {
    refuseAll(bag, "rule-outside", text, "out_of_domain");
  }
  refuseAll(
    bag,
    "rule-help",
    {
      en: "list what you can change",
      pt: "lista o que você pode alterar",
      es: "lista lo que puedes cambiar",
    },
    "help",
  );
  refuseAll(
    bag,
    "rule-help",
    {
      en: "show me the supported edits",
      pt: "mostra as edições suportadas",
      es: "muéstrame las ediciones admitidas",
    },
    "help",
  );

  feetPhrase(
    bag,
    "rule-feet",
    {
      en: "please place a bed 6 feet by 4 feet",
      pt: "por favor coloca uma cama de 6 pés por 4 pés",
      es: "por favor pon una cama de 6 pies por 4 pies",
    },
    BED.name,
    6,
    4,
  );
  feetPhrase(
    bag,
    "rule-feet",
    {
      en: "please place a desk 5 feet by 3 feet",
      pt: "por favor coloca uma escrivaninha de 5 pés por 3 pés",
      es: "por favor pon un escritorio de 5 pies por 3 pies",
    },
    DESK_NAME,
    5,
    3,
  );
  sofaTypo(bag);

  return bag.rows;
}
