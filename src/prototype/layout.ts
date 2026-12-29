import type { Floor, Room, Selection } from "@fp/types";
import { furnish } from "./placement";
import { roomNames, roomLanguage } from "./roomNames";
import { empty, openingAt, uid } from "./plan";

const rooms: Record<string, string> = {
  Bedroom: "bedrooms?|quartos?|dormitorios?|recamaras?",
  Office: "(?:home )?offices?|escritorios?|oficinas?",
  Kitchen: "kitchens?|cozinhas?|cocinas?",
  "Living room":
    "living rooms?|salas?(?! de jantar)(?: de estar)?|salon(?:es)?",
  Bathroom: "bathrooms?|banheiros?|banos?",
  "Dining room": "dining rooms?|salas? de jantar|comedores?|comedor",
  Room: "rooms?|comodos?|habitacion(?:es)?",
};
const furniture: Record<string, string> = {
  Bed: "(?:queen |king |double |single )?beds?|camas?",
  Wardrobe: "wardrobes?|guarda[- ]?roupas?|armarios?",
  Desk: "desks?|escrivaninhas?|mesas?(?! de )|escritorios?",
  Sofa: "sofas?|couch(?:es)?",
  Chair: "chairs?|cadeiras?|sillas?",
  Plant: "plants?|plantas?",
  Rug: "rugs?|tapetes?|alfombras?",
  Armchair: "armchairs?|poltronas?|sillon(?:es)?",
  "Coffee table": "coffee tables?|mesas? de centro",
  Nightstand:
    "nightstands?|bedside tables?|mesas? de cabeceira|mesitas? de noche",
  Sink: "sinks?|pias?|fregaderos?",
  Stove: "stoves?|fogao|fogoes|estufas?",
  "Dining table": "dining tables?|mesas? de jantar|mesas? de comedor",
  Bathtub: "bathtubs?|banheiras?|baneras?",
  Toilet: "toilets?|vasos? sanitarios?|inodoros?",
  Counter: "counters?|bancadas?|encimeras?",
  "TV unit": "tv (?:units?|stands?)|racks? de tv|muebles? de tv",
};
// In a kitchen or dining room, an unqualified mesa is a dining table.
function catalogFor(room?: string) {
  if (
    !room ||
    !["Kitchen", "Dining room"].includes(
      listed(normalizeRequest(room), rooms)?.[0] ?? "",
    )
  )
    return furniture;
  return {
    ...furniture,
    Desk: "desks?|escrivaninhas?|escritorios?",
    "Dining table": furniture["Dining table"] + "|mesas?(?! de )",
  };
}
const defaults: Record<string, string[]> = {
  Bedroom: ["Bed", "Nightstand", "Nightstand", "Wardrobe"],
  Office: ["Desk", "Chair", "Plant"],
  Kitchen: ["Counter", "Stove", "Sink"],
  "Living room": ["Sofa", "Coffee table", "Armchair", "Plant"],
  Bathroom: ["Bathtub", "Sink", "Toilet"],
  "Dining room": ["Dining table", "Chair", "Chair", "Chair", "Chair"],
  Room: ["Desk", "Chair"],
};
const counts: Record<string, number> = {
  one: 1,
  two: 2,
  dois: 2,
  duas: 2,
  dos: 2,
  three: 3,
  tres: 3,
  four: 4,
  quatro: 4,
  cuatro: 4,
};
function listed(q: string, dictionary: Record<string, string>, strict = false) {
  const names = Object.keys(dictionary);
  const patterns = names.map((name) => "(" + dictionary[name] + ")");
  const re = new RegExp(
    "\\b(?:(\\d+|" +
      Object.keys(counts).join("|") +
      ")\\s+)?(?:" +
      patterns.join("|") +
      ")\\b",
    "g",
  );
  if (
    strict &&
    q
      .replace(re, "")
      .replace(
        /\b(a|the|an|and|here|aqui|um|uma|o|de|e|un|una|el|la|y|please|por favor|furnished|mobiliad[oa]|amueblad[oa])\b/g,
        "",
      )
      .match(/[a-z0-9]/)
  )
    return;
  const list: string[] = [];
  for (const m of q.matchAll(re)) {
    const count = m[1] ? (counts[m[1]] ?? Number(m[1])) : 1;
    if (count < 1 || list.length + count > 12) return;
    const name = names[m.slice(2).findIndex((v) => v !== undefined)];
    for (let i = 0; i < count; i++) list.push(name);
  }
  return list;
}

