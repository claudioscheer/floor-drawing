/**
 * Expands the hand-checked phrases into a few thousand examples per language.
 * Combinations are indexed, not random, so the file rebuilds the same way.
 */

import type { ObjectType } from "@fp/types";
import { feetToCm } from "./edge-utterances";
import type {
  CorpusLang,
  CorpusPattern,
  CorpusResponse,
  CorpusSelection,
  CorpusUtterance,
  EditorCommand,
} from "./types";

/** Minimum labeled sentences stored for each language. */
export const CORPUS_MIN_PER_LANGUAGE = 5000;

const LANGS: readonly CorpusLang[] = ["en", "pt", "es"];

const OBJECT_SELECTIONS = [
  "furniture",
  "room",
  "wall",
  "window",
  "door",
  "terrain",
] as const satisfies readonly CorpusSelection[];

type Measure = "box" | "wide" | "long";
type Style = "m" | "cm" | "compact" | "verbose" | "words";
type Join = "by" | "x" | "times" | "dims";

interface Noun {
  id: string;
  type: ObjectType;
  measure: Measure;
  article: Record<CorpusLang, string>;
  bare: Record<CorpusLang, string>;
  name: Record<CorpusLang, string>;
}

interface Pair {
  w: number;
  h: number;
}

const STYLES: readonly Style[] = ["m", "cm", "compact", "verbose", "words"];
const JOINS: readonly Join[] = ["by", "x", "times", "dims"];

const FURNITURE_PAIRS: readonly Pair[] = [
  { w: 180, h: 90 }, { w: 200, h: 90 }, { w: 220, h: 90 }, { w: 240, h: 90 },
  { w: 160, h: 80 }, { w: 140, h: 70 }, { w: 120, h: 60 }, { w: 90, h: 90 },
  { w: 80, h: 80 }, { w: 60, h: 60 }, { w: 50, h: 50 }, { w: 200, h: 160 },
  { w: 200, h: 140 }, { w: 190, h: 90 }, { w: 70, h: 70 }, { w: 180, h: 60 },
  { w: 40, h: 40 }, { w: 100, h: 100 }, { w: 150, h: 80 }, { w: 250, h: 100 },
];

const ROOM_PAIRS: readonly Pair[] = [
  { w: 300, h: 300 }, { w: 300, h: 400 }, { w: 350, h: 300 }, { w: 400, h: 300 },
  { w: 400, h: 350 }, { w: 400, h: 400 }, { w: 450, h: 350 }, { w: 500, h: 400 },
  { w: 250, h: 200 }, { w: 600, h: 400 }, { w: 280, h: 220 }, { w: 320, h: 280 },
  { w: 360, h: 280 }, { w: 240, h: 180 }, { w: 200, h: 200 }, { w: 550, h: 450 },
];

const TERRAIN_PAIRS: readonly Pair[] = [
  { w: 800, h: 600 }, { w: 1000, h: 800 }, { w: 1200, h: 1000 }, { w: 1500, h: 1000 },
  { w: 1500, h: 1200 }, { w: 2000, h: 1500 }, { w: 2500, h: 2000 }, { w: 3000, h: 2000 },
  { w: 1800, h: 1400 }, { w: 2200, h: 1600 },
];

const SPANS = [60, 70, 80, 90, 100, 110, 120, 140, 150, 160, 180, 200, 250, 300, 400, 500, 600, 800];

const WORDS: Record<CorpusLang, Record<number, string>> = {
  en: {
    0: "zero", 1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six",
    7: "seven", 8: "eight", 9: "nine", 10: "ten", 11: "eleven", 12: "twelve",
    13: "thirteen", 14: "fourteen", 15: "fifteen", 16: "sixteen", 17: "seventeen",
    18: "eighteen", 19: "nineteen", 20: "twenty", 30: "thirty", 40: "forty",
    50: "fifty", 60: "sixty", 70: "seventy", 80: "eighty", 90: "ninety",
  },
  pt: {
    0: "zero", 1: "um", 2: "dois", 3: "três", 4: "quatro", 5: "cinco", 6: "seis",
    7: "sete", 8: "oito", 9: "nove", 10: "dez", 11: "onze", 12: "doze",
    13: "treze", 14: "quatorze", 15: "quinze", 16: "dezesseis", 17: "dezessete",
    18: "dezoito", 19: "dezenove", 20: "vinte", 30: "trinta", 40: "quarenta",
    50: "cinquenta", 60: "sessenta", 70: "setenta", 80: "oitenta", 90: "noventa",
  },
  es: {
    0: "cero", 1: "un", 2: "dos", 3: "tres", 4: "cuatro", 5: "cinco", 6: "seis",
    7: "siete", 8: "ocho", 9: "nueve", 10: "diez", 11: "once", 12: "doce",
    13: "trece", 14: "catorce", 15: "quince", 16: "dieciséis", 17: "diecisiete",
    18: "dieciocho", 19: "diecinueve", 20: "veinte", 30: "treinta", 40: "cuarenta",
    50: "cincuenta", 60: "sesenta", 70: "setenta", 80: "ochenta", 90: "noventa",
  },
};

/**
 * @param id - Stable family id
 * @param type - Catalog type
 * @param measure - Box, width, or length
 * @param en - Article, bare noun, and drawing name
 * @param pt - Article, bare noun, and drawing name
 * @param es - Article, bare noun, and drawing name
 * @returns A noun the generator can place in a sentence
 */
function noun(
  id: string,
  type: ObjectType,
  measure: Measure,
  en: readonly [string, string, string],
  pt: readonly [string, string, string],
  es: readonly [string, string, string],
): Noun {
  return {
    id,
    type,
    measure,
    article: { en: en[0], pt: pt[0], es: es[0] },
    bare: { en: en[1], pt: pt[1], es: es[1] },
    name: { en: en[2], pt: pt[2], es: es[2] },
  };
}

