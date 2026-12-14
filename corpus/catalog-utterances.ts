/**
 * Clean commands: correct grammar, plus the same command with no size.
 * Sizes are centimetres. A null size means the catalog default.
 */

import type { ObjectType } from "@fp/types";
import type { CorpusLang, CorpusUtterance, EditorCommand } from "./types";

interface AddSpec {
  template: string;
  type: ObjectType;
  name: Record<CorpusLang, string>;
  widthCm: number | null;
  heightCm: number | null;
  sized: Record<CorpusLang, readonly string[]>;
  plain: Record<CorpusLang, readonly string[]>;
}

interface LineSpec {
  template: string;
  selection: CorpusUtterance["selection"];
  command: EditorCommand;
  text: Record<CorpusLang, readonly string[]>;
  note?: string;
}

const LANGS: readonly CorpusLang[] = ["en", "pt", "es"];

/**
 * @param spec - Object, display name, and sentences in each language
 * @returns Execute rows for sized and unsized phrasings
 */
function addObjects(spec: AddSpec): CorpusUtterance[] {
  const rows: CorpusUtterance[] = [];
  for (const lang of LANGS) {
    const sized: EditorCommand = {
      action: "addObject",
      type: spec.type,
      name: spec.name[lang],
      widthCm: spec.widthCm,
      heightCm: spec.heightCm,
    };
    const plain: EditorCommand = {
      action: "addObject",
      type: spec.type,
      name: spec.name[lang],
      widthCm: null,
      heightCm: null,
    };
    for (const text of spec.sized[lang]) {
      rows.push({
        template: spec.template,
        lang,
        text,
        selection: "none",
        pattern: "exact",
        response: { outcome: "execute", command: sized },
      });
    }
    for (const text of spec.plain[lang]) {
      rows.push({
        template: `${spec.template}-default`,
        lang,
        text,
        selection: "none",
        pattern: "exact",
        response: { outcome: "execute", command: plain },
        note: "No size in the sentence. The editor uses the catalog default.",
      });
    }
  }
  return rows;
}

/**
 * @param spec - Shared command and one or more sentences per language
 * @returns Execute rows
 */
function lines(spec: LineSpec): CorpusUtterance[] {
  const rows: CorpusUtterance[] = [];
  for (const lang of LANGS) {
    for (const text of spec.text[lang]) {
      rows.push({
        template: spec.template,
        lang,
        text,
        selection: spec.selection,
        pattern: "exact",
        response: { outcome: "execute", command: spec.command },
        note: spec.note,
      });
    }
  }
  return rows;
}

