/** Object classes recognized by the original training corpus. */
export type ObjectType =
  "terrain" | "room" | "furniture" | "wall" | "window" | "door";
/** Plan coordinates and sizes in cm. */
export type Point = { x: number; y: number };
/** Axis-aligned bounds in cm. */
export type Box = Point & { w: number; h: number };
/** Room footprint and interior finish. */
export type Room = Box & {
  height?: number;
  id: string;
  name: string;
  /** A label explicitly requested in a particular language. */
  literalName?: boolean;
  finish: string;
};
/** Movable item with clockwise orientation in degrees. */
export type Item = Box & {
  id: string;
  kind: string;
  /** Ordered floor IDs served by a staircase or elevator. Mirrors share one item ID. */
  stops?: string[];
  /** Direction of the quarter turn on ascent. Omitted for straight stairs. */
  turn?: "left" | "right";
  height?: number;
  angle: number;
  color: string;
};
/** Wall opening with its center in cm and orientation. */
export type Opening = Point & {
  id: string;
  kind: "door" | "window";
  vertical: boolean;
  w: number;
  height?: number;
  flip?: boolean;
};
/** One editable story. */
export type Floor = {
  id: string;
  name: string;
  rooms: Room[];
  items: Item[];
  openings: Opening[];
};
/** A local prototype document. */
export type Project = {
  id: string;
  name: string;
  cover: number;
  floors: Floor[];
  favorite: boolean;
  status: "active" | "archived" | "trash";
  modified: number;
  edited?: boolean;
  planCover?: boolean;
};
/** Centered 3D primitive in plan coordinates with vertical center z, sizes in cm. */
export type Piece = Point & {
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  angle: number;
  shape: "box" | "cylinder" | "ball";
  radius: number;
  /** Shared elevator ID for the moving platform. */
  liftId?: string;
  glass?: boolean;
  /** Structural layer for rendering and wall transparency. */
  layer?:
    "wall" | "frame" | "slab" | "ceiling" | "shaft" | "flight" | "landing";
};

/** A story with a finished floor elevation and distance to the next floor, in cm. */
export type Story = { floor: Floor; elevation: number; rise: number };

/** Whole building, spaced dollhouse levels, or an individual cutaway. */
export type BuildingView = "Building" | "Separated" | "Current floor" | "Walk";

/** A validated local preview. Distances and highlighted strips use cm. */
export interface EditPreview {
  next: Floor;
  error: string;
  affected: { name: string; from: number; to: number }[];
  strips: Box[];
}
/** A selection in the drawing. */
export type Selection = Item | Opening | Room;
/** Supported interface locales. */
export type Locale = "en" | "pt-BR" | "es";
/** Browser inference message returned to the editor. */
export type ModelResult = { raw: string; ms: number };

/** Walk camera orbit in plan cm and radians. Zero distance selects first person. */
export type WalkCamera = Point & {
  height: number;
  yaw: number;
  pitch: number;
  angle: number;
  distance: number;
};

/** A browser revision and its last acknowledged server revision. */
export type Draft = {
  owner: string;
  project: Project;
  version: string;
  base: number;
  dirty: boolean;
};
/** Internal account ID and display label from a verified Google session. */
export type Account = { id: string; email: string };
/** A private project as returned by the sync service. */
export type Remote = { project: Project; revision: number; mutation: string };
