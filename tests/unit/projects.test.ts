/**
 * Unit tests for @fp/projects (document helpers + API client).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildPlanDocument,
  createDefaultStructure,
  createProject,
  emptyPlanDocument,
  isProjectId,
  isProjectsListPath,
  listProjects,
  normalizePlanDocument,
  parseProjectIdFromPath,
  planDocumentToExport,
  planImportFromJson,
  planImportFromText,
  projectPath,
  PROJECTS_LIST_PATH,
  ProjectsApiError,
} from "@fp/projects";
import type { PlanObject } from "@fp/types";

const structure = createDefaultStructure();

const sampleObject = {
  id: "floor-1",
  type: "room",
  name: "Living room",
  notes: "",
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  rotation: 0,
  labelRotation: 0,
  visible: true,
  groupId: null,
  floorId: structure.floors[0].id,
  opacity: 1,
  showDimensions: false,
  dimOffW: { x: 0, y: 0 },
  dimOffH: { x: 0, y: 0 },
} as PlanObject;

const structureFields = {
  floors: structure.floors,
  floorSeq: structure.floorSeq,
  snapToFloorBelow: false,
};

describe("emptyPlanDocument / normalizePlanDocument", () => {
  it("returns a stable empty document", () => {
    const doc = emptyPlanDocument();
    expect(doc.objects).toEqual([]);
    expect(doc.groups).toEqual([]);
    expect(doc.groupSeq).toBe(1);
    expect(doc.labelOffsets).toEqual({});
    expect(doc.showDimensionsGlobal).toBe(false);
    expect(doc.snapToFloorBelow).toBe(false);
  });

  it("fills defaults for malformed input", () => {
    expect(normalizePlanDocument(null).objects).toEqual([]);
    expect(normalizePlanDocument({ objects: "nope" }).objects).toEqual([]);
    const doc = normalizePlanDocument({
      objects: [sampleObject],
      groups: [{ id: "g1", name: "A", collapsed: false }],
      groupSeq: 3,
      labelOffsets: { "floor-1": { w: { x: 1, y: 2 }, h: { x: 0, y: 0 }, n: { x: 0, y: 0 } } },
      showDimensionsGlobal: true,
      snapToFloorBelow: true,
      zoom: 0.5,
    });
    expect(doc.objects).toHaveLength(1);
    expect(doc.groupSeq).toBe(3);
    expect(doc.showDimensionsGlobal).toBe(true);
    expect(doc.snapToFloorBelow).toBe(true);
    expect(doc.zoom).toBe(0.5);
  });

  it("drops legacy object locks", () => {
    const doc = normalizePlanDocument({
      objects: [{ ...sampleObject, locked: true }],
    });
    expect(doc.objects[0]).not.toHaveProperty("locked");
  });

  it("migrates legacy type floor to room or furniture", () => {
    const doc = normalizePlanDocument({
      objects: [
        { id: "a", type: "floor", name: "Quarto" },
        { id: "b", type: "floor", name: "Sofá" },
      ],
    });
    expect(doc.objects[0].type).toBe("room");
    expect(doc.objects[1].type).toBe("furniture");
    expect(doc.floors.length).toBeGreaterThanOrEqual(1);
    expect(doc.objects[0].floorId).toBeTruthy();
  });

  it("assigns unknown object floors to Ground", () => {
    const doc = normalizePlanDocument({
      objects: [
        {
          id: "t1",
          type: "terrain",
          name: "Lot",
          floorId: "missing",
        },
        {
          id: "r1",
          type: "room",
          name: "Estar",
          floorId: "floor-1",
        },
      ],
      floors: [{ id: "floor-1", name: "Ground", order: 0 }],
    });
    expect(doc.objects[0].floorId).toBe("floor-1");
    expect(doc.objects[1].floorId).toBe("floor-1");
  });

  it("keeps terrain on Ground even when stored on a higher floor", () => {
    const doc = normalizePlanDocument({
      floors: [
        { id: "floor-1", name: "Ground", order: 0 },
        { id: "floor-2", name: "Floor 1", order: 1 },
      ],
      objects: [{ id: "terrain", type: "terrain", name: "Site", floorId: "floor-2" }],
    });
    expect(doc.objects[0].floorId).toBe("floor-1");
  });

  it("seeds a default Ground floor when missing", () => {
    const doc = emptyPlanDocument();
    expect(doc.floors[0].name).toBe("Ground");
  });
});

describe("buildPlanDocument", () => {
  it("clones source fields without selection", () => {
    const objects = [sampleObject];
    const doc = buildPlanDocument({
      objects,
      groups: [],
      groupSeq: 2,
      ...structureFields,
      labelOffsets: {},
      showDimensionsGlobal: true,
      zoom: 0.3,
      panX: 10,
      panY: 20,
    });
    expect(doc.objects).toEqual(objects);
    expect(doc.objects).not.toBe(objects);
    expect(doc.groupSeq).toBe(2);
    expect(doc.floors).toHaveLength(1);
    expect(doc.zoom).toBe(0.3);
    expect(doc.panX).toBe(10);
    expect(doc.panY).toBe(20);
    expect(doc).not.toHaveProperty("selectedId");
  });

  it("clones Alpine-like Proxy arrays (structuredClone cannot)", () => {
    const objects = new Proxy([sampleObject], {
      get(t, p, r) {
        return Reflect.get(t, p, r);
      },
    });
    const doc = buildPlanDocument({
      objects: objects as PlanObject[],
      groups: [],
      groupSeq: 1,
      ...structureFields,
      labelOffsets: {},
      showDimensionsGlobal: false,
    });
    expect(doc.objects).toHaveLength(1);
    expect(doc.objects[0].id).toBe("floor-1");
  });
});

describe("planDocumentToExport", () => {
  it("embeds dim offsets from labelOffsets", () => {
    const doc = buildPlanDocument({
      objects: [sampleObject],
      groups: [],
      groupSeq: 1,
      ...structureFields,
      labelOffsets: {
        "floor-1": {
          w: { x: 5, y: 6 },
          h: { x: 7, y: 8 },
          n: { x: 1, y: 2 },
        },
      },
      showDimensionsGlobal: false,
    });
    const exp = planDocumentToExport("Test Plan", doc);
    expect(exp.name).toBe("Test Plan");
    expect(exp.exportedAt).toMatch(/^\d{4}-/);
    expect(exp.objects[0].dimOffW).toEqual({ x: 5, y: 6 });
    expect(exp.objects[0].dimOffN).toEqual({ x: 1, y: 2 });
    expect(exp.snapToFloorBelow).toBe(false);
  });
});

describe("planImportFromJson / planImportFromText", () => {
  it("round-trips an export payload", () => {
    const doc = buildPlanDocument({
      objects: [sampleObject],
      groups: [{ id: "g1", name: "A", collapsed: false }],
      groupSeq: 2,
      ...structureFields,
      labelOffsets: {
        "floor-1": {
          w: { x: 5, y: 6 },
          h: { x: 0, y: 0 },
          n: { x: 0, y: 0 },
        },
      },
      showDimensionsGlobal: true,
    });
    const exp = planDocumentToExport("Shared Plan", doc);
    const imported = planImportFromJson(exp);
    expect(imported.name).toBe("Shared Plan");
    expect(imported.document.objects).toHaveLength(1);
    expect(imported.document.objects[0].id).toBe("floor-1");
    expect(imported.document.objects[0].type).toBe("room");
    expect(imported.document.floors[0].id).toBe(structure.floors[0].id);
    expect(imported.document.labelOffsets["floor-1"].w).toEqual({ x: 5, y: 6 });
    expect(imported.document.groups).toHaveLength(1);
  });

  it("rebuilds labelOffsets from dimOff fields when map is missing", () => {
    const imported = planImportFromJson({
      name: "Legacy Export",
      objects: [
        {
          ...sampleObject,
          dimOffW: { x: 3, y: 4 },
          dimOffH: { x: 0, y: 0 },
          dimOffN: { x: 1, y: 1 },
        },
      ],
      groups: [],
      floors: structure.floors,
    });
    expect(imported.document.labelOffsets["floor-1"].w).toEqual({ x: 3, y: 4 });
    expect(imported.document.labelOffsets["floor-1"].n).toEqual({ x: 1, y: 1 });
  });

  it("rejects non-object and invalid JSON text", () => {
    expect(() => planImportFromJson(null)).toThrow(/JSON object/);
    expect(() => planImportFromJson([])).toThrow(/JSON object/);
    expect(() => planImportFromJson({ foo: 1 })).toThrow(/missing plan data/);
    expect(() => planImportFromText("{not json")).toThrow(/not valid JSON/);
  });
});

describe("project routes", () => {
  const id = "b2f7b35a-9ad6-4747-a7ed-25c5d8397db6";

  it("builds /projects/:uuid paths", () => {
    expect(projectPath(id)).toBe(`/projects/${id}`);
    expect(PROJECTS_LIST_PATH).toBe("/");
  });

  it("parses project ids from pathnames", () => {
    expect(parseProjectIdFromPath(`/projects/${id}`)).toBe(id);
    expect(parseProjectIdFromPath(`/projects/${id}/`)).toBe(id);
    expect(parseProjectIdFromPath(`/projects/${id.toUpperCase()}`)).toBe(
      id.toUpperCase()
    );
    expect(parseProjectIdFromPath("/projects/not-a-uuid")).toBeNull();
    expect(parseProjectIdFromPath("/")).toBeNull();
    expect(parseProjectIdFromPath("/projects")).toBeNull();
  });

  it("validates UUID shape", () => {
    expect(isProjectId(id)).toBe(true);
    expect(isProjectId("nope")).toBe(false);
  });

  it("detects list paths", () => {
    expect(isProjectsListPath("/")).toBe(true);
    expect(isProjectsListPath("/projects")).toBe(true);
    expect(isProjectsListPath(`/projects/${id}`)).toBe(false);
  });
});

describe("API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("listProjects returns parsed summaries", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify([
            {
              id: "a",
              name: "One",
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-02T00:00:00.000Z",
            },
          ]),
      })
    );
    const list = await listProjects();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("One");
    expect(fetch).toHaveBeenCalledWith("/api/projects");
  });

  it("createProject posts and normalizes document", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify({
            id: "new",
            name: "Untitled project",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
            document: {},
          }),
      })
    );
    const project = await createProject();
    expect(project.id).toBe("new");
    expect(project.document.objects).toEqual([]);
    expect(fetch).toHaveBeenCalledWith(
      "/api/projects",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("throws ProjectsApiError on failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: async () => "",
      })
    );
    await expect(listProjects()).rejects.toBeInstanceOf(ProjectsApiError);
  });
});