/** Happy-path commands in English, Portuguese, and Spanish. */
export function catalogUtterances(): CorpusUtterance[] {
  const added: CorpusUtterance[] = [
    ...addObjects({
      template: "add-sofa",
      type: "furniture",
      name: { en: "Sofa", pt: "Sofá", es: "Sofá" },
      widthCm: 240,
      heightCm: 90,
      sized: {
        en: [
          "add a sofa that is 2.4 m by 90 cm",
          "place a sofa, 2.4 m by 90 cm",
          "I need a sofa 2.4 m by 90 cm",
          "can you add a sofa 2.4 m by 90 cm",
        ],
        pt: [
          "adiciona um sofá de 2,4 m por 90 cm",
          "coloca um sofá de 2,4 m por 90 cm",
          "quero um sofá de 2,4 m por 90 cm",
          "pode adicionar um sofá de 2,4 m por 90 cm",
        ],
        es: [
          "añade un sofá de 2,4 m por 90 cm",
          "agrega un sofá de 2,4 m por 90 cm",
          "necesito un sofá de 2,4 m por 90 cm",
          "puedes agregar un sofá de 2,4 m por 90 cm",
        ],
      },
      plain: {
        en: ["add a sofa", "place a sofa"],
        pt: ["adiciona um sofá", "coloca um sofá"],
        es: ["añade un sofá", "pon un sofá"],
      },
    }),
    ...addObjects({
      template: "add-bed",
      type: "furniture",
      name: { en: "Bed", pt: "Cama", es: "Cama" },
      widthCm: 200,
      heightCm: 140,
      sized: {
        en: [
          "add a bed that is 2 m by 1.4 m",
          "place a bed, 2 m by 1.4 m",
          "I need a bed 2 m by 1.4 m",
        ],
        pt: [
          "adiciona uma cama de 2 m por 1,4 m",
          "coloca uma cama de 2 m por 1,4 m",
          "quero uma cama de 2 m por 1,4 m",
        ],
        es: [
          "añade una cama de 2 m por 1,4 m",
          "agrega una cama de 2 m por 1,4 m",
          "necesito una cama de 2 m por 1,4 m",
        ],
      },
      plain: {
        en: ["add a bed"],
        pt: ["adiciona uma cama"],
        es: ["añade una cama"],
      },
    }),
    ...addObjects({
      template: "add-table",
      type: "furniture",
      name: { en: "Table", pt: "Mesa", es: "Mesa" },
      widthCm: 160,
      heightCm: 90,
      sized: {
        en: ["add a table that is 1.6 m by 90 cm", "I need a table 1.6 m by 90 cm"],
        pt: ["adiciona uma mesa de 1,6 m por 90 cm", "quero uma mesa de 1,6 m por 90 cm"],
        es: ["añade una mesa de 1,6 m por 90 cm", "necesito una mesa de 1,6 m por 90 cm"],
      },
      plain: {
        en: ["add a table"],
        pt: ["adiciona uma mesa"],
        es: ["añade una mesa"],
      },
    }),
    ...addObjects({
      template: "add-desk",
      type: "furniture",
      name: { en: "Desk", pt: "Escrivaninha", es: "Escritorio" },
      widthCm: 120,
      heightCm: 60,
      sized: {
        en: ["add a desk that is 120 cm by 60 cm"],
        pt: ["adiciona uma escrivaninha de 120 cm por 60 cm"],
        es: ["añade un escritorio de 120 cm por 60 cm"],
      },
      plain: {
        en: ["add a desk"],
        pt: ["adiciona uma escrivaninha"],
        es: ["añade un escritorio"],
      },
    }),
    ...addObjects({
      template: "add-chair",
      type: "furniture",
      name: { en: "Chair", pt: "Cadeira", es: "Silla" },
      widthCm: 50,
      heightCm: 50,
      sized: {
        en: ["add a chair that is 50 cm by 50 cm"],
        pt: ["adiciona uma cadeira de 50 cm por 50 cm"],
        es: ["añade una silla de 50 cm por 50 cm"],
      },
      plain: {
        en: ["add a chair"],
        pt: ["adiciona uma cadeira"],
        es: ["añade una silla"],
      },
    }),
    ...addObjects({
      template: "add-wardrobe",
      type: "furniture",
      name: { en: "Wardrobe", pt: "Guarda-roupa", es: "Armario" },
      widthCm: 180,
      heightCm: 60,
      sized: {
        en: ["add a wardrobe that is 1.8 m by 60 cm"],
        pt: ["adiciona um guarda-roupa de 1,8 m por 60 cm"],
        es: ["añade un armario de 1,8 m por 60 cm"],
      },
      plain: {
        en: ["add a wardrobe"],
        pt: ["adiciona um guarda-roupa"],
        es: ["añade un armario"],
      },
    }),
    ...addObjects({
      template: "add-fridge",
      type: "furniture",
      name: { en: "Fridge", pt: "Geladeira", es: "Refrigerador" },
      widthCm: 70,
      heightCm: 70,
      sized: {
        en: ["add a fridge that is 70 cm by 70 cm"],
        pt: ["adiciona uma geladeira de 70 cm por 70 cm"],
        es: ["añade un refrigerador de 70 cm por 70 cm"],
      },
      plain: {
        en: ["add a fridge"],
        pt: ["adiciona uma geladeira"],
        es: ["añade un refrigerador"],
      },
    }),
    ...addObjects({
      template: "add-bedroom",
      type: "room",
      name: { en: "Bedroom", pt: "Quarto", es: "Habitación" },
      widthCm: 400,
      heightCm: 300,
      sized: {
        en: [
          "add a bedroom that is 4 m by 3 m",
          "create a bedroom 4 m by 3 m",
        ],
        pt: [
          "adiciona um quarto de 4 m por 3 m",
          "cria um quarto de 4 m por 3 m",
        ],
        es: [
          "añade una habitación de 4 m por 3 m",
          "crea una habitación de 4 m por 3 m",
        ],
      },
      plain: {
        en: ["add a bedroom", "create a bedroom"],
        pt: ["adiciona um quarto", "cria um quarto"],
        es: ["añade una habitación", "crea una habitación"],
      },
    }),
    ...addObjects({
      template: "add-kitchen",
      type: "room",
      name: { en: "Kitchen", pt: "Cozinha", es: "Cocina" },
      widthCm: 360,
      heightCm: 280,
      sized: {
        en: ["add a kitchen that is 3.6 m by 2.8 m"],
        pt: ["adiciona uma cozinha de 3,6 m por 2,8 m"],
        es: ["añade una cocina de 3,6 m por 2,8 m"],
      },
      plain: {
        en: ["add a kitchen"],
        pt: ["adiciona uma cozinha"],
        es: ["añade una cocina"],
      },
    }),
    ...addObjects({
      template: "add-bathroom",
      type: "room",
      name: { en: "Bathroom", pt: "Banheiro", es: "Baño" },
      widthCm: 250,
      heightCm: 180,
      sized: {
        en: ["add a bathroom that is 2.5 m by 1.8 m"],
        pt: ["adiciona um banheiro de 2,5 m por 1,8 m"],
        es: ["añade un baño de 2,5 m por 1,8 m"],
      },
      plain: {
        en: ["add a bathroom"],
        pt: ["adiciona um banheiro"],
        es: ["añade un baño"],
      },
    }),
    ...addObjects({
      template: "add-living",
      type: "room",
      name: { en: "Living room", pt: "Sala", es: "Sala" },
      widthCm: 500,
      heightCm: 400,
      sized: {
        en: ["add a living room that is 5 m by 4 m"],
        pt: ["adiciona uma sala de 5 m por 4 m"],
        es: ["añade una sala de 5 m por 4 m"],
      },
      plain: {
        en: ["add a living room"],
        pt: ["adiciona uma sala"],
        es: ["añade una sala"],
      },
    }),
    ...addObjects({
      template: "add-window",
      type: "window",
      name: { en: "Window", pt: "Janela", es: "Ventana" },
      widthCm: 120,
      heightCm: null,
      sized: {
        en: ["add a window 1.2 m wide", "add a 1.2 m window"],
        pt: ["adiciona uma janela de 1,2 m de largura", "adiciona uma janela de 1,2 m"],
        es: ["añade una ventana de 1,2 m de ancho", "añade una ventana de 1,2 m"],
      },
      plain: {
        en: ["add a window"],
        pt: ["adiciona uma janela"],
        es: ["añade una ventana"],
      },
    }),
    ...addObjects({
      template: "add-door",
      type: "door",
      name: { en: "Door", pt: "Porta", es: "Puerta" },
      widthCm: 90,
      heightCm: null,
      sized: {
        en: ["add a door 90 cm wide", "add a 90 cm door"],
        pt: ["adiciona uma porta de 90 cm de largura", "adiciona uma porta de 90 cm"],
        es: ["añade una puerta de 90 cm de ancho", "añade una puerta de 90 cm"],
      },
      plain: {
        en: ["add a door"],
        pt: ["adiciona uma porta"],
        es: ["añade una puerta"],
      },
    }),
    ...addObjects({
      template: "add-wall",
      type: "wall",
      name: { en: "Wall", pt: "Parede", es: "Pared" },
      widthCm: 400,
      heightCm: null,
      sized: {
        en: ["add a wall 4 m long", "draw a wall 4 m long"],
        pt: ["adiciona uma parede de 4 m de comprimento", "desenha uma parede de 4 m"],
        es: ["añade una pared de 4 m de largo", "dibuja una pared de 4 m"],
      },
      plain: {
        en: ["add a wall"],
        pt: ["adiciona uma parede"],
        es: ["añade una pared"],
      },
    }),
    ...addObjects({
      template: "add-terrain",
      type: "terrain",
      name: { en: "Terrain", pt: "Terreno", es: "Terreno" },
      widthCm: 2000,
      heightCm: 1500,
      sized: {
        en: ["draw a terrain 20 m by 15 m", "add a plot 20 m by 15 m"],
        pt: ["desenha um terreno de 20 m por 15 m", "adiciona um terreno de 20 m por 15 m"],
        es: ["dibuja un terreno de 20 m por 15 m", "añade un terreno de 20 m por 15 m"],
      },
      plain: {
        en: ["add a terrain"],
        pt: ["adiciona um terreno"],
        es: ["añade un terreno"],
      },
    }),
  ];

  const floors: CorpusUtterance[] = [
    ...lines({
      template: "add-floor",
      selection: "none",
      command: { action: "addFloor" },
      note: "A building story. A room slab is addObject with type room.",
      text: {
        en: [
          "add a floor",
          "add a new floor",
          "add another story",
          "add a level",
          "create a new floor",
        ],
        pt: [
          "adiciona um andar",
          "adiciona um piso",
          "cria um novo andar",
          "adiciona mais um andar",
          "quero um andar novo",
        ],
        es: [
          "agrega un piso",
          "añade una planta",
          "crea un piso nuevo",
          "añade otro piso",
          "quiero un piso nuevo",
        ],
      },
    }),
    ...lines({
      template: "delete-floor",
      selection: "none",
      command: { action: "deleteFloor" },
      text: {
        en: ["delete this floor", "remove the current floor"],
        pt: ["apaga este andar", "apaga o andar atual"],
        es: ["elimina este piso", "borra el piso actual"],
      },
    }),
  ];

  const renameFloor: CorpusUtterance[] = [
    {
      template: "rename-floor",
      lang: "en",
      text: "rename the floor to Ground",
      selection: "none",
      pattern: "exact",
      response: { outcome: "execute", command: { action: "renameFloor", name: "Ground" } },
    },
    {
      template: "rename-floor",
      lang: "en",
      text: "call this floor Ground",
      selection: "none",
      pattern: "exact",
      response: { outcome: "execute", command: { action: "renameFloor", name: "Ground" } },
    },
    {
      template: "rename-floor",
      lang: "pt",
      text: "renomeia o andar para Térreo",
      selection: "none",
      pattern: "exact",
      response: { outcome: "execute", command: { action: "renameFloor", name: "Térreo" } },
    },
    {
      template: "rename-floor",
      lang: "pt",
      text: "chama este andar de Térreo",
      selection: "none",
      pattern: "exact",
      response: { outcome: "execute", command: { action: "renameFloor", name: "Térreo" } },
    },
    {
      template: "rename-floor",
      lang: "es",
      text: "renombra el piso a Planta baja",
      selection: "none",
      pattern: "exact",
      response: {
        outcome: "execute",
        command: { action: "renameFloor", name: "Planta baja" },
      },
    },
    {
      template: "rename-floor",
      lang: "es",
      text: "llama este piso Planta baja",
      selection: "none",
      pattern: "exact",
      response: {
        outcome: "execute",
        command: { action: "renameFloor", name: "Planta baja" },
      },
    },
  ];

  const selectionEdits: CorpusUtterance[] = [
    ...lines({
      template: "resize-both",
      selection: "room",
      command: { action: "resize", widthCm: 300, heightCm: 200 },
      text: {
        en: ["make this 3 m by 2 m", "resize this to 3 m by 2 m"],
        pt: ["deixa isto com 3 m por 2 m", "muda isto para 3 m por 2 m"],
        es: ["haz esto de 3 m por 2 m", "cambia esto a 3 m por 2 m"],
      },
    }),
    ...lines({
      template: "resize-width",
      selection: "furniture",
      command: { action: "resize", widthCm: 300, heightCm: null },
      text: {
        en: ["make this 3 m wide", "set the width to 3 m"],
        pt: ["deixa isto com 3 m de largura", "muda a largura para 3 m"],
        es: ["haz esto de 3 m de ancho", "cambia el ancho a 3 m"],
      },
    }),
    ...lines({
      template: "resize-depth",
      selection: "furniture",
      command: { action: "resize", widthCm: null, heightCm: 90 },
      text: {
        en: ["make this 90 cm deep", "set the depth to 90 cm"],
        pt: ["deixa isto com 90 cm de profundidade", "muda a profundidade para 90 cm"],
        es: ["haz esto de 90 cm de fondo", "cambia el fondo a 90 cm"],
      },
    }),
    ...lines({
      template: "rotate-90",
      selection: "furniture",
      command: { action: "rotate", degrees: 90 },
      note: "Positive degrees are clockwise.",
      text: {
        en: ["rotate this 90 degrees", "turn this 90 degrees clockwise"],
        pt: ["gira isto 90 graus", "gira isto 90 graus no sentido horário"],
        es: ["gira esto 90 grados", "gira esto 90 grados a la derecha"],
      },
    }),
    ...lines({
      template: "rotate-left",
      selection: "furniture",
      command: { action: "rotate", degrees: -90 },
      note: "Negative degrees are counter-clockwise.",
      text: {
        en: ["rotate this 90 degrees counter-clockwise", "turn this left 90 degrees"],
        pt: ["gira isto 90 graus para a esquerda", "gira isto no sentido anti-horário 90 graus"],
        es: ["gira esto 90 grados a la izquierda", "gira esto 90 grados en sentido antihorario"],
      },
    }),
    ...lines({
      template: "rotate-180",
      selection: "door",
      command: { action: "rotate", degrees: 180 },
      text: {
        en: ["turn this around", "rotate this 180 degrees"],
        pt: ["dá meia volta nisto", "gira isto 180 graus"],
        es: ["dale media vuelta", "gira esto 180 grados"],
      },
    }),
    ...lines({
      template: "delete-selection",
      selection: "furniture",
      command: { action: "delete" },
      text: {
        en: ["delete this", "remove this"],
        pt: ["apaga isto", "deleta isto"],
        es: ["elimina esto", "borra esto"],
      },
    }),
    ...lines({
      template: "duplicate-selection",
      selection: "furniture",
      command: { action: "duplicate" },
      text: {
        en: ["duplicate this", "copy this", "clone this"],
        pt: ["duplica isto", "copia isto", "clona isto"],
        es: ["duplica esto", "copia esto", "clona esto"],
      },
    }),
  ];

  const localizedRenames: CorpusUtterance[] = [
    {
      template: "rename-selection",
      lang: "en",
      text: "rename this to Guest bed",
      selection: "furniture",
      pattern: "exact",
      response: { outcome: "execute", command: { action: "rename", name: "Guest bed" } },
    },
    {
      template: "rename-selection",
      lang: "en",
      text: "call this Guest bed",
      selection: "furniture",
      pattern: "exact",
      response: { outcome: "execute", command: { action: "rename", name: "Guest bed" } },
    },
    {
      template: "rename-selection",
      lang: "pt",
      text: "renomeia isto para Cama de hóspedes",
      selection: "furniture",
      pattern: "exact",
      response: {
        outcome: "execute",
        command: { action: "rename", name: "Cama de hóspedes" },
      },
    },
    {
      template: "rename-selection",
      lang: "pt",
      text: "chama isto de Cama de hóspedes",
      selection: "furniture",
      pattern: "exact",
      response: {
        outcome: "execute",
        command: { action: "rename", name: "Cama de hóspedes" },
      },
    },
    {
      template: "rename-selection",
      lang: "es",
      text: "renombra esto a Cama de invitados",
      selection: "furniture",
      pattern: "exact",
      response: {
        outcome: "execute",
        command: { action: "rename", name: "Cama de invitados" },
      },
    },
    {
      template: "rename-selection",
      lang: "es",
      text: "llama esto Cama de invitados",
      selection: "furniture",
      pattern: "exact",
      response: {
        outcome: "execute",
        command: { action: "rename", name: "Cama de invitados" },
      },
    },
  ];

  return [
    ...added,
    ...floors,
    ...renameFloor,
    ...selectionEdits,
    ...localizedRenames,
  ];
}
