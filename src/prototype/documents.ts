import { z } from "zod";
import type { Project } from "@fp/types";
import { catalog } from "./plan";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const name = z.string().min(1).max(4096);
const measure = z.number().positive().max(100000);
const position = {
  id,
  x: z.number().min(-1000000).max(1000000),
  y: z.number().min(-1000000).max(1000000),
  w: measure,
  height: measure.optional(),
};
const box = { ...position, h: measure };
const color = z.string().regex(/^#[\da-f]{3,8}$/i);
const unique = (entries: { id: string }[]) =>
  new Set(entries.map((a) => a.id)).size === entries.length;
const floor = z
  .strictObject({
    id,
    name,
    rooms: z.array(
      z.strictObject({
        ...box,
        name,
        finish: color,
        literalName: z.boolean().optional(),
      }),
    ),
    openings: z.array(
      z.strictObject({
        ...position,
        kind: z.enum(["door", "window"]),
        vertical: z.boolean(),
        flip: z.boolean().optional(),
      }),
    ),
    items: z.array(
      z
        .strictObject({
          ...box,
          kind: z.string().refine((k) => Object.hasOwn(catalog, k)),
          angle: z.number(),
          color,
          turn: z.enum(["left", "right"]).optional(),
          stops: z.array(id).optional(),
        })
        .refine(
          (i) => !i.turn || (i.kind === "Stairs" && i.w >= 200 && i.h >= 200),
        ),
    ),
  })
  .refine((f) => unique([...f.rooms, ...f.items, ...f.openings]));
/** Validate persisted or imported centimetre documents before rendering. */
export const documentSchema: z.ZodType<Project> = z.strictObject({
  id,
  name,
  cover: z.int().min(-1).max(5),
  favorite: z.boolean(),
  modified: z.number(),
  status: z.enum(["active", "archived", "trash"]),
  edited: z.boolean().optional(),
  planCover: z.boolean().optional(),
  floors: z.array(floor).min(1).refine(unique),
});

/** Salvage independent legacy projects. Never replace unreadable input with samples. */
export function recover(raw: string) {
  const projects: Project[] = [];
  let damaged = false;
  try {
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows)) return { projects, damaged: true };
    const seen = new Set<string>();
    for (const row of rows) {
      const result = documentSchema.safeParse(row);
      if (!result.success || seen.has(result.data.id)) {
        damaged = true;
        continue;
      }
      seen.add(result.data.id);
      projects.push(result.data);
    }
  } catch {
    damaged = true;
  }
  return { projects, damaged };
}
/** Read one native backup or a versioned collection. Reject partial imports. */
export function importProjects(raw: string): Project[] {
  const data: unknown = JSON.parse(raw);
  if (Array.isArray(data)) return z.array(documentSchema).min(1).parse(data);
  const bundle = z.object({
    format: z.literal("forma"),
    version: z.literal(1),
    projects: z.array(documentSchema).min(1),
  });
  if (data && typeof data === "object" && "format" in data)
    return bundle.parse(data).projects;
  return [documentSchema.parse(data)];
}
/** Download a versioned collection or an untouched recovery record. */
export function backup(data: Project[] | string) {
  const raw =
    typeof data === "string"
      ? data
      : JSON.stringify(
          { format: "forma", version: 1, projects: data },
          null,
          2,
        );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([raw], { type: "application/json" }),
  );
  link.download =
    (typeof data === "string"
      ? "forma-recovery"
      : data.length === 1
        ? data[0].name.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80) ||
          "project"
        : "forma-projects") + ".forma.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
