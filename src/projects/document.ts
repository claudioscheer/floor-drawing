/** Pure helpers for plan documents stored on projects. No DOM / fetch. */

import { normalizeObjectType } from "@fp/catalog";
import type {
  Floor,
  Group,
  LabelOffsetsMap,
  PlanDocument,
  PlanExport,
  PlanObject,
} from "@fp/types";
import {
  createDefaultStructure,
  ensureObjectStructure,
  normalizeFloors,
} from "./structure";

/** Normalize one stored plan object. */
function normalizePlanObject(raw: unknown): PlanObject | null {
  if (!raw || typeof raw !== "object") return null;
  const object = { ...(raw as PlanObject & { type: string; locked?: unknown }) };
  delete object.locked;
  const name = typeof object.name === "string" ? object.name : "";
  return {
    ...object,
    type: normalizeObjectType(String(object.type || "room"), name),
    name,
    floorId: typeof object.floorId === "string" ? object.floorId : "",
  } as PlanObject;
}

/** Input needed to build a {@link PlanDocument} from live editor state. */
export interface PlanDocumentSource {
  objects: PlanObject[];
  groups: Group[];
  groupSeq: number;
  floors: Floor[];
  floorSeq: number;
  snapToFloorBelow: boolean;
  labelOffsets: LabelOffsetsMap;
  showDimensionsGlobal: boolean;
  zoom?: number;
  panX?: number;
  panY?: number;
}

/** @returns An empty Ground-floor plan document. */
export function emptyPlanDocument(): PlanDocument {
  const structure = createDefaultStructure();
  return {
    objects: [],
    groups: [],
    groupSeq: 1,
    floors: structure.floors,
    floorSeq: structure.floorSeq,
    snapToFloorBelow: false,
    labelOffsets: {},
    showDimensionsGlobal: false,
  };
}

/** @returns Deep copy of JSON-serializable data. */
function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Snapshot editor fields into a persistable document (no selection).
 * @param source - Live editor fields
 * @returns Deep-cloned plan document
 */
export function buildPlanDocument(source: PlanDocumentSource): PlanDocument {
  return {
    objects: cloneJson(source.objects),
    groups: cloneJson(source.groups),
    groupSeq: Number(source.groupSeq) || 1,
    floors: cloneJson(source.floors || []),
    floorSeq: Number(source.floorSeq) || 1,
    snapToFloorBelow: !!source.snapToFloorBelow,
    labelOffsets: cloneJson(source.labelOffsets || {}),
    showDimensionsGlobal: !!source.showDimensionsGlobal,
    zoom: typeof source.zoom === "number" ? source.zoom : undefined,
    panX: typeof source.panX === "number" ? source.panX : undefined,
    panY: typeof source.panY === "number" ? source.panY : undefined,
  };
}

/**
 * Normalize an unknown API payload into a PlanDocument with safe defaults.
 * @param value - Raw document from API
 * @returns Normalized plan document
 */
export function normalizePlanDocument(value: unknown): PlanDocument {
  const base = emptyPlanDocument();
  if (!value || typeof value !== "object") return base;
  const valueRecord = value as Record<string, unknown>;
  const floors = normalizeFloors(valueRecord.floors);
  let objects = Array.isArray(valueRecord.objects)
    ? (valueRecord.objects as unknown[])
        .map(normalizePlanObject)
        .filter((object): object is PlanObject => object != null)
    : [];
  objects = ensureObjectStructure(objects, floors);
  const maxFloorN = floors.reduce((max, floor) => {
    const numberPart = Number(String(floor.id).replace(/^floor-/, ""));
    return Number.isFinite(numberPart) ? Math.max(max, numberPart) : max;
  }, 0);

  return {
    objects,
    groups: Array.isArray(valueRecord.groups)
      ? (valueRecord.groups as Group[])
      : [],
    groupSeq:
      typeof valueRecord.groupSeq === "number" &&
      Number.isFinite(valueRecord.groupSeq)
        ? valueRecord.groupSeq
        : 1,
    floors,
    floorSeq: Math.max(
      typeof valueRecord.floorSeq === "number" ? valueRecord.floorSeq : 0,
      maxFloorN,
      floors.length
    ),
    snapToFloorBelow: !!valueRecord.snapToFloorBelow,
    labelOffsets:
      valueRecord.labelOffsets &&
      typeof valueRecord.labelOffsets === "object" &&
      !Array.isArray(valueRecord.labelOffsets)
        ? (valueRecord.labelOffsets as LabelOffsetsMap)
        : {},
    showDimensionsGlobal:
      valueRecord.showDimensionsGlobal === undefined
        ? false
        : !!valueRecord.showDimensionsGlobal,
    zoom: typeof valueRecord.zoom === "number" ? valueRecord.zoom : undefined,
    panX: typeof valueRecord.panX === "number" ? valueRecord.panX : undefined,
    panY: typeof valueRecord.panY === "number" ? valueRecord.panY : undefined,
  };
}

/**
 * Build a downloadable export payload from name + document.
 * @param name - Project / plan name
 * @param doc - Plan document
 * @returns Export payload
 */