/** Recognized imperative phrases for creating a plan element. */
const createVerb =
  /\b(?:add|create|make|build|draw|design|give me|lay out|i need|put|place|install|ponha|coloca|adicion[ae]r?|criar?|crie|desenhe|faca|monte|quero|projete|preciso de|coloque|anade|anadir|crea|crear|construye|dibuja|haz|agrega|quiero|disena|necesito|pon)\b/;
const polite = /\b(?:can you|could you|please|por favor|pode|puedes)\b/g;

/** Resolve an explicit list of catalog names, rejecting unconsumed text. */
export function requestedItems(q: string, floor: Floor, selected?: Room) {
  if (
    selected &&
    /^(?:furnish (?:this|the selected) room|mobilie este comodo|amuebla esta habitacion)[.!?]*$/.test(
      q,
    )
  ) {
    const kind = listed(normalizeRequest(selected.name), rooms)?.[0] ?? "Room";
    const names = [...defaults[kind]];
    for (const i of floor.items) {
      if (
        i.x < selected.x ||
        i.y < selected.y ||
        i.x > selected.x + selected.w ||
        i.y > selected.y + selected.h
      )
        continue;
      const index = names.indexOf(i.kind);
      if (index !== -1) names.splice(index, 1);
    }
    return names.length ? { room: selected, names } : undefined;
  }
  if (!createVerb.test(q)) return;
  const destination = q.match(
    /\s+(?:in|to|inside|no|na|em|en)\s+(?:(?:the|this|my|el|la|o|a) )?([a-z ]+?)[.!?]*$/,
  );
  let room = selected;
  if (destination) {
    const target = destination[1].trim();
    const type = listed(target, rooms, true);
    const candidates = floor.rooms.filter((r) => {
      const label = normalizeRequest(r.name);
      return (
        label === target ||
        (type?.length === 1 && listed(label, rooms, true)?.[0] === type[0])
      );
    });
    if (candidates.length !== 1 || (selected && selected !== candidates[0]))
      return;
    room = candidates[0];
    q = q.slice(0, destination.index);
  }
  const names = listed(
    q.replace(polite, "").replace(createVerb, ""),
    catalogFor(room?.name),
    true,
  );
  return names?.length ? { names, room } : undefined;
}

/** Check explicit object names before changing a selected object. */
export function matchesItem(q: string, s: Selection) {
  if (/\b(stairs|staircase|escadas?|escaleras?)\b/.test(q))
    return "angle" in s && s.kind === "Stairs";
  if (/\b(lift|elevator|elevador|ascensor)\b/.test(q))
    return "angle" in s && s.kind === "Elevator";
  const named = listed(q, furniture);
  const spaces = listed(q, rooms);
  if (!named || !spaces) return false;
  if ("finish" in s) {
    const name = normalizeRequest(
      listed(normalizeRequest(s.name), rooms)?.[0] ?? s.name,
    );
    return (
      named.every((k) => k === "Desk" && name === "office") &&
      spaces.every((k) => k === "Room" || normalizeRequest(k) === name)
    );
  }
  if (named.length)
    return (
      "angle" in s &&
      named.length === 1 &&
      named[0] === s.kind &&
      (!spaces.length ||
        (s.kind === "Desk" && q.includes("escritorio") && spaces.length === 1))
    );
  if (spaces.length) return false;
  // Unknown named objects must not silently resolve to the active selection.
  const noun = q.match(/\b(?:the|el|la|a(?! la\b)|o)\s+([a-z-]+)/)?.[1];
  return (
    !noun ||
    /^(?:selected|selection|chosen|piece|object|item|height|width|depth|size|left|right|window|door|altura|largura|profundidade|tamanho|selecao|objeto|esquerda|direita|janela|porta|ancho|seleccion|izquierda|derecha|ventana|puerta|tamano)$/.test(
      noun,
    )
  );
}