const NOUNS: readonly Noun[] = [
  noun("sofa", "furniture", "box", ["a", "sofa", "Sofa"], ["um", "sofá", "Sofá"], ["un", "sofá", "Sofá"]),
  noun("bed", "furniture", "box", ["a", "bed", "Bed"], ["uma", "cama", "Cama"], ["una", "cama", "Cama"]),
  noun("single-bed", "furniture", "box", ["a", "single bed", "Single bed"], ["uma", "cama de solteiro", "Cama de solteiro"], ["una", "cama individual", "Cama individual"]),
  noun("double-bed", "furniture", "box", ["a", "double bed", "Double bed"], ["uma", "cama de casal", "Cama de casal"], ["una", "cama matrimonial", "Cama matrimonial"]),
  noun("table", "furniture", "box", ["a", "table", "Table"], ["uma", "mesa", "Mesa"], ["una", "mesa", "Mesa"]),
  noun("dining-table", "furniture", "box", ["a", "dining table", "Dining table"], ["uma", "mesa de jantar", "Mesa de jantar"], ["una", "mesa de comedor", "Mesa de comedor"]),
  noun("coffee-table", "furniture", "box", ["a", "coffee table", "Coffee table"], ["uma", "mesa de centro", "Mesa de centro"], ["una", "mesa de centro", "Mesa de centro"]),
  noun("desk", "furniture", "box", ["a", "desk", "Desk"], ["uma", "escrivaninha", "Escrivaninha"], ["un", "escritorio", "Escritorio"]),
  noun("chair", "furniture", "box", ["a", "chair", "Chair"], ["uma", "cadeira", "Cadeira"], ["una", "silla", "Silla"]),
  noun("armchair", "furniture", "box", ["an", "armchair", "Armchair"], ["uma", "poltrona", "Poltrona"], ["un", "sillón", "Sillón"]),
  noun("wardrobe", "furniture", "box", ["a", "wardrobe", "Wardrobe"], ["um", "guarda-roupa", "Guarda-roupa"], ["un", "armario", "Armario"]),
  noun("fridge", "furniture", "box", ["a", "fridge", "Fridge"], ["uma", "geladeira", "Geladeira"], ["un", "refrigerador", "Refrigerador"]),
  noun("stove", "furniture", "box", ["a", "stove", "Stove"], ["um", "fogão", "Fogão"], ["un", "fogón", "Fogón"]),
  noun("sink", "furniture", "box", ["a", "sink", "Sink"], ["uma", "pia", "Pia"], ["un", "fregadero", "Fregadero"]),
  noun("toilet", "furniture", "box", ["a", "toilet", "Toilet"], ["um", "vaso sanitário", "Vaso sanitário"], ["un", "inodoro", "Inodoro"]),
  noun("shower", "furniture", "box", ["a", "shower", "Shower"], ["um", "box", "Box"], ["una", "ducha", "Ducha"]),
  noun("bathtub", "furniture", "box", ["a", "bathtub", "Bathtub"], ["uma", "banheira", "Banheira"], ["una", "bañera", "Bañera"]),
  noun("nightstand", "furniture", "box", ["a", "nightstand", "Nightstand"], ["um", "criado-mudo", "Criado-mudo"], ["una", "mesita de noche", "Mesita de noche"]),
  noun("bookshelf", "furniture", "box", ["a", "bookshelf", "Bookshelf"], ["uma", "estante", "Estante"], ["una", "estantería", "Estantería"]),
  noun("washer", "furniture", "box", ["a", "washer", "Washer"], ["uma", "máquina de lavar", "Máquina de lavar"], ["una", "lavadora", "Lavadora"]),
  noun("dresser", "furniture", "box", ["a", "dresser", "Dresser"], ["uma", "cômoda", "Cômoda"], ["una", "cómoda", "Cómoda"]),
  noun("tv", "furniture", "box", ["a", "tv stand", "TV stand"], ["um", "rack", "Rack"], ["un", "mueble de televisión", "Mueble de televisión"]),
  noun("bedroom", "room", "box", ["a", "bedroom", "Bedroom"], ["um", "quarto", "Quarto"], ["una", "habitación", "Habitación"]),
  noun("kitchen", "room", "box", ["a", "kitchen", "Kitchen"], ["uma", "cozinha", "Cozinha"], ["una", "cocina", "Cocina"]),
  noun("bathroom", "room", "box", ["a", "bathroom", "Bathroom"], ["um", "banheiro", "Banheiro"], ["un", "baño", "Baño"]),
  noun("living", "room", "box", ["a", "living room", "Living room"], ["uma", "sala", "Sala"], ["una", "sala", "Sala"]),
  noun("dining", "room", "box", ["a", "dining room", "Dining room"], ["uma", "sala de jantar", "Sala de jantar"], ["un", "comedor", "Comedor"]),
  noun("office", "room", "box", ["an", "office", "Office"], ["um", "escritório", "Escritório"], ["un", "despacho", "Despacho"]),
  noun("hall", "room", "box", ["a", "hallway", "Hallway"], ["um", "corredor", "Corredor"], ["un", "pasillo", "Pasillo"]),
  noun("laundry", "room", "box", ["a", "laundry", "Laundry"], ["uma", "lavanderia", "Lavanderia"], ["un", "lavadero", "Lavadero"]),
  noun("garage", "room", "box", ["a", "garage", "Garage"], ["uma", "garagem", "Garagem"], ["un", "garaje", "Garaje"]),
  noun("balcony", "room", "box", ["a", "balcony", "Balcony"], ["uma", "varanda", "Varanda"], ["un", "balcón", "Balcón"]),
  noun("pantry", "room", "box", ["a", "pantry", "Pantry"], ["uma", "despensa", "Despensa"], ["una", "despensa", "Despensa"]),
  noun("window", "window", "wide", ["a", "window", "Window"], ["uma", "janela", "Janela"], ["una", "ventana", "Ventana"]),
  noun("door", "door", "wide", ["a", "door", "Door"], ["uma", "porta", "Porta"], ["una", "puerta", "Puerta"]),
  noun("sliding", "door", "wide", ["a", "sliding door", "Sliding door"], ["uma", "porta de correr", "Porta de correr"], ["una", "puerta corredera", "Puerta corredera"]),
  noun("wall", "wall", "long", ["a", "wall", "Wall"], ["uma", "parede", "Parede"], ["una", "pared", "Pared"]),
  noun("terrain", "terrain", "box", ["a", "terrain", "Terrain"], ["um", "terreno", "Terreno"], ["un", "terreno", "Terreno"]),
];

const BOX_FRAMES: Record<CorpusLang, readonly ((phrase: string, size: string) => string)[]> = {
  en: [
    (n, s) => `add ${n} that is ${s}`,
    (n, s) => `place ${n}, ${s}`,
    (n, s) => `I need ${n} ${s}`,
    (n, s) => `can you add ${n} ${s}`,
    (n, s) => `please add ${n} ${s}`,
    (n, s) => `insert ${n} ${s}`,
    (n, s) => `put ${n} ${s}`,
    (n, s) => `create ${n} ${s}`,
    (n, s) => `I want ${n} ${s}`,
    (n, s) => `could you place ${n} ${s}`,
    (n, s) => `add ${n} measuring ${s}`,
    (n, s) => `let's add ${n} ${s}`,
    (n, s) => `I would like ${n} ${s}`,
    (n, s) => `please place ${n} ${s}`,
    (n, s) => `could you add ${n} ${s}?`,
  ],
  pt: [
    (n, s) => `adiciona ${n} de ${s}`,
    (n, s) => `coloca ${n} de ${s}`,
    (n, s) => `quero ${n} de ${s}`,
    (n, s) => `pode adicionar ${n} de ${s}`,
    (n, s) => `cria ${n} de ${s}`,
    (n, s) => `põe ${n} de ${s}`,
    (n, s) => `insere ${n} de ${s}`,
    (n, s) => `preciso de ${n} de ${s}`,
    (n, s) => `gostaria de ${n} de ${s}`,
    (n, s) => `por favor adiciona ${n} de ${s}`,
    (n, s) => `quero colocar ${n} de ${s}`,
    (n, s) => `pode colocar ${n} de ${s}?`,
    (n, s) => `adiciona aí ${n} de ${s}`,
    (n, s) => `coloca aí ${n} de ${s}`,
    (n, s) => `faz ${n} de ${s}`,
  ],
  es: [
    (n, s) => `añade ${n} de ${s}`,
    (n, s) => `agrega ${n} de ${s}`,
    (n, s) => `necesito ${n} de ${s}`,
    (n, s) => `puedes agregar ${n} de ${s}`,
    (n, s) => `crea ${n} de ${s}`,
    (n, s) => `pon ${n} de ${s}`,
    (n, s) => `inserta ${n} de ${s}`,
    (n, s) => `quiero ${n} de ${s}`,
    (n, s) => `por favor añade ${n} de ${s}`,
    (n, s) => `me gustaría ${n} de ${s}`,
    (n, s) => `podrías agregar ${n} de ${s}?`,
    (n, s) => `hay que agregar ${n} de ${s}`,
    (n, s) => `añade ahí ${n} de ${s}`,
    (n, s) => `pon ahí ${n} de ${s}`,
    (n, s) => `quiero poner ${n} de ${s}`,
  ],
};

const SPAN_FRAMES: Record<CorpusLang, readonly ((phrase: string, size: string) => string)[]> = {
  en: [
    (n, s) => `add ${n} ${s}`,
    (n, s) => `place ${n} ${s}`,
    (n, s) => `I need ${n} ${s}`,
    (n, s) => `please add ${n} ${s}`,
    (n, s) => `can you add ${n} ${s}`,
    (n, s) => `insert ${n} ${s}`,
    (n, s) => `put ${n} ${s}`,
    (n, s) => `create ${n} ${s}`,
    (n, s) => `I want ${n} ${s}`,
    (n, s) => `could you add ${n} ${s}?`,
  ],
  pt: [
    (n, s) => `adiciona ${n} com ${s}`,
    (n, s) => `coloca ${n} com ${s}`,
    (n, s) => `quero ${n} com ${s}`,
    (n, s) => `pode adicionar ${n} com ${s}`,
    (n, s) => `cria ${n} com ${s}`,
    (n, s) => `põe ${n} com ${s}`,
    (n, s) => `insere ${n} com ${s}`,
    (n, s) => `preciso de ${n} com ${s}`,
    (n, s) => `por favor adiciona ${n} com ${s}`,
    (n, s) => `pode colocar ${n} com ${s}?`,
  ],
  es: [
    (n, s) => `añade ${n} de ${s}`,
    (n, s) => `agrega ${n} de ${s}`,
    (n, s) => `necesito ${n} de ${s}`,
    (n, s) => `pon ${n} de ${s}`,
    (n, s) => `crea ${n} de ${s}`,
    (n, s) => `quiero ${n} de ${s}`,
    (n, s) => `puedes agregar ${n} de ${s}`,
    (n, s) => `inserta ${n} de ${s}`,
    (n, s) => `por favor añade ${n} de ${s}`,
    (n, s) => `podrías agregar ${n} de ${s}?`,
  ],
};