export function planDocumentToExport(name: string, doc: PlanDocument): PlanExport {
  const labelOffsets = doc.labelOffsets || {};
  return {
    name: name || "floor-plan",
    exportedAt: new Date().toISOString(),
    groups: doc.groups,
    floors: doc.floors,
    snapToFloorBelow: doc.snapToFloorBelow,
    objects: doc.objects.map((object) => {
      const offsets = labelOffsets[object.id] || {
        w: { x: 0, y: 0 },
        h: { x: 0, y: 0 },
        n: { x: 0, y: 0 },
      };
      return {
        ...object,
        dimOffW: { ...offsets.w },
        dimOffH: { ...offsets.h },
        dimOffN: { ...(offsets.n || { x: 0, y: 0 }) },
      };
    }),
    labelOffsets: cloneJson(labelOffsets),
  };
}

/** Result of parsing an exported (or document-shaped) plan JSON file. */
export interface PlanImportResult {
  name: string;
  document: PlanDocument;
}

/**
 * Rebuild labelOffsets from per-object dimOff* fields when the map is missing.
 * Matches what exportPlan embeds on each object.
 * @param objects - Raw export objects
 * @returns Label offsets map
 */
function labelOffsetsFromExportObjects(objects: unknown[]): LabelOffsetsMap {
  const map: LabelOffsetsMap = {};
  for (const raw of objects) {
    if (!raw || typeof raw !== "object") continue;
    const object = raw as Record<string, unknown>;
    const id = typeof object.id === "string" ? object.id : "";
    if (!id) continue;
    const dimOffW =
      object.dimOffW && typeof object.dimOffW === "object"
        ? (object.dimOffW as { x?: number; y?: number })
        : { x: 0, y: 0 };
    const dimOffH =
      object.dimOffH && typeof object.dimOffH === "object"
        ? (object.dimOffH as { x?: number; y?: number })
        : { x: 0, y: 0 };
    const dimOffN =
      object.dimOffN && typeof object.dimOffN === "object"
        ? (object.dimOffN as { x?: number; y?: number })
        : { x: 0, y: 0 };
    map[id] = {
      w: { x: Number(dimOffW.x) || 0, y: Number(dimOffW.y) || 0 },
      h: { x: Number(dimOffH.x) || 0, y: Number(dimOffH.y) || 0 },
      n: { x: Number(dimOffN.x) || 0, y: Number(dimOffN.y) || 0 },
    };
  }
  return map;
}

/**
 * Parse a plan JSON file (export payload or raw document) into name + document.
 * Accepts the shape produced by {@link planDocumentToExport} and normalizes legacy fields.
 * @param raw - Parsed JSON value
 * @returns Import name and normalized document
 * @throws Error when the payload is not a usable plan object
 */
export function planImportFromJson(raw: unknown): PlanImportResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Plan file must be a JSON object");
  }
  const value = raw as Record<string, unknown>;
  const hasObjects = Array.isArray(value.objects);
  const hasFloors = Array.isArray(value.floors) || Array.isArray(value.levels);
  if (!hasObjects && !hasFloors && value.document == null) {
    throw new Error(
      "Plan file is missing plan data (expected objects/floors from Export)"
    );
  }

  // Nested { name, document } is also accepted
  if (
    value.document &&
    typeof value.document === "object" &&
    !Array.isArray(value.document)
  ) {
    const nested = value.document as Record<string, unknown>;
    const name =
      typeof value.name === "string" && value.name.trim()
        ? value.name.trim()
        : "Imported project";
    return {
      name,
      document: normalizePlanDocument(nested),
    };
  }

  const name =
    typeof value.name === "string" && value.name.trim()
      ? value.name.trim()
      : "Imported project";

  let labelOffsets: LabelOffsetsMap | undefined;
  if (
    value.labelOffsets &&
    typeof value.labelOffsets === "object" &&
    !Array.isArray(value.labelOffsets)
  ) {
    labelOffsets = value.labelOffsets as LabelOffsetsMap;
  } else if (Array.isArray(value.objects)) {
    labelOffsets = labelOffsetsFromExportObjects(value.objects);
  }

  // floorSeq may be absent on exports; normalizePlanDocument derives it
  const document = normalizePlanDocument({
    objects: value.objects,
    groups: value.groups,
    groupSeq: value.groupSeq,
    floors: value.floors ?? value.levels,
    floorSeq: value.floorSeq ?? value.levelSeq,
    snapToFloorBelow: value.snapToFloorBelow,
    labelOffsets,
    showDimensionsGlobal: value.showDimensionsGlobal,
    zoom: value.zoom,
    panX: value.panX,
    panY: value.panY,
  });

  return { name, document };
}

/**
 * Parse plan JSON text from a file.
 * @param text - File contents
 * @returns Import name and normalized document
 * @throws Error on invalid JSON or unusable plan shape
 */
export function planImportFromText(text: string): PlanImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new Error("Plan file is not valid JSON");
  }
  return planImportFromJson(parsed);
}