/** Fold accents and case for matching supported vocabulary in all three languages. */
export function normalizeRequest(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(
      /^(\s*(?:add|create)\b.*?)\b(\d+(?:[.,]\d+)?\s*(?:m|cm))\s+wide\s+and\s+(\d+(?:[.,]\d+)?\s*(?:m|cm))\s+deep\b/,
      "$1$2 by $3",
    );
}

const listSeparator =
  /\b(?:with|including|containing|com|incluindo|que tenha|con|incluyendo|que tenga)\b/;
const floorNoun =
  /\b(?:floor|story|storey|level|andar|pavimento|nivel|piso|planta)\b/;

/** Reject spurious layout predictions such as adding a sofa to an existing room. */
export function layoutTarget(request: string) {
  const { command: q } = roomLanguage(request);
  if (
    /\b(to|in|inside|em|no|na|en)\s+(?!(?:(?:a|the|o|um|un|uma|una) )?(?:new|nov[oa]|nuev[oa]) )/.test(
      q,
    ) ||
    /\b(make (this|the|my)|width|wide|depth|deep|height|altura|largura|ancho|rotate|rename|duplicate|paint|delete)\b/.test(
      q,
    )
  )
    return;
  const header = q.split(listSeparator)[0];
  if (
    /\b(floor|story|storey|level|andar|pavimento|nivel|piso)\b|\b(?:otra|nueva|segunda|la) planta\b/.test(
      header,
    ) ||
    /una planta con /.test(q)
  )
    return "addFloor";
  if (listed(q, rooms)?.length) return "addRoom";
  return undefined;
}