const PLAIN_FRAMES: Record<CorpusLang, readonly ((phrase: string) => string)[]> = {
  en: [
    (n) => `add ${n}`,
    (n) => `place ${n}`,
    (n) => `I need ${n}`,
    (n) => `please add ${n}`,
    (n) => `can you add ${n}`,
    (n) => `insert ${n}`,
    (n) => `put ${n}`,
    (n) => `create ${n}`,
    (n) => `I want ${n}`,
    (n) => `could you add ${n}?`,
    (n) => `let's add ${n}`,
    (n) => `I would like ${n}`,
  ],
  pt: [
    (n) => `adiciona ${n}`,
    (n) => `coloca ${n}`,
    (n) => `quero ${n}`,
    (n) => `pode adicionar ${n}`,
    (n) => `cria ${n}`,
    (n) => `põe ${n}`,
    (n) => `insere ${n}`,
    (n) => `preciso de ${n}`,
    (n) => `por favor adiciona ${n}`,
    (n) => `pode colocar ${n}?`,
    (n) => `adiciona aí ${n}`,
    (n) => `gostaria de ${n}`,
  ],
  es: [
    (n) => `añade ${n}`,
    (n) => `agrega ${n}`,
    (n) => `necesito ${n}`,
    (n) => `pon ${n}`,
    (n) => `crea ${n}`,
    (n) => `quiero ${n}`,
    (n) => `puedes agregar ${n}`,
    (n) => `inserta ${n}`,
    (n) => `por favor añade ${n}`,
    (n) => `podrías agregar ${n}?`,
    (n) => `añade ahí ${n}`,
    (n) => `me gustaría ${n}`,
  ],
};

const FLOOR_CORES: Record<CorpusLang, readonly string[]> = {
  en: ["a floor", "a new floor", "another floor", "another story", "a level", "a storey", "one more floor", "a building floor"],
  pt: ["um andar", "um piso", "um novo andar", "mais um andar", "outro piso", "um novo piso", "mais um piso", "um andar novo"],
  es: ["un piso", "una planta", "un piso nuevo", "otro piso", "otra planta", "un nivel", "una planta nueva", "un piso más"],
};

const FLOOR_VERBS: Record<CorpusLang, readonly string[]> = {
  en: ["add", "create", "insert", "please add", "can you add", "I need", "I want", "could you add"],
  pt: ["adiciona", "cria", "coloca", "quero", "pode adicionar", "por favor adiciona", "insere", "preciso de"],
  es: ["añade", "agrega", "crea", "pon", "quiero", "puedes agregar", "por favor añade", "necesito"],
};

const FLOOR_DELETE: Record<CorpusLang, readonly string[]> = {
  en: [
    "delete this floor", "remove the current floor", "delete the current floor",
    "please delete this floor", "can you delete this floor", "remove this story",
    "delete this level", "I want this floor removed", "erase this floor", "drop this floor",
  ],
  pt: [
    "apaga este andar", "apaga o andar atual", "deleta este andar", "exclui este piso",
    "pode apagar este andar", "por favor apaga este piso", "remove este andar",
    "quero apagar este andar", "apaga o piso atual", "deleta o piso atual",
  ],
  es: [
    "elimina este piso", "borra el piso actual", "elimina la planta actual",
    "puedes eliminar este piso", "por favor borra este piso", "quita este piso",
    "quiero eliminar este piso", "borra esta planta", "elimina este nivel", "suprime este piso",
  ],
};

const FLOOR_NAMES: Record<CorpusLang, readonly string[]> = {
  en: [
    "Ground", "First floor", "Second floor", "Third floor", "Basement", "Attic",
    "Mezzanine", "Roof", "Garage level", "Lower level", "Upper floor", "Penthouse",
    "Lobby", "Parking", "Garden level", "Service floor",
  ],
  pt: [
    "Térreo", "Primeiro andar", "Segundo andar", "Terceiro andar", "Subsolo", "Sótão",
    "Mezanino", "Cobertura", "Garagem", "Pavimento inferior", "Pavimento superior",
    "Casa de máquinas", "Térreo superior", "Sobreloja", "Pilotis", "Ático",
  ],
  es: [
    "Planta baja", "Primer piso", "Segundo piso", "Tercer piso", "Sótano", "Ático",
    "Entresuelo", "Azotea", "Garaje", "Planta inferior", "Planta superior", "Ático superior",
    "Vestíbulo", "Estacionamiento", "Planta jardín", "Planta técnica",
  ],
};

const RENAME_FLOOR: Record<CorpusLang, readonly ((name: string) => string)[]> = {
  en: [
    (name) => `rename the floor to ${name}`,
    (name) => `call this floor ${name}`,
    (name) => `name this floor ${name}`,
    (name) => `please rename the floor to ${name}`,
    (name) => `can you rename the floor to ${name}?`,
    (name) => `change the floor name to ${name}`,
    (name) => `set the floor name to ${name}`,
    (name) => `I want this floor called ${name}`,
    (name) => `rename the current floor to ${name}`,
    (name) => `call the current floor ${name}`,
    (name) => `please call this floor ${name}`,
    (name) => `update the floor name to ${name}`,
  ],
  pt: [
    (name) => `renomeia o andar para ${name}`,
    (name) => `chama este andar de ${name}`,
    (name) => `dá o nome ${name} a este andar`,
    (name) => `por favor renomeia o andar para ${name}`,
    (name) => `pode renomear o andar para ${name}?`,
    (name) => `muda o nome do andar para ${name}`,
    (name) => `define o nome do andar como ${name}`,
    (name) => `quero este andar chamado ${name}`,
    (name) => `renomeia o piso para ${name}`,
    (name) => `chama o piso de ${name}`,
    (name) => `por favor chama este andar de ${name}`,
    (name) => `atualiza o nome do andar para ${name}`,
  ],
  es: [
    (name) => `renombra el piso a ${name}`,
    (name) => `llama a este piso ${name}`,
    (name) => `ponle a este piso el nombre ${name}`,
    (name) => `por favor renombra el piso a ${name}`,
    (name) => `puedes renombrar el piso a ${name}?`,
    (name) => `cambia el nombre del piso a ${name}`,
    (name) => `define el nombre del piso como ${name}`,
    (name) => `quiero este piso llamado ${name}`,
    (name) => `renombra la planta a ${name}`,
    (name) => `llama a la planta ${name}`,
    (name) => `por favor llama a este piso ${name}`,
    (name) => `actualiza el nombre del piso a ${name}`,
  ],
};

const OBJECT_NAMES: Record<CorpusLang, readonly string[]> = {
  en: [
    "Guest bed", "Main sofa", "Kids room", "Master bedroom", "North wall", "South window",
    "Front door", "Side door", "Study", "Playroom", "Guest bath", "Utility", "Pantry",
    "Terrace", "Entry", "Nook", "Bench", "Shelf", "Cabinet", "Island",
  ],
  pt: [
    "Cama de hóspedes", "Sofá principal", "Quarto das crianças", "Suíte", "Parede norte",
    "Janela sul", "Porta da frente", "Porta lateral", "Escritório", "Brinquedoteca",
    "Banheiro social", "Área de serviço", "Despensa", "Terraço", "Entrada", "Canto",
    "Banco", "Prateleira", "Armário", "Ilha",
  ],
  es: [
    "Cama de invitados", "Sofá principal", "Cuarto de los niños", "Dormitorio principal",
    "Pared norte", "Ventana sur", "Puerta principal", "Puerta lateral", "Estudio",
    "Cuarto de juegos", "Baño de visitas", "Lavadero", "Despensa", "Terraza", "Entrada",
    "Rincón", "Banco", "Estante", "Armario", "Isla",
  ],
};

const RENAME_OBJECT: Record<CorpusLang, readonly ((name: string) => string)[]> = {
  en: [
    (name) => `rename this to ${name}`,
    (name) => `call this ${name}`,
    (name) => `name this ${name}`,
    (name) => `please rename this to ${name}`,
    (name) => `can you rename this to ${name}?`,
    (name) => `change the name to ${name}`,
    (name) => `set the name to ${name}`,
    (name) => `I want this called ${name}`,
  ],
  pt: [
    (name) => `renomeia isto para ${name}`,
    (name) => `chama isto de ${name}`,
    (name) => `dá o nome ${name} a isto`,
    (name) => `por favor renomeia isto para ${name}`,
    (name) => `pode renomear isto para ${name}?`,
    (name) => `muda o nome para ${name}`,
    (name) => `define o nome como ${name}`,
    (name) => `quero isto chamado ${name}`,
  ],
  es: [
    (name) => `renombra esto a ${name}`,
    (name) => `llama a esto ${name}`,
    (name) => `ponle el nombre ${name}`,
    (name) => `por favor renombra esto a ${name}`,
    (name) => `puedes renombrar esto a ${name}?`,
    (name) => `cambia el nombre a ${name}`,
    (name) => `define el nombre como ${name}`,
    (name) => `quiero esto llamado ${name}`,
  ],
};

const DELETE_LINES: Record<CorpusLang, readonly string[]> = {
  en: [
    "delete this", "remove this", "erase this", "please delete this", "can you delete this?",
    "delete the selection", "remove the selected object", "I want this deleted",
  ],
  pt: [
    "apaga isto", "deleta isto", "exclui isto", "por favor apaga isto", "pode apagar isto?",
    "apaga a seleção", "remove a seleção", "quero apagar isto",
  ],
  es: [
    "elimina esto", "borra esto", "quita esto", "por favor borra esto", "puedes eliminar esto?",
    "elimina la selección", "borra lo seleccionado", "quiero borrar esto",
  ],
};

const DUPLICATE_LINES: Record<CorpusLang, readonly string[]> = {
  en: [
    "duplicate this", "copy this", "clone this", "make a copy of this", "please duplicate this",
    "can you copy this?", "duplicate the selection", "copy the selected object",
  ],
  pt: [
    "duplica isto", "copia isto", "clona isto", "faz uma cópia disto", "por favor duplica isto",
    "pode copiar isto?", "duplica a seleção", "copia a seleção",
  ],
  es: [
    "duplica esto", "copia esto", "clona esto", "haz una copia de esto", "por favor duplica esto",
    "puedes copiar esto?", "duplica la selección", "copia la selección",
  ],
};

const BIGGER: Record<CorpusLang, readonly string[]> = {
  en: [
    "make this bigger", "make this smaller", "make this wider", "make this narrower",
    "make this deeper", "stretch this", "shrink this", "scale this up", "make it larger",
    "make it smaller please",
  ],
  pt: [
    "aumenta isto", "diminui isto", "alarga isto", "afina isto", "estica isto",
    "encolhe isto", "faz isto maior", "faz isto menor", "deixa isto maior", "deixa isto menor",
  ],
  es: [
    "haz esto más grande", "haz esto más pequeño", "haz esto más ancho", "haz esto más estrecho",
    "alarga esto", "encoge esto", "agranda esto", "reduce esto", "hazlo más grande", "hazlo más pequeño",
  ],
};

const ANGLE_LINES: Record<CorpusLang, readonly string[]> = {
  en: [
    "rotate this a bit", "turn this a little", "rotate this slightly", "give this a small turn",
    "turn this some", "nudge the rotation", "rotate this a touch", "turn it slightly",
  ],
  pt: [
    "gira isto um pouco", "gira isto ligeiramente", "vira isto um pouco", "dá uma girada nisto",
    "ajusta a rotação", "gira isto só um pouco", "vira isto ligeiramente", "mexe na rotação",
  ],
  es: [
    "gira esto un poco", "gira esto ligeramente", "voltea esto un poco", "dale un giro pequeño",
    "ajusta la rotación", "gira esto apenas", "voltea esto ligeramente", "mueve la rotación",
  ],
};

const AMBIGUOUS: Record<CorpusLang, readonly string[]> = {
  en: ["change it", "fix this", "update this", "adjust this", "edit this", "modify this", "tweak this", "do something with this"],
  pt: ["muda isto", "conserta isto", "ajusta isto", "edita isto", "modifica isto", "altera isto", "mexe nisto", "faz algo com isto"],
  es: ["cambia esto", "arregla esto", "ajusta esto", "edita esto", "modifica esto", "actualiza esto", "toca esto", "haz algo con esto"],
};

const REFUSE_NOUNS: readonly Noun[] = [
  noun("stairs", "furniture", "box", ["a", "staircase", "Stairs"], ["uma", "escada", "Escada"], ["una", "escalera", "Escalera"]),
  noun("elevator", "furniture", "box", ["an", "elevator", "Elevator"], ["um", "elevador", "Elevador"], ["un", "ascensor", "Ascensor"]),
  noun("ramp", "furniture", "box", ["a", "ramp", "Ramp"], ["uma", "rampa", "Rampa"], ["una", "rampa", "Rampa"]),
  noun("escalator", "furniture", "box", ["an", "escalator", "Escalator"], ["uma", "escada rolante", "Escada rolante"], ["una", "escalera mecánica", "Escalera mecánica"]),
  noun("curve", "wall", "box", ["a", "curved wall", "Curved wall"], ["uma", "parede curva", "Parede curva"], ["una", "pared curva", "Pared curva"]),
  noun("round", "room", "box", ["a", "round room", "Round room"], ["uma", "sala redonda", "Sala redonda"], ["una", "habitación redonda", "Habitación redonda"]),
  noun("l-shape", "room", "box", ["an", "L-shaped room", "L-shaped room"], ["um", "cômodo em L", "Cômodo em L"], ["una", "habitación en L", "Habitación en L"]),
  noun("outlet", "furniture", "box", ["an", "electrical outlet", "Outlet"], ["uma", "tomada", "Tomada"], ["un", "enchufe", "Enchufe"]),
  noun("switch", "furniture", "box", ["a", "light switch", "Switch"], ["um", "interruptor", "Interruptor"], ["un", "interruptor", "Interruptor"]),
  noun("pipe", "furniture", "box", ["a", "pipe", "Pipe"], ["um", "cano", "Cano"], ["una", "tubería", "Tubería"]),
  noun("radiator", "furniture", "box", ["a", "radiator", "Radiator"], ["um", "radiador", "Radiador"], ["un", "radiador", "Radiador"]),
  noun("column", "furniture", "box", ["a", "column", "Column"], ["um", "pilar", "Pilar"], ["un", "pilar", "Pilar"]),
  noun("landing", "room", "box", ["a", "stair landing", "Landing"], ["um", "patamar", "Patamar"], ["un", "rellano", "Rellano"]),
  noun("fence", "wall", "box", ["a", "fence", "Fence"], ["uma", "cerca", "Cerca"], ["una", "cerca", "Cerca"]),
  noun("beam", "furniture", "box", ["a", "beam", "Beam"], ["uma", "viga", "Viga"], ["una", "viga", "Viga"]),
  noun("skylight", "window", "box", ["a", "skylight", "Skylight"], ["um", "claraboia", "Claraboia"], ["un", "tragaluz", "Tragaluz"]),
];

const HELP_LINES: Record<CorpusLang, readonly string[]> = {
  en: [
    "what can you do", "what can you do here", "which commands do you support",
    "show the options", "list the commands", "help", "help me", "what are the options",
    "what do you support", "show supported actions", "which actions exist",
    "tell me the commands", "what can I ask", "list what you support",
    "show me the options", "commands please", "what are you able to change",
    "how do I ask for a change", "which edits are supported", "show the command list",
  ],
  pt: [
    "o que você pode fazer", "o que você faz", "quais comandos você aceita",
    "mostra as opções", "lista os comandos", "ajuda", "me ajuda", "quais são as opções",
    "o que você suporta", "mostra as ações", "quais ações existem",
    "me diz os comandos", "o que eu posso pedir", "lista o que você suporta",
    "mostra as opções disponíveis", "comandos por favor", "o que você consegue mudar",
    "como eu peço uma mudança", "quais edições existem", "mostra a lista de comandos",
  ],
  es: [
    "qué puedes hacer", "qué puedes hacer aquí", "qué comandos aceptas",
    "muestra las opciones", "lista los comandos", "ayuda", "ayúdame", "cuáles son las opciones",
    "qué soportas", "muestra las acciones", "qué acciones existen",
    "dime los comandos", "qué puedo pedir", "lista lo que soportas",
    "muéstrame las opciones", "comandos por favor", "qué puedes cambiar",
    "cómo pido un cambio", "qué ediciones existen", "muestra la lista de comandos",
  ],
};