/** Build a bounded layout preview from an explicit, normalized request. Sizes are cm. */
export function layout(
  request: string,
  f: Floor,
  sizes: number[],
  floorName: string,
  intent: "addRoom" | "addFloor",
) {
  const { command: q, locale } = roomLanguage(request);
  const floor = intent === "addFloor";
  if (
    sizes.length &&
    (floor ||
      ![2, 3].includes(sizes.length) ||
      sizes.some((n) => n < 80 || n > 3000) ||
      (sizes.length === 3 && (sizes[2] < 220 || sizes[2] > 1000)))
  )
    return;
  const reordered = q.replace(
    /^(.*)\b(?:put|coloque|pon) (.+?) (?:in a new|em um novo|em uma nova|en un nuevo|en una nueva) (.+)$/,
    "$1$3 with $2",
  );
  const parts = reordered.split(listSeparator);
  // Consume the whole header. Unknown shapes, extra floors, unsupported units
  // and leftover commands cannot be represented by a rectangular layout.
  if (!createVerb.test(q)) return;
  const header = parts[0]
    .replace(polite, "")
    .replace(createVerb, "")
    .replace(
      /\b(?:a|an|the|new|furnished|empty|cozy|um|uma|o|novo|nova|mobiliad[oa]|un|una|el|la|nuev[oa]|amueblad[oa])\b/g,
      " ",
    );
  if (floor) {
    if (
      header
        .replace(floorNoun, "")
        .replace(
          /\b(?:entire|second|another|empty|outro|segundo|inteiro|vazio|otra|otro|entero|vaci[oa])\b/g,
          "",
        )
        .match(/[a-z0-9]/)
    )
      return;
  } else {
    const subject = header.replace(/\b(?:by|x|por|that is)\b/g, " ");
    if (listed(subject, rooms, true)?.length !== 1) return;
  }
  const list = parts.slice(1).join(" ");
  const types = listed(
    floor && parts.length > 1 ? list : parts[0],
    rooms,
    floor && parts.length > 1,
  );
  if (!types || (!floor && types.length !== 1)) return;
  const furnished =
    /\b(furnished|mobiliad[oa]|moveis|amueblad[oa]|muebles)\b/.test(q);
  if (floor && !types.length && furnished)
    types.push("Living room", "Kitchen", "Bedroom", "Bathroom");
  const extras =
    list.match(
      /\b(?:doors?|windows?|portas?|janelas?|puertas?|ventanas?)\b/g,
    ) ?? [];
  const requested =
    floor || /^(moveis|muebles)$/.test(list.trim())
      ? []
      : listed(
          extras.length
            ? list.replace(
                /\b(?:doors?|windows?|portas?|janelas?|puertas?|ventanas?)\b/g,
                "",
              )
            : list,
          catalogFor(types[0]),
          true,
        );
  if (
    !requested ||
    (parts.length > 1 &&
      !furnished &&
      !(floor ? types.length : requested.length + extras.length))
  )
    return;

  const next = floor
    ? empty(floorName)
    : {
        ...f,
        rooms: [...f.rooms],
        items: [...f.items],
        openings: [...f.openings],
      };
  const rightmost = next.rooms.reduce<Room | undefined>(
    (a, b) => (!a || a.x + a.w < b.x + b.w ? b : a),
    undefined,
  );
  let x = rightmost ? rightmost.x + rightmost.w : 0;
  const y = rightmost?.y ?? 0;
  for (const name of types) {
    const room: Room = {
      id: uid(),
      name:
        locale === "es"
          ? roomNames[name][1]
          : locale === "pt-BR"
            ? roomNames[name][0]
            : name,
      ...(locale ? { literalName: true } : {}),
      x,
      y,
      w: sizes[0] ?? 450,
      h: sizes[1] ?? 450,
      height: sizes[2],
      finish: ["Kitchen", "Bathroom"].includes(name) ? "#d4d7ce" : "#e1c39d",
    };
    next.rooms.push(room);
    if (floor) {
      const door = openingAt(next, { x, y: y + room.h - 70 }, "door");
      const window = openingAt(next, { x: x + room.w / 2, y }, "window");
      if (!door || !window) return;
      next.openings.push(door, window);
    }
    if (!floor) {
      const wantWindow = extras.some((word) =>
        /window|janela|ventana/.test(word),
      );
      if (
        extras.length > Number(wantWindow) + 1 ||
        extras.some((word) => word.endsWith("s")) ||
        new Set(extras).size !== extras.length
      )
        return;
      const door =
        openingAt(
          next,
          { x, y: y + Math.min(room.h, rightmost?.h ?? room.h) - 65 },
          "door",
        ) ?? openingAt(next, { x: x + room.w / 2, y: y + room.h }, "door");
      if (door) next.openings.push(door);
      else if (extras.length > Number(wantWindow)) return;
      const win = openingAt(next, { x: x + room.w / 2, y }, "window");
      if (win) next.openings.push(win);
      else if (wantWindow) return;
    }
    const objects = requested.length
      ? requested
      : furnished
        ? defaults[name]
        : [];
    const start = next.items.length;
    if (!furnish(next, room, objects, floor ? 123 : 12)) {
      if (floor) return;
      // A compact room may only have room for an entrance on another side.
      const door = next.openings.find(
        (o) => o.kind === "door" && !f.openings.includes(o),
      );
      if (!door) return;
      next.openings = next.openings.filter((o) => o !== door);
      const other = openingAt(
        next,
        { x: x + room.w / 2, y: y + room.h },
        "door",
        75,
      );
      if (!other) return;
      next.openings.push(other);
      next.items.length = start;
      if (!furnish(next, room, objects)) return;
    }
    x += room.w;
  }
  return next;
}