const REFUSE_LINES: Record<CorpusLang, readonly { text: string; reason: "unsupported" | "out_of_domain" }[]> = {
  en: [
    { text: "paint this wall blue", reason: "unsupported" },
    { text: "add wood flooring", reason: "unsupported" },
    { text: "how much does this plan cost", reason: "unsupported" },
    { text: "furnish this room for me", reason: "unsupported" },
    { text: "zoom in", reason: "unsupported" },
    { text: "undo that", reason: "unsupported" },
    { text: "redo that", reason: "unsupported" },
    { text: "export this to pdf", reason: "unsupported" },
    { text: "check the building code", reason: "unsupported" },
    { text: "draw a dragon", reason: "out_of_domain" },
    { text: "hello there", reason: "out_of_domain" },
    { text: "thanks", reason: "out_of_domain" },
    { text: "add wallpaper", reason: "unsupported" },
    { text: "change the material", reason: "unsupported" },
    { text: "estimate the budget", reason: "unsupported" },
    { text: "make it pretty", reason: "out_of_domain" },
    { text: "design the whole house", reason: "unsupported" },
    { text: "add a person", reason: "out_of_domain" },
    { text: "put a car in the garage", reason: "out_of_domain" },
    { text: "calculate the rent", reason: "unsupported" },
  ],
  pt: [
    { text: "pinta esta parede de azul", reason: "unsupported" },
    { text: "coloca piso de madeira", reason: "unsupported" },
    { text: "quanto custa esta planta", reason: "unsupported" },
    { text: "mobilia este quarto para mim", reason: "unsupported" },
    { text: "aumenta o zoom", reason: "unsupported" },
    { text: "desfaz isso", reason: "unsupported" },
    { text: "refaz isso", reason: "unsupported" },
    { text: "exporta isto para pdf", reason: "unsupported" },
    { text: "confere a norma", reason: "unsupported" },
    { text: "desenha um dragão", reason: "out_of_domain" },
    { text: "oi tudo bem", reason: "out_of_domain" },
    { text: "obrigado", reason: "out_of_domain" },
    { text: "coloca papel de parede", reason: "unsupported" },
    { text: "muda o material", reason: "unsupported" },
    { text: "estima o orçamento", reason: "unsupported" },
    { text: "deixa isto bonito", reason: "out_of_domain" },
    { text: "projeta a casa inteira", reason: "unsupported" },
    { text: "adiciona uma pessoa", reason: "out_of_domain" },
    { text: "põe um carro na garagem", reason: "out_of_domain" },
    { text: "calcula o aluguel", reason: "unsupported" },
  ],
  es: [
    { text: "pinta esta pared de azul", reason: "unsupported" },
    { text: "pon suelo de madera", reason: "unsupported" },
    { text: "cuánto cuesta este plano", reason: "unsupported" },
    { text: "amuebla esta habitación", reason: "unsupported" },
    { text: "acerca el zoom", reason: "unsupported" },
    { text: "deshaz eso", reason: "unsupported" },
    { text: "rehaz eso", reason: "unsupported" },
    { text: "exporta esto a pdf", reason: "unsupported" },
    { text: "revisa la normativa", reason: "unsupported" },
    { text: "dibuja un dragón", reason: "out_of_domain" },
    { text: "hola qué tal", reason: "out_of_domain" },
    { text: "gracias", reason: "out_of_domain" },
    { text: "pon papel pintado", reason: "unsupported" },
    { text: "cambia el material", reason: "unsupported" },
    { text: "estima el presupuesto", reason: "unsupported" },
    { text: "hazlo bonito", reason: "out_of_domain" },
    { text: "diseña la casa entera", reason: "unsupported" },
    { text: "añade una persona", reason: "out_of_domain" },
    { text: "pon un coche en el garaje", reason: "out_of_domain" },
    { text: "calcula el alquiler", reason: "unsupported" },
  ],
};

const JUNK = [
  "asdfgh", "qwerty", "1234567", "????", "zzzzzz", "blah blah", "foo bar baz",
  "lorem ipsum", "xxxxxx", "123 abc", "n/a n/a", "test test test", "aaa bbb ccc",
  "jkllmn", "poiuyt", "mnbvcx", "000000", "xxx yyy", "qazwsx", "plmokn",
  "123321", "abcd efgh", "zzzz 000", "foo123", "bar456", "mumble mumble",
  "zzzzqqq", "111222", "??? !!!", "nop nop nop",
];

const JUNK_WRAP: Record<CorpusLang, readonly ((junk: string) => string)[]> = {
  en: [(j) => j, (j) => `please ${j}`, (j) => `can you ${j}`, (j) => `hey ${j}`],
  pt: [(j) => j, (j) => `por favor ${j}`, (j) => `pode ${j}`, (j) => `oi ${j}`],
  es: [(j) => j, (j) => `por favor ${j}`, (j) => `puedes ${j}`, (j) => `oye ${j}`],
};

const NEAR_DELETE: Record<CorpusLang, readonly string[]> = {
  en: ["throw this out", "drop this", "bin this", "scrap this", "ditch this"],
  pt: ["joga isto fora", "descarta isto", "some com isto", "manda isto embora", "joga isto no lixo"],
  es: ["deshazte de esto", "tira esto", "descarta esto", "echa esto", "manda esto a la basura"],
};

const NEAR_ROTATE: Record<CorpusLang, readonly string[]> = {
  en: ["twist this", "flip this around", "turn this over"],
  pt: ["torce isto", "vira isto ao contrário", "roda isto aí"],
  es: ["tuerce esto", "voltea esto del revés", "dale la vuelta a esto"],
};

const DEGREES = [15, 30, 45, 90, 180, 270, -15, -30, -45, -90];
const FEET_W = [3, 4, 5, 6, 7, 8, 9, 10];
const FEET_H = [2, 3, 4, 5];

/**
 * @param items - Pool to read from
 * @param index - Combination index
 * @param stride - Step that keeps nearby indexes on different items
 * @returns The item at the strided index
 */
function pick<T>(items: readonly T[], index: number, stride: number): T {
  return items[(index * stride) % items.length];
}

/**
 * @param text - Raw sentence
 * @returns Single-spaced trimmed text
 */
function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * @param noun - Placeable noun
 * @param lang - Sentence language
 * @returns Article plus noun
 */
function phrase(noun: Noun, lang: CorpusLang): string {
  return `${noun.article[lang]} ${noun.bare[lang]}`;
}

/**
 * @param cm - Length in centimetres
 * @param lang - Decimal comma for Portuguese and Spanish
 * @returns Metre label without the unit word
 */
function metersLabel(cm: number, lang: CorpusLang): string {
  let text = (cm / 100).toFixed(2);
  if (text.endsWith("0")) text = text.slice(0, -1);
  if (text.endsWith(".0")) text = text.slice(0, -2);
  return lang === "en" ? text : text.replace(".", ",");
}

/**
 * @param count - Whole number of metres
 * @param lang - Sentence language
 * @returns Singular or plural unit
 */
function meterWord(count: number, lang: CorpusLang): string {
  if (lang === "en") return count === 1 ? "meter" : "meters";
  return count === 1 ? "metro" : "metros";
}

/**
 * @param cm - Length in centimetres
 * @param lang - Sentence language
 * @returns A spoken length, or null when the number has no word form
 */
function wordsLength(cm: number, lang: CorpusLang): string | null {
  if (cm % 10 !== 0) return null;
  const whole = Math.floor(cm / 100);
  const tenth = (cm % 100) / 10;
  if (whole === 0) {
    const small = WORDS[lang][cm];
    if (!small) return null;
    const unit = cm === 1
      ? lang === "en" ? "centimeter" : "centímetro"
      : lang === "en" ? "centimeters" : "centímetros";
    return `${small} ${unit}`;
  }
  const wholeWord = WORDS[lang][whole];
  if (!wholeWord || whole > 30) return null;
  if (tenth === 0) return `${wholeWord} ${meterWord(whole, lang)}`;
  const tenthWord = WORDS[lang][tenth];
  if (!tenthWord) return null;
  const sep = lang === "en" ? "point" : lang === "pt" ? "vírgula" : "coma";
  return `${wholeWord} ${sep} ${tenthWord} ${meterWord(2, lang)}`;
}

/**
 * @param cm - Length in centimetres
 * @param lang - Sentence language
 * @param style - How to spell the number
 * @returns The length text, or null when that style cannot spell it
 */
function lengthText(cm: number, lang: CorpusLang, style: Style): string | null {
  if (style === "m") return `${metersLabel(cm, lang)} m`;
  if (style === "cm") return `${cm} cm`;
  if (style === "compact") {
    if (cm % 100 === 0) return `${cm / 100}m`;
    if (cm > 100) return `${Math.floor(cm / 100)}m${String(cm % 100).padStart(2, "0")}`;
    return `${cm}cm`;
  }
  if (style === "verbose") {
    const whole = cm / 100;
    const unit = meterWord(whole === 1 ? 1 : 2, lang);
    return `${metersLabel(cm, lang)} ${unit}`;
  }
  return wordsLength(cm, lang);
}

/**
 * @param widthCm - Width in centimetres
 * @param heightCm - Depth in centimetres
 * @param lang - Sentence language
 * @param style - Number spelling
 * @param join - How the two lengths are connected
 * @returns The size clause, or null when a length cannot be spelled
 */
function boxText(
  widthCm: number,
  heightCm: number,
  lang: CorpusLang,
  style: Style,
  join: Join,
): string | null {
  const width = lengthText(widthCm, lang, style);
  const height = lengthText(heightCm, lang, style);
  if (!width || !height) return null;
  if (join === "by") return `${width} ${lang === "en" ? "by" : "por"} ${height}`;
  if (join === "x") return `${width} x ${height}`;
  if (join === "times") return `${width} × ${height}`;
  if (lang === "en") return `${width} wide and ${height} deep`;
  if (lang === "pt") return `${width} de largura e ${height} de profundidade`;
  return `${width} de ancho y ${height} de fondo`;
}

/**
 * @param cm - Span in centimetres
 * @param lang - Sentence language
 * @param measure - Width or length
 * @param style - Number spelling
 * @returns The one-dimension size clause
 */
function spanText(cm: number, lang: CorpusLang, measure: "wide" | "long", style: Style): string | null {
  const length = lengthText(cm, lang, style);
  if (!length) return null;
  if (lang === "en") return measure === "wide" ? `${length} wide` : `${length} long`;
  if (lang === "pt") return measure === "wide" ? `${length} de largura` : `${length} de comprimento`;
  return measure === "wide" ? `${length} de ancho` : `${length} de largo`;
}

/**
 * @param noun - Placeable noun
 * @returns Size pairs for a box, or an empty list for a span
 */
function pairsFor(noun: Noun): readonly Pair[] {
  if (noun.measure !== "box") return [];
  if (noun.type === "room") return ROOM_PAIRS;
  if (noun.type === "terrain") return TERRAIN_PAIRS;
  return FURNITURE_PAIRS;
}

/**
 * @param text - Sentence whose letters can change and whose digits cannot
 * @param kind - Which word and which edit to apply
 * @returns A mistyped sentence, or null when no word can change
 */
function mutate(text: string, kind: number): string | null {
  const found: { word: string; index: number }[] = [];
  const re = /[A-Za-zÀ-ÿ]{4,}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    found.push({ word: match[0], index: match.index });
  }
  if (found.length === 0) return null;
  const target = found[kind % found.length];
  const chars = Array.from(target.word);
  if (chars.length < 4) return null;
  const mode = kind % 4;
  let next: string;
  if (mode === 0) {
    next = chars.filter((_, index) => index !== 2).join("");
  } else if (mode === 1) {
    const copy = chars.slice();
    const swapped = copy[1];
    copy[1] = copy[2];
    copy[2] = swapped;
    next = copy.join("");
  } else if (mode === 2) {
    next = target.word.normalize("NFD").replace(/\p{M}/gu, "");
    if (next === target.word) next = `${chars[0]}${chars[1]}${chars[1]}${chars.slice(2).join("")}`;
  } else {
    next = `${chars[0]}${chars[1]}${chars[1]}${chars.slice(2).join("")}`;
  }
  if (next === target.word) return null;
  return clean(
    text.slice(0, target.index) + next + text.slice(target.index + target.word.length),
  );
}

/**
 * @param text - Full sentence
 * @param lang - Sentence language
 * @returns The sentence with the leading verb removed
 */
function dropLeading(text: string, lang: CorpusLang): string | null {
  const patterns: Record<CorpusLang, readonly RegExp[]> = {
    en: [/^(?:can you |could you |please |let's )/i, /^(?:add |place |insert |put |create |i need |i want |i would like )/i],
    pt: [/^(?:pode |por favor |favor )/i, /^(?:adiciona |coloca |quero |cria |põe |insere |preciso de |gostaria de )/i],
    es: [/^(?:puedes |podrías |por favor )/i, /^(?:añade |agrega |necesito |pon |crea |quiero |inserta |me gustaría )/i],
  };
  for (const pattern of patterns[lang]) {
    if (!pattern.test(text)) continue;
    const next = clean(text.replace(pattern, ""));
    if (next.length >= 8 && next !== text) return next;
  }
  return null;
}

/**
 * @param noun - Noun being shortened
 * @param lang - Sentence language
 * @returns Article plus the first three letters of the noun
 */
function brokenPhrase(noun: Noun, lang: CorpusLang): string {
  const token = noun.bare[lang].split(" ")[0] ?? noun.bare[lang];
  const stem = Array.from(token).slice(0, 3).join("");
  return `${noun.article[lang]} ${stem}`;
}

/**
 * @param template - Family id
 * @param lang - Sentence language
 * @param text - User sentence
 * @param selection - Selection snapshot
 * @param pattern - How the sentence relates to the command
 * @param response - Expected reply
 * @returns One corpus row
 */
function row(
  template: string,
  lang: CorpusLang,
  text: string,
  selection: CorpusSelection,
  pattern: CorpusPattern,
  response: CorpusResponse,
): CorpusUtterance {
  return { template, lang, text: clean(text), selection, pattern, response };
}

/**
 * @param lang - Sentence language
 * @param index - Mixed-radix combination index
 * @returns A sized add sentence, or null when the size cannot be spelled
 */
function sizedAdd(lang: CorpusLang, index: number): CorpusUtterance | null {
  const item = NOUNS[index % NOUNS.length];
  let rest = Math.floor(index / NOUNS.length);
  const style = STYLES[rest % STYLES.length];
  rest = Math.floor(rest / STYLES.length);
  if (!item || !style) return null;
  if (item.measure === "box") {
    const pairs = pairsFor(item);
    const pair = pairs[rest % pairs.length];
    rest = Math.floor(rest / pairs.length);
    const join = JOINS[rest % JOINS.length];
    rest = Math.floor(rest / JOINS.length);
    const frame = BOX_FRAMES[lang][rest % BOX_FRAMES[lang].length];
    if (!pair || !join || !frame) return null;
    const size = boxText(pair.w, pair.h, lang, style, join);
    if (!size) return null;
    return row(`gen-add-${item.id}`, lang, frame(phrase(item, lang), size), "none", style === "m" && join === "by" ? "exact" : "size_variant", {
      outcome: "execute",
      command: {
        action: "addObject",
        type: item.type,
        name: item.name[lang],
        widthCm: pair.w,
        heightCm: pair.h,
      },
    });
  }
  const span = SPANS[rest % SPANS.length];
  rest = Math.floor(rest / SPANS.length);
  const frame = SPAN_FRAMES[lang][rest % SPAN_FRAMES[lang].length];
  if (span === undefined || !frame) return null;
  const size = spanText(span, lang, item.measure, style);
  if (!size) return null;
  return row(`gen-add-${item.id}`, lang, frame(phrase(item, lang), size), "none", style === "m" ? "exact" : "size_variant", {
    outcome: "execute",
    command: {
      action: "addObject",
      type: item.type,
      name: item.name[lang],
      widthCm: span,
      heightCm: null,
    },
  });
}

/**
 * @param lang - Sentence language
 * @param index - Combination index
 * @returns A resize sentence and the centimetres it asks for
 */
function resizeSpec(lang: CorpusLang, index: number): { text: string; widthCm: number | null; heightCm: number | null } | null {
  const style = STYLES[index % STYLES.length];
  let rest = Math.floor(index / STYLES.length);
  const frame = rest % 8;
  rest = Math.floor(rest / 8);
  const mode = rest % 3;
  rest = Math.floor(rest / 3);
  if (!style) return null;
  if (mode === 0) {
    const pair = ROOM_PAIRS[rest % ROOM_PAIRS.length];
    const join = JOINS[Math.floor(rest / ROOM_PAIRS.length) % JOINS.length];
    if (!pair || !join) return null;
    const size = boxText(pair.w, pair.h, lang, style, join);
    if (!size) return null;
    return { text: resizeLine(lang, size, frame), widthCm: pair.w, heightCm: pair.h };
  }
  const span = SPANS[rest % SPANS.length];
  if (span === undefined) return null;
  const size = spanText(span, lang, mode === 1 ? "wide" : "long", style);
  if (!size) return null;
  return mode === 1
    ? { text: resizeLine(lang, size, frame), widthCm: span, heightCm: null }
    : { text: resizeLine(lang, size, frame), widthCm: null, heightCm: span };
}

/**
 * @param lang - Sentence language
 * @param size - Size clause
 * @param index - Frame index
 * @returns A resize request
 */
function resizeLine(lang: CorpusLang, size: string, index: number): string {
  const frames: Record<CorpusLang, readonly ((size: string) => string)[]> = {
    en: [
      (s) => `make this ${s}`,
      (s) => `resize this to ${s}`,
      (s) => `set this to ${s}`,
      (s) => `change this to ${s}`,
      (s) => `please make this ${s}`,
      (s) => `can you resize this to ${s}?`,
      (s) => `I want this ${s}`,
      (s) => `update this to ${s}`,
    ],
    pt: [
      (s) => `deixa isto com ${s}`,
      (s) => `muda isto para ${s}`,
      (s) => `define isto como ${s}`,
      (s) => `altera isto para ${s}`,
      (s) => `por favor deixa isto com ${s}`,
      (s) => `pode mudar isto para ${s}?`,
      (s) => `quero isto com ${s}`,
      (s) => `ajusta isto para ${s}`,
    ],
    es: [
      (s) => `haz esto de ${s}`,
      (s) => `cambia esto a ${s}`,
      (s) => `define esto como ${s}`,
      (s) => `ajusta esto a ${s}`,
      (s) => `por favor haz esto de ${s}`,
      (s) => `puedes cambiar esto a ${s}?`,
      (s) => `quiero esto de ${s}`,
      (s) => `pon esto de ${s}`,
    ],
  };
  return frames[lang][index % frames[lang].length](size);
}

/**
 * @param degrees - Clockwise delta. Negative is counter-clockwise.
 * @param lang - Sentence language
 * @param words - Use number words when they exist
 * @returns The angle clause
 */
function angleText(degrees: number, lang: CorpusLang, words: boolean): string | null {
  const abs = Math.abs(degrees);
  const spoken = words ? WORDS[lang][abs] : String(abs);
  if (!spoken) return null;
  const left = degrees < 0;
  if (lang === "en") {
    const unit = abs === 1 ? "degree" : "degrees";
    return left
      ? `${spoken} ${unit} counter-clockwise`
      : `${spoken} ${unit} clockwise`;
  }
  if (lang === "pt") {
    return left
      ? `${spoken} graus para a esquerda`
      : `${spoken} graus no sentido horário`;
  }
  return left
    ? `${spoken} grados a la izquierda`
    : `${spoken} grados a la derecha`;
}

/**
 * @param seen - Keys already stored, including the hand-written rows
 * @param lang - Sentence language
 * @param quota - How many new rows this filler must add
 * @param label - Name used when the filler runs out of combinations
 * @param produce - Sentence for one index. Null means skip.
 * @returns The new rows
 */
function fill(
  seen: Set<string>,
  lang: CorpusLang,
  quota: number,
  label: string,
  produce: (index: number) => CorpusUtterance | null,
): CorpusUtterance[] {
  const out: CorpusUtterance[] = [];
  let guard = 0;
  while (out.length < quota && guard < quota * 50) {
    const made = produce(guard);
    guard += 1;
    if (!made) continue;
    const text = clean(made.text);
    if (text.length === 0) continue;
    const id = `${lang}\u0000${text}\u0000${made.selection}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ ...made, text });
  }
  if (out.length < quota) {
    throw new Error(`Only generated ${out.length} of ${quota} ${lang} ${label}`);
  }
  return out;
}

/**
 * @param base - Hand-written rows that must keep their labels
 * @returns Generated rows that bring every language to at least {@link CORPUS_MIN_PER_LANGUAGE}
 */
export function generatedUtterances(base: readonly CorpusUtterance[]): CorpusUtterance[] {
  const seen = new Set(base.map((row) => `${row.lang}\u0000${row.text}\u0000${row.selection}`));
  const out: CorpusUtterance[] = [];
  for (const lang of LANGS) {
    const have = base.filter((row) => row.lang === lang).length;
    const need = CORPUS_MIN_PER_LANGUAGE - have;
    const part = generateLanguage(seen, lang);
    if (part.length < need) {
      throw new Error(`Generated ${part.length} ${lang} rows, need ${need} more than the hand-written set`);
    }
    out.push(...part);
  }
  return out;
}

/**
 * @param seen - Occupied keys
 * @param lang - Sentence language
 * @returns Every generated row for one language
 */
function generateLanguage(seen: Set<string>, lang: CorpusLang): CorpusUtterance[] {
  const boxNouns = NOUNS.filter((item) => item.measure === "box");
  return [
    ...fill(seen, lang, 2500, "sized add", (index) => sizedAdd(lang, index)),
    ...fill(seen, lang, 300, "plain add", (index) => {
      const item = NOUNS[index % NOUNS.length];
      const frame = PLAIN_FRAMES[lang][Math.floor(index / NOUNS.length) % PLAIN_FRAMES[lang].length];
      if (!item || !frame) return null;
      const text = frame(phrase(item, lang));
      return row(`gen-plain-${item.id}`, lang, text, "none", "exact", {
        outcome: "execute",
        command: {
          action: "addObject",
          type: item.type,
          name: item.name[lang],
          widthCm: null,
          heightCm: null,
        },
      });
    }),
    ...fill(seen, lang, 300, "typo add", (index) => {
      const made = sizedAdd(lang, index);
      if (!made || made.response.outcome !== "execute") return null;
      const text = mutate(made.text, index);
      if (!text) return null;
      return row(made.template, lang, text, "none", "typo", made.response);
    }),
    ...fill(seen, lang, 200, "missing add", (index) => {
      const made = sizedAdd(lang, index);
      if (!made || made.response.outcome !== "execute") return null;
      const text = dropLeading(made.text, lang);
      if (!text) return null;
      return row(made.template, lang, text, "none", "missing_word", made.response);
    }),
    ...fill(seen, lang, 40, "add floor", (index) => {
      const verb = FLOOR_VERBS[lang][index % FLOOR_VERBS[lang].length];
      const core = FLOOR_CORES[lang][Math.floor(index / FLOOR_VERBS[lang].length) % FLOOR_CORES[lang].length];
      if (!verb || !core) return null;
      return row("gen-floor-add", lang, `${verb} ${core}`, "none", "exact", {
        outcome: "execute",
        command: { action: "addFloor" },
      });
    }),
    ...fill(seen, lang, 160, "rename floor", (index) => {
      const name = FLOOR_NAMES[lang][index % FLOOR_NAMES[lang].length];
      const frame = RENAME_FLOOR[lang][Math.floor(index / FLOOR_NAMES[lang].length) % RENAME_FLOOR[lang].length];
      if (!name || !frame) return null;
      return row("gen-floor-rename", lang, frame(name), "none", "exact", {
        outcome: "execute",
        command: { action: "renameFloor", name },
      });
    }),
    ...fill(seen, lang, 6, "delete floor", (index) => {
      const lines = FLOOR_DELETE[lang];
      const text = lines[index];
      if (!text) return null;
      return row("gen-floor-delete", lang, text, "none", "exact", {
        outcome: "execute",
        command: { action: "deleteFloor" },
      });
    }),
    ...fill(seen, lang, 420, "resize", (index) => {
      const spec = resizeSpec(lang, index);
      if (!spec) return null;
      return row("gen-resize", lang, spec.text, pick(OBJECT_SELECTIONS, index, 1), "exact", {
        outcome: "execute",
        command: { action: "resize", widthCm: spec.widthCm, heightCm: spec.heightCm },
      });
    }),
    ...fill(seen, lang, 140, "rename", (index) => {
      const name = OBJECT_NAMES[lang][index % OBJECT_NAMES[lang].length];
      const frame = RENAME_OBJECT[lang][Math.floor(index / OBJECT_NAMES[lang].length) % RENAME_OBJECT[lang].length];
      const selection = OBJECT_SELECTIONS[Math.floor(index / (OBJECT_NAMES[lang].length * RENAME_OBJECT[lang].length)) % OBJECT_SELECTIONS.length];
      if (!name || !frame || !selection) return null;
      return row("gen-rename", lang, frame(name), selection, "exact", {
        outcome: "execute",
        command: { action: "rename", name },
      });
    }),
    ...fill(seen, lang, 80, "rotate", (index) => {
      const degrees = DEGREES[index % DEGREES.length];
      const words = Math.floor(index / DEGREES.length) % 2 === 1;
      if (degrees === undefined) return null;
      const angle = angleText(degrees, lang, words);
      if (!angle) return null;
      const frames: Record<CorpusLang, readonly ((angle: string) => string)[]> = {
        en: [
          (a) => `rotate this ${a}`,
          (a) => `turn this ${a}`,
          (a) => `please rotate this ${a}`,
          (a) => `can you turn this ${a}?`,
        ],
        pt: [
          (a) => `gira isto ${a}`,
          (a) => `vira isto ${a}`,
          (a) => `por favor gira isto ${a}`,
          (a) => `pode girar isto ${a}?`,
        ],
        es: [
          (a) => `gira esto ${a}`,
          (a) => `voltea esto ${a}`,
          (a) => `por favor gira esto ${a}`,
          (a) => `puedes girar esto ${a}?`,
        ],
      };
      const frame = frames[lang][Math.floor(index / (DEGREES.length * 2)) % frames[lang].length];
      const selection = OBJECT_SELECTIONS[Math.floor(index / (DEGREES.length * 2 * frames[lang].length)) % OBJECT_SELECTIONS.length];
      if (!frame || !selection) return null;
      return row("gen-rotate", lang, frame(angle), selection, words ? "synonym" : "exact", {
        outcome: "execute",
        command: { action: "rotate", degrees },
      });
    }),
    ...fill(seen, lang, 40, "delete", (index) => {
      const text = DELETE_LINES[lang][index % DELETE_LINES[lang].length];
      const selection = OBJECT_SELECTIONS[Math.floor(index / DELETE_LINES[lang].length) % OBJECT_SELECTIONS.length];
      if (!text || !selection) return null;
      return row("gen-delete", lang, text, selection, "exact", {
        outcome: "execute",
        command: { action: "delete" },
      });
    }),
    ...fill(seen, lang, 40, "duplicate", (index) => {
      const text = DUPLICATE_LINES[lang][index % DUPLICATE_LINES[lang].length];
      const selection = OBJECT_SELECTIONS[Math.floor(index / DUPLICATE_LINES[lang].length) % OBJECT_SELECTIONS.length];
      if (!text || !selection) return null;
      return row("gen-duplicate", lang, text, selection, "exact", {
        outcome: "execute",
        command: { action: "duplicate" },
      });
    }),
    ...fill(seen, lang, 180, "edit typo", (index) => {
      const spec = resizeSpec(lang, index);
      if (!spec) return null;
      const text = mutate(spec.text, index + 1);
      if (!text) return null;
      return row("gen-resize", lang, text, pick(OBJECT_SELECTIONS, index, 1), "typo", {
        outcome: "execute",
        command: { action: "resize", widthCm: spec.widthCm, heightCm: spec.heightCm },
      });
    }),
    ...fill(seen, lang, 80, "suggest typo", (index) => {
      const item = NOUNS[index % NOUNS.length];
      const frame = PLAIN_FRAMES[lang][Math.floor(index / NOUNS.length) % PLAIN_FRAMES[lang].length];
      if (!item || !frame) return null;
      const text = frame(brokenPhrase(item, lang));
      return row(`gen-suggest-${item.id}`, lang, text, "none", "suggest", {
        outcome: "suggest",
        reason: "typo",
        command: {
          action: "addObject",
          type: item.type,
          name: item.name[lang],
          widthCm: null,
          heightCm: null,
        },
      });
    }),
    ...fill(seen, lang, 80, "suggest feet", (index) => {
      const item = boxNouns[index % boxNouns.length];
      const widthFt = FEET_W[Math.floor(index / boxNouns.length) % FEET_W.length];
      const heightFt = FEET_H[Math.floor(index / (boxNouns.length * FEET_W.length)) % FEET_H.length];
      if (!item || widthFt === undefined || heightFt === undefined) return null;
      const frames: Record<CorpusLang, (phrase: string) => string> = {
        en: (n) => `add ${n} ${widthFt} feet by ${heightFt} feet`,
        pt: (n) => `adiciona ${n} de ${widthFt} pés por ${heightFt} pés`,
        es: (n) => `añade ${n} de ${widthFt} pies por ${heightFt} pies`,
      };
      return row(`gen-feet-${item.id}`, lang, frames[lang](phrase(item, lang)), "none", "suggest", {
        outcome: "suggest",
        reason: "unit_conversion",
        command: {
          action: "addObject",
          type: item.type,
          name: item.name[lang],
          widthCm: feetToCm(widthFt),
          heightCm: feetToCm(heightFt),
        },
      });
    }),
    ...fill(seen, lang, 40, "suggest near", (index) => {
      const useRotate = index % 2 === 0;
      const lines = useRotate ? NEAR_ROTATE[lang] : NEAR_DELETE[lang];
      const step = Math.floor(index / 2);
      const text = lines[step % lines.length];
      const selection = OBJECT_SELECTIONS[Math.floor(step / lines.length) % OBJECT_SELECTIONS.length];
      const command: EditorCommand = useRotate
        ? { action: "rotate", degrees: 90 }
        : { action: "delete" };
      return row(useRotate ? "gen-suggest-twist" : "gen-suggest-rid", lang, text, selection, "suggest", {
        outcome: "suggest",
        reason: "near_miss",
        command,
      });
    }),
    ...fill(seen, lang, 80, "clarify selection", (index) => {
      const spec = resizeSpec(lang, index);
      if (!spec) return null;
      return row("gen-clarify-selection", lang, spec.text, "none", "clarify", {
        outcome: "clarify",
        reason: "needs_selection",
      });
    }),
    ...fill(seen, lang, 40, "clarify size", (index) => {
      const text = BIGGER[lang][index % BIGGER[lang].length];
      const selection = OBJECT_SELECTIONS[Math.floor(index / BIGGER[lang].length) % OBJECT_SELECTIONS.length];
      if (!text || !selection) return null;
      return row("gen-clarify-size", lang, text, selection, "clarify", {
        outcome: "clarify",
        reason: "needs_size",
      });
    }),
    ...fill(seen, lang, 30, "clarify angle", (index) => {
      const text = ANGLE_LINES[lang][index % ANGLE_LINES[lang].length];
      const selection = OBJECT_SELECTIONS[Math.floor(index / ANGLE_LINES[lang].length) % OBJECT_SELECTIONS.length];
      if (!text || !selection) return null;
      return row("gen-clarify-angle", lang, text, selection, "clarify", {
        outcome: "clarify",
        reason: "needs_angle",
      });
    }),
    ...fill(seen, lang, 40, "clarify object", (index) => {
      const pair = ROOM_PAIRS[index % ROOM_PAIRS.length];
      const style = STYLES[Math.floor(index / ROOM_PAIRS.length) % STYLES.length];
      const join = JOINS[Math.floor(index / (ROOM_PAIRS.length * STYLES.length)) % JOINS.length];
      if (!pair || !style || !join) return null;
      const size = boxText(pair.w, pair.h, lang, style, join);
      if (!size) return null;
      const frames: Record<CorpusLang, (size: string) => string> = {
        en: (s) => `add something ${s}`,
        pt: (s) => `adiciona uma coisa de ${s}`,
        es: (s) => `añade algo de ${s}`,
      };
      return row("gen-clarify-object", lang, frames[lang](size), "none", "clarify", {
        outcome: "clarify",
        reason: "needs_object",
      });
    }),
    ...fill(seen, lang, 30, "clarify ambiguous", (index) => {
      const text = AMBIGUOUS[lang][index % AMBIGUOUS[lang].length];
      const selection = OBJECT_SELECTIONS[Math.floor(index / AMBIGUOUS[lang].length) % OBJECT_SELECTIONS.length];
      if (!text || !selection) return null;
      return row("gen-clarify-ambiguous", lang, text, selection, "clarify", {
        outcome: "clarify",
        reason: "ambiguous",
      });
    }),
    ...fill(seen, lang, 160, "refuse noun", (index) => {
      const item = REFUSE_NOUNS[index % REFUSE_NOUNS.length];
      const frame = PLAIN_FRAMES[lang][Math.floor(index / REFUSE_NOUNS.length) % PLAIN_FRAMES[lang].length];
      if (!item || !frame) return null;
      return row(`gen-refuse-${item.id}`, lang, frame(phrase(item, lang)), "none", "refuse", {
        outcome: "refuse",
        reason: "unsupported",
      });
    }),
    ...fill(seen, lang, 8, "refuse line", (index) => {
      const line = REFUSE_LINES[lang][index];
      if (!line) return null;
      return row("gen-refuse-line", lang, line.text, "none", "refuse", {
        outcome: "refuse",
        reason: line.reason,
      });
    }),
    ...fill(seen, lang, 12, "help", (index) => {
      const text = HELP_LINES[lang][index];
      if (!text) return null;
      return row("gen-help", lang, text, "none", "refuse", {
        outcome: "refuse",
        reason: "help",
      });
    }),
    ...fill(seen, lang, 110, "junk", (index) => {
      const junk = JUNK[index % JUNK.length];
      const wrap = JUNK_WRAP[lang][Math.floor(index / JUNK.length) % JUNK_WRAP[lang].length];
      if (!junk || !wrap) return null;
      return row("gen-junk", lang, wrap(junk), "none", "refuse", {
        outcome: "refuse",
        reason: "out_of_domain",
      });
    }),
  ];
}
