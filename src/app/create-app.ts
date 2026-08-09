/**
 * Alpine.js root application for the floor plan editor.
 * Pure domain logic lives in @fp/* libraries; this module is the Alpine surface.
 *
 * Typing note: the public contract is FloorPlanApp (types.ts). Method bodies are a
 * behavior-preserving port of the Alpine component; DOM event targets and Alpine
 * magic ($refs, $nextTick) are loosely checked here so strictness stays on pure
 * @fp/* libraries. Do not put domain logic in this file without types.
 */
import {
  CATALOG,
  createObject,
  getCatalogList,
  seedIdCounter,
} from "@fp/catalog";
import {
  doorArcPath,
  doorClosedLeafPath,
  doorGeometry,
  doorHingeRect,
  doorLeafPath,
  doorSectorPath,
  doorSymbolPath,
} from "@fp/doors";
import {
  clampOpacity,
  normalizeRotation,
  rectContainsRect,
  rectsIntersect,
  resizeCursorForHandle,
  worldAABB,
} from "@fp/geometry";
import { setupInteract } from "@fp/interact";
import {
  buildPlanDocument,
  createDefaultStructure,
  createProject as apiCreateProject,
  deleteProject as apiDeleteProject,
  duplicateProject as apiDuplicateProject,
  getProject,
  listProjects,
  nextFloorName,
  normalizePlanDocument,
  parseProjectIdFromPath,
  planDocumentToExport,
  planImportFromText,
  PROJECTS_LIST_PATH,
  projectPath,
  updateProject,
} from "@fp/projects";
import { snapPosition } from "@fp/snap";
import { clamp, formatArea, formatLength, pxToUnit, unitToPx } from "@fp/units";
import type { FloorPlanApp } from "./types";
import type {
  EditorTool,
  LayerRow,
  ObjectType,
  PlanDocument,
  PlanObject,
  PlanObjectOverrides,
  StyleMap,
} from "@fp/types";
import { getAppInstance, setAppInstance } from "./instance";

type FloorPlanAppData = Omit<FloorPlanApp, "$nextTick" | "$refs">;

/** Debounce window for project auto-save (ms). */
const SAVE_DEBOUNCE_MS = 1500;

/**
 * Trigger a browser JSON file download.
 * @param payload - JSON-serializable payload
 * @param filenameBase - Base filename without extension
 */
function downloadJson(payload: unknown, filenameBase: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    (filenameBase || "floor-plan").replace(/\s+/g, "-").toLowerCase() +
    ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Narrow an arbitrary tool value to a catalog-backed object type. */
function isObjectType(value: string): value is ObjectType {
  return value in CATALOG;
}

/**
 * Alpine component factory for the floor plan editor.
 * @returns Reactive app data object bound via x-data / Alpine.data
 */
export function floorPlanApp(): FloorPlanApp {
  const app: FloorPlanAppData & ThisType<FloorPlanApp> = {
    objects: [],
    /** Primary selection (inspector). Multi-select lives in selectedIds. */
    selectedId: null,
    selectedIds: [],
    /** Named groups: { id, name, collapsed } */
    groups: [],
    groupSeq: 1,
    /** Building floors (andares). */
    floors: createDefaultStructure().floors,
    floorSeq: 1,
    activeFloorId: createDefaultStructure().floors[0].id,
    /** Whether snapping also considers the immediately lower floor. */
    snapToFloorBelow: false,

    zoom: 0.22,
    panX: 48,
    panY: 16,
    minZoom: 0.15,
    maxZoom: 3,

    planName: "Untitled project",
    /** select | pan | terrain | room | furniture | wall | window | door */
    activeTool: "select",

    /** layout = 2D editor; visualize = Three.js walkthrough */
    viewMode: "layout",
    /** Mobile-only drawer; desktop retains both persistent side panels. */
    mobilePanel: null,
    /** Render the complete stacked project in 3D instead of only the active floor. */
    visualizeAllFloors: false,
    vizLocked: false,
    _visualizer: null,

    /** projects browser vs editor */
    screen: "projects",
    projectId: null,
    projects: [],
    projectsLoading: false,
    projectsError: null,
    saveStatus: "idle",
    _saveTimer: null,
    _saveInFlight: null,
    _bootstrapped: false,

    /** Master switch: when false, hide all size labels regardless of per-object setting */
    showDimensionsGlobal: false,

    /**
     * Label offsets keyed by object id — kept off the object record so drag
     * updates are not clobbered by Alpine re-renders of the objects array.
     * Shape: { [id]: { w: {x,y}, h: {x,y} } }
     */
    labelOffsets: {},

    /** Undo / redo stacks of JSON snapshots */
    historyPast: [],
    historyFuture: [],
    historyLimit: 60,
    _historyPaused: false,

    /** Layers panel drag-reorder state */
    layerDrag: {
      active: false,
      id: null,
      kind: null, // 'object' | 'group'
    },

    palette: getCatalogList(),
    /** Fixed help card (panel overflow clips absolute tips). */
    paletteHoverTip: null,
    /** Whether the floor help popover is open. */
    structureHelpKind: null,

    snapGuides: { v: null, h: null, active: false },

    // Viewport pan (space + drag or middle mouse)
    panState: {
      active: false,
      spaceDown: false,
      startX: 0,
      startY: 0,
      originPanX: 0,
      originPanY: 0,
    },

    // Drag from palette
    paletteDrag: {
      active: false,
      type: null,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      pointerId: null,
    },

    /**
     * Native canvas object drag (not interact.js).
     * Interact starts on the topmost hit target (often a wall pad) and cancels
     * when the pointer leaves it — furniture never moves. We own drag here.
     */
    objectDrag: {
      active: false,
      id: null,
      pointerId: null,
      lastX: 0,
      lastY: 0,
      x: 0,
      y: 0,
      startX: 0,
      startY: 0,
      peers: [],
    },

    // Select-tool drag rectangle, measured in viewport-local CSS pixels.
    marqueeSelection: {
      active: false,
      moved: false,
      additive: false,
      pendingObjectId: null,
      pointerId: null,
      startX: 0,
      startY: 0,
      currentX: 0,
      currentY: 0,
    },

    get selected() {
      if (!this.selectedId) return null;
      return this.objects.find((o) => o.id === this.selectedId) || null;
    },

    init() {
      // Stable handle for interact.js (and tests)
      setAppInstance(this as FloorPlanApp);

      // Wire interact once; project list is the default screen (empty plan until open)
      if (!this._bootstrapped) {
        this._bootstrapped = true;
        this.objects = [];
        this.groups = [];
        this.groupSeq = 1;
        const structure = createDefaultStructure();
        this.floors = structure.floors;
        this.floorSeq = structure.floorSeq;
        this.activeFloorId = structure.floors[0].id;
        this.snapToFloorBelow = false;
        this.selectedIds = [];
        this.selectedId = null;
        void this.bootstrapFromUrl();
      }

      this.$nextTick(() => {
        setupInteract(() => getAppInstance());
      });

      // Space for pan mode (editor only)
      window.addEventListener("keydown", (e) => {
        if (this.screen !== "editor" || this.viewMode !== "layout") return;
        if (e.code === "Space" && !this.isTypingTarget(e.target)) {
          this.panState.spaceDown = true;
          this.$refs.viewport?.classList.add("is-panning");
          e.preventDefault();
        }
      });
      window.addEventListener("keyup", (e) => {
        if (this.viewMode !== "layout") return;
        if (e.code === "Space") {
          this.panState.spaceDown = false;
          if (!this.panState.active) {
            this.$refs.viewport?.classList.remove("is-panning");
          }
        }
      });

      // Browser back/forward: sync editor vs list from the URL
      window.addEventListener("popstate", () => {
        void this.syncFromLocation();
      });

      // Click outside closes structure help popovers
      window.addEventListener(
        "click",
        (e) => {
          if (!this.structureHelpKind) return;
          const t = e.target;
          if (
            t instanceof Element &&
            (t.closest(".structure-help-btn") || t.closest(".palette-tip-fixed"))
          ) {
            return;
          }
          this.hideStructureHelp();
        },
        true
      );

      // Flush pending save on tab close / refresh
      window.addEventListener("beforeunload", () => {
        if (this.projectId && (this.saveStatus === "dirty" || this._saveTimer)) {
          // best-effort: kick a save; browsers limit async work here
          void this.flushSave();
        }
      });
    },

    /**
     * First paint: open `/projects/:uuid` if present, else show the list.
     */
    async bootstrapFromUrl() {
      const id = parseProjectIdFromPath(window.location.pathname);
      if (id) {
        await this.openProject(id, { skipUrl: true });
        // If open failed, openProject already sent us to the list
        return;
      }
      // Unknown deep paths → normalize to home
      if (
        window.location.pathname !== PROJECTS_LIST_PATH &&
        window.location.pathname !== ""
      ) {
        this.replaceUrl(PROJECTS_LIST_PATH, { screen: "projects" });
      }
      await this.loadProjects();
      this.setDocumentTitle(null);
    },

    /**
     * React to popstate / external URL changes.
     */
    async syncFromLocation() {
      const id = parseProjectIdFromPath(window.location.pathname);
      if (id) {
        if (this.projectId === id && this.screen === "editor") return;
        if (this.projectId && this.projectId !== id) {
          await this.flushSave();
        }
        await this.openProject(id, { skipUrl: true });
        return;
      }
      if (this.screen === "projects" && !this.projectId) return;
      await this.backToProjects({ skipUrl: true });
    },

    /**
     * Push or replace the browser URL for a project editor.
     * @param id - Project UUID
     * @param replace - Use replaceState when true
     */
    setProjectUrl(id, replace = false) {
      const path = projectPath(id);
      if (window.location.pathname === path) return;
      const state = { screen: "editor", projectId: id };
      if (replace) this.replaceUrl(path, state);
      else this.pushUrl(path, state);
    },

    /**
     * Set the browser URL to the projects list.
     * @param replace - Use replaceState when true
     */
    setProjectsListUrl(replace = false) {
      const path = PROJECTS_LIST_PATH;
      if (
        window.location.pathname === path ||
        window.location.pathname === ""
      ) {
        return;
      }
      const state = { screen: "projects", projectId: null };
      if (replace) this.replaceUrl(path, state);
      else this.pushUrl(path, state);
    },

    pushUrl(path, state) {
      window.history.pushState(state, "", path);
    },

    replaceUrl(path, state) {
      window.history.replaceState(state, "", path);
    },

    /**
     * Update the tab title for the open plan.
     * @param name - Plan name or null for the list
     */
    setDocumentTitle(name) {
      if (name && String(name).trim()) {
        document.title = `${String(name).trim()} · Floor Plan Editor`;
      } else {
        document.title = "Floor Plan Editor";
      }
    },

    /**
     * Load project list for the browser screen.
     */
    async loadProjects() {
      this.projectsLoading = true;
      this.projectsError = null;
      try {
        this.projects = await listProjects();
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to load projects";
        this.projectsError = msg;
        this.projects = [];
      } finally {
        this.projectsLoading = false;
      }
    },

    /**
     * Create an empty project and open the editor.
     */
    async createProject() {
      this.projectsError = null;
      try {
        const project = await apiCreateProject();
        this.applyPlanDocument(normalizePlanDocument(project.document));
        this.planName = project.name;
        this.projectId = project.id;
        this.historyPast = [];
        this.historyFuture = [];
        this.saveStatus = "saved";
        this.screen = "editor";
        this.viewMode = "layout";
        this.setProjectUrl(project.id);
        this.setDocumentTitle(project.name);
        this.framePlanAfterShow();
      } catch (err) {
        this.projectsError =
          err instanceof Error ? err.message : "Failed to create project";
      }
    },

    /**
     * Open an existing project in the editor.
     * @param id - Project UUID
     * @param opts.skipUrl - When true, do not push/replace history (boot / popstate)
     */
    async openProject(id, opts = {}) {
      this.projectsError = null;
      try {
        const project = await getProject(id);
        this.applyPlanDocument(normalizePlanDocument(project.document));
        this.planName = project.name;
        this.projectId = project.id;
        this.historyPast = [];
        this.historyFuture = [];
        this.saveStatus = "saved";
        this.screen = "editor";
        this.viewMode = "layout";
        if (!opts.skipUrl) this.setProjectUrl(project.id);
        this.setDocumentTitle(project.name);
        this.framePlanAfterShow();
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to open project";
        this.projectsError = msg;
        this.projectId = null;
        this.screen = "projects";
        this.setProjectsListUrl(true);
        this.setDocumentTitle(null);
        await this.loadProjects();
      }
    },

    /**
     * Fit the plan after the editor screen becomes visible.
     * x-show can leave the viewport at 0 size for one frame; retry until laid out.
     */
    framePlanAfterShow() {
      let attempts = 0;
      const run = () => {
        attempts += 1;
        const viewport = this.$refs && this.$refs.viewport;
        const w = viewport ? viewport.getBoundingClientRect().width : 0;
        if (w > 40 || attempts >= 12) {
          this.fitToContent();
          return;
        }
        requestAnimationFrame(run);
      };
      this.$nextTick(() => requestAnimationFrame(run));
    },

    /**
     * Duplicate a project and refresh the list.
     * @param id - Source project UUID
     */
    async duplicateProject(id) {
      this.projectsError = null;
      try {
        await apiDuplicateProject(id);
        await this.loadProjects();
      } catch (err) {
        this.projectsError =
          err instanceof Error ? err.message : "Failed to duplicate project";
      }
    },

    /**
     * Delete a project after confirm.
     * @param id - Project UUID
     */
    async deleteProject(id) {
      const row = this.projects.find((p) => p.id === id);
      const label = row?.name || "this project";
      if (!window.confirm(`Delete “${label}”? This cannot be undone.`)) return;
      this.projectsError = null;
      try {
        await apiDeleteProject(id);
        if (this.projectId === id) {
          this.projectId = null;
          this.screen = "projects";
          this.setProjectsListUrl(true);
          this.setDocumentTitle(null);
        }
        await this.loadProjects();
      } catch (err) {
        this.projectsError =
          err instanceof Error ? err.message : "Failed to delete project";
      }
    },

    /**
     * Export a project from the list as a JSON file download.
     * @param id - Project UUID
     */
    async exportProjectFromList(id) {
      this.projectsError = null;
      try {
        const project = await getProject(id);
        const payload = planDocumentToExport(
          project.name,
          normalizePlanDocument(project.document)
        );
        downloadJson(payload, project.name || "floor-plan");
      } catch (err) {
        this.projectsError =
          err instanceof Error ? err.message : "Failed to export project";
      }
    },

    /**
     * Open a hidden file picker to import an exported plan JSON.
     * Creates a new project (does not overwrite an existing one).
     */
    importPlan() {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "application/json,.json";
      input.style.display = "none";
      input.addEventListener("change", () => {
        const file = input.files && input.files[0];
        input.remove();
        if (!file) return;
        void this.importPlanFromFile(file);
      });
      document.body.appendChild(input);
      input.click();
    },

    /**
     * Import a plan JSON file: create a new project and open it.
     * @param file - Browser File from the picker
     */
    async importPlanFromFile(file) {
      this.projectsError = null;
      try {
        const text = await file.text();
        const { name, document } = planImportFromText(text);
        const project = await apiCreateProject({ name, document });
        this.applyPlanDocument(normalizePlanDocument(project.document));
        this.planName = project.name;
        this.projectId = project.id;
        this.historyPast = [];
        this.historyFuture = [];
        this.saveStatus = "saved";
        this.screen = "editor";
        this.viewMode = "layout";
        this.setProjectUrl(project.id);
        this.setDocumentTitle(project.name);
        this.framePlanAfterShow();
      } catch (err) {
        this.projectsError =
          err instanceof Error ? err.message : "Failed to import plan";
        // Surface errors on projects list even if we were in the editor
        if (this.screen === "editor") {
          // keep editor open; show error via alert as well as projectsError if they go back
          window.alert(
            err instanceof Error ? err.message : "Failed to import plan"
          );
        }
      }
    },

    /**
     * Leave the editor, flush save, and show the project list.
     * @param opts.skipUrl - When true, do not push history (popstate)
     */
    async backToProjects(opts = {}) {
      if (this.viewMode === "visualize") {
        this.stopVisualizer();
        this.viewMode = "layout";
      }
      await this.flushSave();
      this.projectId = null;
      this.screen = "projects";
      this.saveStatus = "idle";
      if (!opts.skipUrl) this.setProjectsListUrl();
      this.setDocumentTitle(null);
      await this.loadProjects();
    },

    /** Debounced save when the plan name is edited. */
    onPlanNameInput() {
      if (!this.projectId) return;
      this.saveStatus = "dirty";
      this.setDocumentTitle(this.planName);
      this.scheduleSave();
    },

    /**
     * Schedule a debounced PUT of the current project.
     */
    scheduleSave() {
      if (!this.projectId) return;
      this.saveStatus = "dirty";
      if (this._saveTimer) clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => {
        this._saveTimer = null;
        void this.flushSave();
      }, SAVE_DEBOUNCE_MS);
    },

    /**
     * Immediately persist the open project (awaits in-flight work).
     */
    async flushSave() {
      if (this._saveTimer) {
        clearTimeout(this._saveTimer);
        this._saveTimer = null;
      }
      if (!this.projectId) return;
      if (this._saveInFlight) {
        await this._saveInFlight;
      }
      // If nothing pending after prior save, skip when already clean
      if (this.saveStatus === "saved" || this.saveStatus === "idle") return;

      const id = this.projectId;
      const name = this.planName || "Untitled project";
      const document = this.buildPlanDocument();
      this.saveStatus = "saving";

      const run = (async () => {
        try {
          await updateProject(id, { name, document });
          // Only mark saved if still open and no newer edit queued mid-flight
          if (this.projectId === id) {
            if (this._saveTimer || this.saveStatus === "dirty") {
              // leave dirty; pending timer will flush again
            } else {
              this.saveStatus = "saved";
            }
          }
        } catch {
          if (this.projectId === id) {
            this.saveStatus = "error";
          }
        }
      })();

      this._saveInFlight = run;
      try {
        await run;
      } finally {
        if (this._saveInFlight === run) this._saveInFlight = null;
      }
    },

    /**
     * Snapshot editor state into a persistable document.
     * @returns PlanDocument
     */
    buildPlanDocument() {
      return buildPlanDocument({
        objects: this.objects,
        groups: this.groups,
        groupSeq: this.groupSeq,
        floors: this.floors,
        floorSeq: this.floorSeq,
        snapToFloorBelow: this.snapToFloorBelow,
        labelOffsets: this.labelOffsets,
        showDimensionsGlobal: this.showDimensionsGlobal,
        zoom: this.zoom,
        panX: this.panX,
        panY: this.panY,
      });
    },

    /**
     * Replace editor state from a loaded document.
     * @param doc - Plan document
     */
    applyPlanDocument(doc: PlanDocument) {
      const data = normalizePlanDocument(doc);
      this._historyPaused = true;
      try {
        this.objects = Array.isArray(data.objects) ? data.objects : [];
        this.groups = Array.isArray(data.groups) ? data.groups : [];
        this.groupSeq = Number(data.groupSeq) || 1;
        this.floors = data.floors;
        this.floorSeq = data.floorSeq;
        this.activeFloorId = data.floors[0]?.id || null;
        this.snapToFloorBelow = !!data.snapToFloorBelow;
        this.labelOffsets =
          data.labelOffsets && typeof data.labelOffsets === "object"
            ? data.labelOffsets
            : {};
        this.showDimensionsGlobal = !!data.showDimensionsGlobal;
        if (typeof data.zoom === "number") this.zoom = data.zoom;
        if (typeof data.panX === "number") this.panX = data.panX;
        if (typeof data.panY === "number") this.panY = data.panY;
        this.selectedId = null;
        this.selectedIds = [];
        this.snapGuides = { v: null, h: null, active: false };
        seedIdCounter(this.objects);
      } finally {
        this.$nextTick(() => {
          this._historyPaused = false;
        });
      }
    },

    /** @returns Objects on the active building floor. */
    visibleObjects() {
      const floorId = this.activeFloorId;
      if (!floorId) return this.objects;
      return this.objects.filter((object) => object.floorId === floorId);
    },

    /** @returns The floor immediately below the active floor, if one exists. */
    floorBelow() {
      const active = this.floors.find((floor) => floor.id === this.activeFloorId);
      if (!active) return null;
      return this.floors
        .filter((floor) => floor.order < active.order)
        .sort((a, b) => b.order - a.order)[0] || null;
    },

    /** @returns Visible objects on the floor immediately below the active floor. */
    referenceObjects() {
      const floor = this.floorBelow();
      if (!floor) return [];
      return this.objects.filter(
        (object) => object.floorId === floor.id && object.visible !== false
      );
    },

    /** @returns Objects available as snap partners for the active floor. */
    snapPartners() {
      const current = this.visibleObjects();
      return this.snapToFloorBelow ? current.concat(this.referenceObjects()) : current;
    },

    /** @returns Whether terrain may be placed on the active floor. */
    canPlaceTerrain() {
      const floor = this.floors.find((item) => item.id === this.activeFloorId);
      if (!floor) return false;
      return !this.floors.some((item) => item.order < floor.order);
    },

    /**
     * Enable or disable snapping to the immediately lower floor.
     * @param enabled - Whether lower-floor snap targets should be included
     */
    setSnapToFloorBelow(enabled) {
      const next = !!enabled && !!this.floorBelow();
      if (next === this.snapToFloorBelow) return;
      this.pushHistory();
      this.snapToFloorBelow = next;
      this.scheduleSave();
    },

    /**
     * Switch the active building floor.
     * @param floorId - Floor id
     */
    setActiveFloor(floorId) {
      if (!floorId || floorId === this.activeFloorId) return;
      if (!this.floors.some((floor) => floor.id === floorId)) return;
      this.activeFloorId = floorId;
      if (this.activeTool === "terrain" && !this.canPlaceTerrain()) {
        this.setTool("select");
      }
      this.clearSelection();
      this.framePlanAfterShow();
      if (this.viewMode === "visualize" && this._visualizer) {
        this.rebuildVisualizer();
      }
    },

    /** Add a floor above the highest existing floor. */
    addFloor() {
      this.pushHistory();
      this.floorSeq = (this.floorSeq || 0) + 1;
      const id = "floor-" + this.floorSeq;
      this.floors = this.floors.concat([{
        id,
        name: nextFloorName(this.floors),
        order: this.floors.reduce((max, floor) => Math.max(max, floor.order), -1) + 1,
      }]);
      this.activeFloorId = id;
      this.clearSelection();
      this.scheduleSave();
    },

    /** Duplicate the active floor and all objects on it. */
    duplicateActiveFloor() {
      const sourceFloorId = this.activeFloorId;
      if (!sourceFloorId || !this.floors.some((floor) => floor.id === sourceFloorId)) return;
      this.pushHistory();
      this.floorSeq = (this.floorSeq || 0) + 1;
      const floorId = "floor-" + this.floorSeq;
      const floor = {
        id: floorId,
        name: nextFloorName(this.floors),
        order: this.floors.reduce((max, item) => Math.max(max, item.order), -1) + 1,
      };
      const nextOffsets = { ...(this.labelOffsets || {}) };
      const clones = this.objects
        .filter(
          (object) =>
            object.floorId === sourceFloorId && object.type !== "terrain"
        )
        .map((source) => {
          const clone = createObject(source.type, {
            name: source.name,
            notes: source.notes ?? "",
            x: source.x,
            y: source.y,
            width: source.width,
            height: source.height,
            rotation: source.rotation,
            labelRotation: source.labelRotation,
            visible: source.visible !== false,
            groupId: null,
            floorId,
            opacity: source.opacity,
            showDimensions: source.showDimensions !== false,
            hinge: source.type === "door" ? source.hinge || "start" : undefined,
            opens: source.type === "door" ? source.opens || "neg" : undefined,
          });
          const offsets = this.labelOffsets && this.labelOffsets[source.id];
          if (offsets) nextOffsets[clone.id] = JSON.parse(JSON.stringify(offsets));
          return clone;
        });
      this.floors = this.floors.concat([floor]);
      this.objects = this.objects.concat(clones);
      this.labelOffsets = nextOffsets;
      this.activeFloorId = floorId;
      this.clearSelection();
      this.scheduleSave();
      this.framePlanAfterShow();
    },

    /**
     * Rename a floor.
     * @param floorId - Floor id
     * @param name - New name
     */
    renameFloor(floorId, name) {
      const floor = this.floors.find((item) => item.id === floorId);
      if (!floor) return;
      const next = String(name || "").trim() || floor.name;
      if (next === floor.name) return;
      this.pushHistory();
      floor.name = next;
      this.scheduleSave();
    },

    /**
     * Delete a floor and its objects, retaining at least one floor.
     * @param floorId - Floor id
     */
    deleteFloor(floorId) {
      if (this.floors.length <= 1 || !floorId) return;
      const floor = this.floors.find((item) => item.id === floorId);
      if (!floor || !this.floors.some((item) => item.order < floor.order)) return;
      if (!floor || !window.confirm(`Delete floor “${floor.name}” and everything on it?`)) return;
      this.pushHistory();
      this.objects = this.objects.filter((object) => object.floorId !== floorId);
      this.floors = this.floors.filter((item) => item.id !== floorId);
      if (this.activeFloorId === floorId) this.activeFloorId = this.floors[0]?.id || null;
      this.clearSelection();
      this.scheduleSave();
      this.framePlanAfterShow();
    },

    /** Label for the save-status chip. */
    saveStatusLabel() {
      switch (this.saveStatus) {
        case "dirty":
          return "Unsaved changes…";
        case "saving":
          return "Saving…";
        case "saved":
          return "Saved";
        case "error":
          return "Save failed";
        default:
          return "";
      }
    },

    /**
     * Format an ISO timestamp for the project list.
     * @param iso - ISO date string
     * @returns Locale short datetime
     */
    formatProjectDate(iso) {
      if (!iso) return "";
      try {
        const d = new Date(iso);
        return d.toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        });
      } catch {
        return iso;
      }
    },

    /**
     * Switch between 2D layout and 3D visualize modes.
     * @param mode - "layout" | "visualize"
     */
    setViewMode(mode) {
      const next = mode === "visualize" ? "visualize" : "layout";
      if (next === this.viewMode) return;
      this.viewMode = next;
      this.mobilePanel = null;
      if (next === "visualize") {
        this.$nextTick(() => {
          void this.startVisualizer();
        });
      } else {
        this.stopVisualizer();
      }
    },

    /**
     * Toggle a mobile editor panel without taking space from the drawing canvas.
     * @param panel - The panel to reveal, or hide when it is already open.
     */
    toggleMobilePanel(panel) {
      this.mobilePanel = this.mobilePanel === panel ? null : panel;
    },

    /**
     * Switch the 3D scene between the active floor and the complete project.
     * @param enabled - Render all floors when true
     */
    setVisualizeAllFloors(enabled) {
      const next = !!enabled;
      if (next === this.visualizeAllFloors) return;
      this.visualizeAllFloors = next;
      if (this.viewMode === "visualize" && this._visualizer) {
        this.rebuildVisualizer();
      }
    },

    /** Rebuild the 3D scene using the selected visualization scope. */
    rebuildVisualizer() {
      if (!this._visualizer) return;
      this._visualizer.rebuild(this.objects, this.floors, {
        activeFloorId: this.activeFloorId,
        allFloors: this.visualizeAllFloors,
      });
    },

    /** Lazy-load Three.js visualizer on first enter (keeps layout bundle small). */
    async startVisualizer() {
      const mount = this.$refs.vizMount;
      if (!mount) return;
      if (!this._visualizer) {
        const { createVisualizer } = await import("@fp/visualizer");
        this._visualizer = createVisualizer(mount, {
          onLockChange: (locked) => {
            this.vizLocked = locked;
          },
        });
      }
      this.rebuildVisualizer();
      this._visualizer.start();
      this.vizLocked = this._visualizer.isLocked();
    },

    stopVisualizer() {
      if (this._visualizer) {
        this._visualizer.stop();
      }
      this.vizLocked = false;
    },

    isTypingTarget(el) {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
    },

    worldStyle() {
      return {
        transform: `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`,
      };
    },

    /** Soft dot grid locked to world axes (Maket-style). */
    viewportGridStyle() {
      const z = this.zoom || 1;
      // ~10 cm dots at scale; keep readable when zoomed out
      const step = Math.max(8, 10 * z);
      return {
        backgroundSize: `${step}px ${step}px`,
        backgroundPosition: `${this.panX}px ${this.panY}px`,
      };
    },

    objectStyle(obj) {
      const rot = normalizeRotation(obj.rotation);
      const idx = this.objects.findIndex((o) => o.id === obj.id);
      // Paint order: later array index = higher z (reorderable in Layers)
      const zBase = CATALOG[obj.type]?.z ?? 1;
      let opacity = clampOpacity(
        obj.opacity === undefined ? 1 : obj.opacity
      );
      const selected = this.isSelected(obj.id);
      // Selected objects float above siblings so outline is never buried
      const z = selected
        ? 500000 + Math.max(0, idx)
        : zBase * 1000 + Math.max(0, idx);
      // Canvas world is CSS-scaled by zoom — thicken chrome so it stays readable
      const invZ = 1 / Math.max(0.15, this.zoom || 1);
      // Screen-space hit padding for thin walls/windows/doors (~14px on screen)
      const hitPad =
        obj.type === "window" || obj.type === "door" || obj.type === "wall"
          ? Math.max(10, Math.round(14 * invZ))
          : 0;
      const style: StyleMap = {
        left: obj.x + "px",
        top: obj.y + "px",
        width: obj.width + "px",
        height: obj.height + "px",
        transformOrigin: "center center",
        // CSS var so inner labels can counter-rotate and stay upright
        "--obj-rot": rot + "deg",
        "--hit-pad": hitPad ? hitPad + "px" : "0px",
        "--resize-cursor-n": resizeCursorForHandle("n", rot),
        "--resize-cursor-s": resizeCursorForHandle("s", rot),
        "--resize-cursor-e": resizeCursorForHandle("e", rot),
        "--resize-cursor-w": resizeCursorForHandle("w", rot),
        "--resize-cursor-ne": resizeCursorForHandle("ne", rot),
        "--resize-cursor-nw": resizeCursorForHandle("nw", rot),
        "--resize-cursor-se": resizeCursorForHandle("se", rot),
        "--resize-cursor-sw": resizeCursorForHandle("sw", rot),
        zIndex: String(z),
        display: obj.visible === false ? "none" : null,
        opacity: String(opacity),
      };
      if (rot) {
        style.transform = "rotate(" + rot + "deg)";
      } else {
        style.transform = "none";
      }
      if (selected) {
        // Maket-style: solid blue outline (zoom-compensated)
        const o = Math.max(2, Math.round(2.25 * invZ));
        style.outline = o + "px solid #2f6fed";
        style.outlineOffset = "0px";
        // Light blue selection fill for rooms / terrain / large areas
        if (
          obj.type === "room" ||
          obj.type === "furniture" ||
          obj.type === "terrain"
        ) {
          style.backgroundColor = "rgba(59, 130, 246, 0.18)";
        } else if (obj.type === "window" || obj.type === "door") {
          style.backgroundColor = "rgba(147, 197, 253, 0.55)";
        }
      }
      return style;
    },

    /**
     * Style a lower-floor object as a non-interactive drafting reference.
     * @param obj - Object from the floor immediately below
     * @returns CSS style map
     */
    referenceObjectStyle(obj) {
      const style = this.objectStyle(obj);
      style.opacity = String(clampOpacity(obj.opacity === undefined ? 1 : obj.opacity) * 0.24);
      style.zIndex = String((CATALOG[obj.type]?.z ?? 1) * 1000);
      style.pointerEvents = "none";
      return style;
    },

    /** Opacity as 0–100 for the inspector. */
    opacityPercent(obj) {
      if (!obj) return 100;
      return Math.round(clampOpacity(obj.opacity === undefined ? 1 : obj.opacity) * 100);
    },

    /**
     * Set opacity from 0–100%. Pass withHistory=false while dragging the slider
     * (call pushHistory once on pointerdown instead).
     */
    setOpacityPercent(value, withHistory) {
      const ids =
        this.selectedIds && this.selectedIds.length
          ? this.selectedIds.slice()
          : this.selectedId
            ? [this.selectedId]
            : [];
      if (!ids.length) return;
      const n = Number(value);
      const pct = Number.isFinite(n) ? n : 100;
      const opacity = clampOpacity(pct / 100);
      if (withHistory !== false) this.pushHistory();
      for (const id of ids) {
        this.patchObject(id, { opacity });
      }
    },

    objectClass(obj) {
      const classes = ["fp-object--" + obj.type];
      if (this.isSelected(obj.id)) classes.push("is-selected");
      if (this.snapGuides.active && this.selectedId === obj.id) classes.push("is-snapping");
      if (this.dimsVisible(obj)) classes.push("has-dims");
      if (obj.visible === false) classes.push("is-hidden");
      // Orientation: glass banding (window) + hit-pad axis (window/door/wall)
      if (obj.type === "window" || obj.type === "door" || obj.type === "wall") {
        classes.push(obj.width >= obj.height ? "is-horizontal" : "is-vertical");
      }
      return classes.join(" ");
    },

    /** @returns CSS classes for a lower-floor reference object. */
    referenceObjectClass(obj) {
      const classes = ["fp-object--" + obj.type, "fp-object--reference"];
      if (obj.type === "window" || obj.type === "door" || obj.type === "wall") {
        classes.push(obj.width >= obj.height ? "is-horizontal" : "is-vertical");
      }
      return classes.join(" ");
    },

    /** Degrees 0–359 for the selected object. */
    normalizeRotation(value) {
      return normalizeRotation(value);
    },

    /** Nudge selected rotation (degrees). One history step per call. */
    nudgeRotation(delta) {
      if (!this.selected) return;
      const cur = normalizeRotation(this.selected.rotation);
      const d = Number(delta);
      this.updateSelected({
        rotation: normalizeRotation(cur + (Number.isFinite(d) ? d : 0)),
      });
    },

    setRotation(value) {
      if (!this.selected) return;
      this.updateSelected({ rotation: normalizeRotation(value) });
    },

    setLabelRotation(value) {
      if (!this.selected) return;
      this.updateSelected({
        labelRotation: normalizeRotation(value),
      });
    },

    nudgeLabelRotation(delta) {
      if (!this.selected) return;
      const cur = normalizeRotation(this.selected.labelRotation);
      const d = Number(delta);
      this.updateSelected({
        labelRotation: normalizeRotation(
          cur + (Number.isFinite(d) ? d : 0)
        ),
      });
    },

    /** Align center label with the floor's own rotation (e.g. 45° parking text). */
    matchLabelToObject() {
      if (!this.selected) return;
      this.setLabelRotation(this.selected.rotation || 0);
    },

    /**
     * Floor/terrain center label. labelRotation is world degrees (0 = upright);
     * converted to local space inside the CSS-rotated object.
     */
    labelStyle(obj) {
      const objRot = normalizeRotation(obj.rotation);
      const labelRot = normalizeRotation(obj.labelRotation);
      const local = normalizeRotation(labelRot - objRot);
      return {
        transform: "translate(-50%, -50%) rotate(" + local + "deg)",
      };
    },

    dimsGroupClass(obj) {
      const parts = [];
      if (this.dimsVisible(obj)) parts.push("is-on");
      else parts.push("is-off");
      if (this.isSelected(obj.id)) parts.push("is-selected-dims");
      return parts.join(" ");
    },

    /**
     * Size labels: always on for the selected object (Maket-style);
     * otherwise require global toggle + per-object flag.
     */
    dimsVisible(obj) {
      if (!obj) return false;
      if (obj.visible === false) return false;
      if (this.isSelected(obj.id)) return true;
      if (!this.showDimensionsGlobal) return false;
      return obj.showDimensions !== false;
    },

    /** UI title for an object; walls are never named in the UI. */
    objectDisplayName(obj) {
      if (!obj) return "";
      if (obj.type === "wall") return "Wall";
      return (obj.name && String(obj.name).trim()) || obj.type;
    },

    doorObjects() {
      return this.visibleObjects().filter(
        (o) => o.type === "door" && o.visible !== false
      );
    },

    /** @returns Visible doors from the lower-floor reference. */
    referenceDoorObjects() {
      return this.referenceObjects().filter((object) => object.type === "door");
    },

    doorIsHorizontal(obj) {
      return !!obj && obj.width >= obj.height;
    },

    doorHingeStartLabel(obj) {
      return this.doorIsHorizontal(obj) ? "Left" : "Top";
    },

    doorHingeEndLabel(obj) {
      return this.doorIsHorizontal(obj) ? "Right" : "Bottom";
    },

    doorOpensNegLabel(obj) {
      return this.doorIsHorizontal(obj) ? "Up" : "Left";
    },

    doorOpensPosLabel(obj) {
      return this.doorIsHorizontal(obj) ? "Down" : "Right";
    },

    /** World-positioned SVG; paths are local 0..box inside it. */
    doorSwingStyle(obj) {
      const g = doorGeometry(obj);
      const opacity = clampOpacity(
        obj.opacity === undefined ? 1 : obj.opacity
      );
      return {
        left: g.minX + "px",
        top: g.minY + "px",
        width: g.boxW + "px",
        height: g.boxH + "px",
        opacity: String(opacity),
      };
    },

    doorSwingViewBox(obj) {
      const g = doorGeometry(obj);
      return "0 0 " + g.boxW + " " + g.boxH;
    },

    doorSymbolPath(obj) {
      return doorSymbolPath(obj);
    },

    doorSectorPath(obj) {
      return doorSectorPath(obj);
    },

    doorArcPath(obj) {
      return doorArcPath(obj);
    },

    doorLeafPath(obj) {
      return doorLeafPath(obj);
    },

    doorClosedLeafPath(obj) {
      return doorClosedLeafPath(obj);
    },

    doorHingeRect(obj) {
      return doorHingeRect(obj);
    },

    /** Size label text (meters, two decimals, e.g. "3.60 m"). */
    formatSize(n) {
      return formatLength(n, "m");
    },

    /** Floor area in m² from width × height (world px). */
    formatObjectArea(obj) {
      if (!obj) return "";
      const w = Number(obj.width) || 0;
      const h = Number(obj.height) || 0;
      return formatArea(w * h);
    },

    /** Numeric meters for property fields (two decimals). */
    formatMeters(n) {
      return pxToUnit(n, "m").toFixed(2);
    },

    /** Parse meters input → world pixels. */
    metersToPx(value) {
      return unitToPx(Number(value) || 0, "m");
    },

    ensureLabelOffset(id) {
      if (!this.labelOffsets[id]) {
        this.labelOffsets[id] = {
          w: { x: 0, y: 0 },
          h: { x: 0, y: 0 },
          n: { x: 0, y: 0 },
        };
      } else if (!this.labelOffsets[id].n) {
        this.labelOffsets[id] = {
          ...this.labelOffsets[id],
          n: { x: 0, y: 0 },
        };
      }
      return this.labelOffsets[id];
    },

    getLabelOffset(id, axis) {
      const entry = this.ensureLabelOffset(id);
      if (axis === "w") return entry.w;
      if (axis === "h") return entry.h;
      return entry.n;
    },

    setLabelOffset(id, axis, x, y) {
      const entry = this.ensureLabelOffset(id);
      // Replace whole entry so Alpine always sees a change
      this.labelOffsets[id] = {
        w: axis === "w" ? { x: x, y: y } : { x: entry.w.x, y: entry.w.y },
        h: axis === "h" ? { x: x, y: y } : { x: entry.h.x, y: entry.h.y },
        n: axis === "n" ? { x: x, y: y } : { x: entry.n.x, y: entry.n.y },
      };
    },

    /** Door / window name as a canvas badge (same style family as sizes). */
    showsNameBadge(obj) {
      return !!obj && (obj.type === "door" || obj.type === "window");
    },

    nameBadgeText(obj) {
      if (!obj) return "";
      const name = obj.name && String(obj.name).trim();
      if (name) return name;
      return obj.type === "door" ? "Door" : "Window";
    },

    /** Default anchor on the object edge (world AABB; rotation-aware). */
    dimAnchor(obj, axis) {
      const box = worldAABB(obj);
      if (axis === "n") {
        return { x: box.x + box.width / 2, y: box.y };
      }
      if (axis === "w") {
        return { x: box.x + box.width / 2, y: box.y + box.height };
      }
      return { x: box.x + box.width, y: box.y + box.height / 2 };
    },

    /** Default resting point for the badge (outside edges — Maket-style). */
    dimDefaultPos(obj, axis) {
      const box = worldAABB(obj);
      const invZ = 1 / Math.max(0.2, this.zoom || 1);
      const gap = Math.max(14, Math.round(16 * invZ * 0.35));
      if (axis === "n") {
        return { x: box.x + box.width / 2, y: box.y - gap };
      }
      if (axis === "w") {
        return { x: box.x + box.width / 2, y: box.y + box.height + gap };
      }
      return { x: box.x + box.width + gap, y: box.y + box.height / 2 };
    },

    /** Badge center in world coordinates. */
    dimBadgePos(obj, axis) {
      const base = this.dimDefaultPos(obj, axis);
      const off = this.getLabelOffset(obj.id, axis);
      return { x: base.x + (off.x || 0), y: base.y + (off.y || 0) };
    },

    dimBadgeStyle(obj, axis) {
      const p = this.dimBadgePos(obj, axis);
      return {
        left: p.x + "px",
        top: p.y + "px",
      };
    },

    dimAnchorStyle(obj, axis) {
      const a = this.dimAnchor(obj, axis);
      return {
        left: a.x + "px",
        top: a.y + "px",
      };
    },

    /**
     * Dimension bar + ticks (Maket-style): full edge length outside the object,
     * with short extension ticks at both ends.
     */
    dimBarStyle(obj, axis) {
      const box = worldAABB(obj);
      const invZ = 1 / Math.max(0.2, this.zoom || 1);
      const gap = Math.max(14, Math.round(16 * invZ * 0.35));
      const stroke = Math.max(1.25, 1.5 * invZ * 0.45);
      if (axis === "w") {
        return {
          left: box.x + "px",
          top: box.y + box.height + gap + "px",
          width: box.width + "px",
          height: stroke + "px",
        };
      }
      if (axis === "h") {
        return {
          left: box.x + box.width + gap + "px",
          top: box.y + "px",
          width: stroke + "px",
          height: box.height + "px",
        };
      }
      return { display: "none" };
    },

    dimTickStyle(obj, axis, which) {
      const box = worldAABB(obj);
      const invZ = 1 / Math.max(0.2, this.zoom || 1);
      const gap = Math.max(14, Math.round(16 * invZ * 0.35));
      const tick = Math.max(6, Math.round(8 * invZ * 0.4));
      const stroke = Math.max(1.25, 1.5 * invZ * 0.45);
      if (axis === "w") {
        const x = which === "start" ? box.x : box.x + box.width;
        return {
          left: x - stroke / 2 + "px",
          top: box.y + box.height + gap - tick / 2 + "px",
          width: stroke + "px",
          height: tick + "px",
        };
      }
      if (axis === "h") {
        const y = which === "start" ? box.y : box.y + box.height;
        return {
          left: box.x + box.width + gap - tick / 2 + "px",
          top: y - stroke / 2 + "px",
          width: tick + "px",
          height: stroke + "px",
        };
      }
      return { display: "none" };
    },

    /** Thin line from object edge anchor to badge (legacy link for name badges). */
    dimLeaderStyle(obj, axis) {
      const a = this.dimAnchor(obj, axis);
      const b = this.dimBadgePos(obj, axis);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      return {
        left: a.x + "px",
        top: a.y + "px",
        width: len + "px",
        transform: "rotate(" + angle + "deg)",
      };
    },

    resetDimOffsets(id) {
      if (!id) return;
      this.pushHistory();
      this.labelOffsets[id] = {
        w: { x: 0, y: 0 },
        h: { x: 0, y: 0 },
        n: { x: 0, y: 0 },
      };
    },

    setAllDimensions(on) {
      this.pushHistory();
      this.showDimensionsGlobal = true;
      for (const o of this.objects) {
        o.showDimensions = !!on;
      }
    },

    toggleGlobalDimensions() {
      this.pushHistory();
      this.showDimensionsGlobal = !this.showDimensionsGlobal;
    },

    planMeta() {
      const rooms = this.objects.filter((o) => o.type === "room");
      if (!rooms.length) {
        return this.objects.length + " objects · no rooms yet";
      }
      const areaPx = rooms.reduce((sum, f) => sum + f.width * f.height, 0);
      return this.objects.length + " objects · " + formatArea(areaPx);
    },

    floorAreaLabel() {
      const rooms = this.objects.filter((o) => o.type === "room");
      if (!rooms.length) return "—";
      const areaPx = rooms.reduce((sum, f) => sum + f.width * f.height, 0);
      return formatArea(areaPx);
    },

    setTool(tool) {
      const nextTool =
        tool === "terrain" && !this.canPlaceTerrain() ? "select" : tool;
      this.activeTool =
        nextTool === "select" ||
        nextTool === "pan" ||
        (typeof nextTool === "string" && isObjectType(nextTool))
          ? (nextTool as EditorTool)
          : "select";
      const vp = this.$refs.viewport;
      if (!vp) return;
      // Keep classList in sync even when Alpine has not flushed yet
      vp.classList.toggle("tool-pan", this.activeTool === "pan");
      vp.classList.toggle("tool-place", this.isPlaceTool);
      if (this.activeTool === "pan" || this.panState.spaceDown) {
        vp.classList.add("is-panning");
      } else if (!this.panState.active) {
        vp.classList.remove("is-panning", "is-dragging");
      }
    },

    get isPlaceTool() {
      const t = this.activeTool;
      return t !== "select" && t !== "pan";
    },

    get isPanTool() {
      return this.activeTool === "pan" || this.panState.spaceDown;
    },

    exportPlan() {
      const payload = planDocumentToExport(
        this.planName,
        this.buildPlanDocument()
      );
      downloadJson(payload, this.planName || "floor-plan");
    },

    paletteGhostStyle() {
      const type = this.paletteDrag.type;
      const def = type ? CATALOG[type] : null;
      const w = def ? def.defaults.width : 80;
      const h = def ? def.defaults.height : 40;
      return {
        left: this.paletteDrag.x - w / 2 + "px",
        top: this.paletteDrag.y - h / 2 + "px",
        width: w + "px",
        height: h + "px",
      };
    },

    /**
     * Smallest object under the cursor. Walls sit above floors in z-order and
     * use expanded hit pads, so without this furniture (Armário, etc.) is unselectable.
     */
    pickObjectAtClient(clientX, clientY) {
      if (typeof document.elementsFromPoint !== "function") return null;
      const stack = document.elementsFromPoint(clientX, clientY);
      const seen = new Set();
      const candidates = [];
      for (let i = 0; i < stack.length; i++) {
        const node = stack[i];
        const el =
          node.classList && node.classList.contains("fp-object")
            ? node
            : node.closest
              ? node.closest(".fp-object")
              : null;
        if (!el) continue;
        const oid = el.getAttribute("data-id");
        if (!oid || seen.has(oid)) continue;
        seen.add(oid);
        const obj = this.objects.find((o) => o.id === oid);
        if (!obj || obj.visible === false) continue;
        const area = Math.max(1, Math.abs(Number(obj.width) * Number(obj.height)));
        const wallBias = obj.type === "wall" ? 1.25 : 1;
        candidates.push({ id: oid, score: area * wallBias });
      }
      if (!candidates.length) return null;
      candidates.sort((a, b) => a.score - b.score);
      return candidates[0].id;
    },

    onObjectPointerDown(event, id) {
      // Hand tool: ignore objects (pointer-events also none in CSS)
      if (this.activeTool === "pan" || this.panState.spaceDown) return;
      // A placement tool owns the canvas click, including clicks on existing
      // objects such as rooms and walls.
      if (this.isPlaceTool) return;
      // Let resize handles / dim badges own their gestures
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".handle")) return;
      if (target.closest(".dim-badge")) return;
      const swing =
        target.closest(".door-swing-svg");
      const swingId = swing && swing.getAttribute("data-id");
      if (swingId) {
        // The filled swing sector is an explicit door hit target.
        id = swingId;
      } else {
        // Prefer furniture under walls / room slabs at this point.
        const picked = this.pickObjectAtClient(event.clientX, event.clientY);
        if (picked) id = picked;
      }

      const obj = this.objects.find((o) => o.id === id);
      if (!obj) return;

      if (event.stopPropagation) event.stopPropagation();

      // With no selection yet, defer the decision until pointer movement is
      // known: release selects this object; drag creates a marquee from here.
      if (
        !this.selectedId &&
        this.selectedIds.length === 0 &&
        (event.button == null || event.button === 0)
      ) {
        const viewport = this.$refs.viewport;
        const rect = viewport.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        this.marqueeSelection = {
          active: true,
          moved: false,
          additive: false,
          pendingObjectId: id,
          pointerId: event.pointerId,
          startX: x,
          startY: y,
          currentX: x,
          currentY: y,
        };
        event.preventDefault?.();
        viewport.setPointerCapture?.(event.pointerId);
        return;
      }

      this._suppressClearUntil = Date.now() + 450;

      // Keep a marquee-created multi-selection intact when one of its members
      // is grabbed; movePeerIds() will then move the whole selection.
      const preserveMultiSelection =
        this.selectedIds.length > 1 &&
        this.selectedIds.includes(id) &&
        !event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey;
      if (preserveMultiSelection) {
        this.selectedId = id;
      } else {
        // focus:false — don't pan mid-click
        this.selectObject(id, { event, focus: false });
      }
      if (typeof this.$nextTick === "function") {
        this.$nextTick(() => this.scrollLayerIntoView(id));
      } else {
        this.scrollLayerIntoView(id);
      }

      if (event.button != null && event.button !== 0) return;

      this.startObjectDrag(event, id);
    },

    startObjectDrag(event, id) {
      const obj = this.objects.find((o) => o.id === id);
      if (!obj) return;

      if (this.objectDrag && this.objectDrag.active) this.endObjectDrag();

      this.pushHistory();

      const peerIds = this.movePeerIds(id);
      const peers = peerIds
        .map((pid) => {
          const o = this.objects.find((x) => x.id === pid);
          if (!o) return null;
          return { id: pid, startX: o.x, startY: o.y };
        })
        .filter(
          (peer): peer is { id: string; startX: number; startY: number } =>
            peer !== null
        );
      if (!peers.length) return;

      this.objectDrag = {
        active: true,
        id,
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
        x: obj.x,
        y: obj.y,
        startX: obj.x,
        startY: obj.y,
        peers,
      };

      const el = document.querySelector<HTMLElement>(
        '.fp-object[data-id="' + id + '"]'
      );
      if (el) {
        el.classList.add("is-dragging");
        el.setAttribute("data-dragging", "1");
        try {
          if (event.pointerId != null && el.setPointerCapture) {
            el.setPointerCapture(event.pointerId);
          }
        } catch (_) {
          /* ignore */
        }
      }

      // Capture app via window so listeners stay valid across Alpine ticks
      const onMove = (ev: PointerEvent) => {
        const app = getAppInstance() || this;
        if (app && typeof app.onObjectDragMove === "function") app.onObjectDragMove(ev);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove, true);
        window.removeEventListener("pointerup", onUp, true);
        window.removeEventListener("pointercancel", onUp, true);
        const app = getAppInstance() || this;
        if (app && typeof app.endObjectDrag === "function") app.endObjectDrag();
      };
      this._objectDragMove = onMove;
      this._objectDragUp = onUp;
      window.addEventListener("pointermove", onMove, true);
      window.addEventListener("pointerup", onUp, true);
      window.addEventListener("pointercancel", onUp, true);
    },

    onObjectDragMove(event) {
      const drag = this.objectDrag;
      if (!drag || !drag.active) return;
      // Don't hard-require matching pointerId — some browsers vary it mid-gesture

      const zoom = this.zoom || 1;
      const dxScreen = event.clientX - drag.lastX;
      const dyScreen = event.clientY - drag.lastY;
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;

      drag.x += dxScreen / zoom;
      drag.y += dyScreen / zoom;

      const primary = this.objects.find((o) => o.id === drag.id);
      if (!primary) return;

      const exclude = new Set(drag.peers.map((p) => p.id));
      const others = this.snapPartners().filter((o) => !exclude.has(o.id));
      const snapped = snapPosition(
        {
          x: drag.x,
          y: drag.y,
          width: primary.width,
          height: primary.height,
          rotation: primary.rotation || 0,
        },
        others,
        primary.type,
        { useGrid: true, zoom: zoom }
      );

      const dx = snapped.x - drag.startX;
      const dy = snapped.y - drag.startY;

      for (const p of drag.peers) {
        const o = this.objects.find((x) => x.id === p.id);
        if (!o) continue;
        o.x = p.startX + dx;
        o.y = p.startY + dy;
        const pel = document.querySelector<HTMLElement>(
          '.fp-object[data-id="' + p.id + '"]'
        );
        if (pel) {
          pel.style.left = o.x + "px";
          pel.style.top = o.y + "px";
        }
      }

      this.snapGuides = {
        v: snapped.active ? snapped.guides.v : null,
        h: snapped.active ? snapped.guides.h : null,
        active: !!snapped.active,
      };
    },

    endObjectDrag() {
      const drag = this.objectDrag;
      if (!drag || !drag.active) {
        this.objectDrag = {
          active: false,
          id: null,
          pointerId: null,
          lastX: 0,
          lastY: 0,
          x: 0,
          y: 0,
          startX: 0,
          startY: 0,
          peers: [],
        };
        return;
      }

      for (const p of drag.peers) {
        const o = this.objects.find((x) => x.id === p.id);
        const pel = document.querySelector('.fp-object[data-id="' + p.id + '"]');
        if (pel) {
          pel.classList.remove("is-dragging");
          pel.removeAttribute("data-dragging");
          try {
            if (drag.pointerId != null && pel.releasePointerCapture) {
              pel.releasePointerCapture(drag.pointerId);
            }
          } catch (_) {
            /* ignore */
          }
        }
        if (o) {
          this.patchObject(o.id, { x: o.x, y: o.y });
        }
      }

      this.snapGuides = { v: null, h: null, active: false };
      this.objectDrag = {
        active: false,
        id: null,
        pointerId: null,
        lastX: 0,
        lastY: 0,
        x: 0,
        y: 0,
        startX: 0,
        startY: 0,
        peers: [],
      };
      this._suppressClearUntil = Date.now() + 200;
    },

    /**
     * Nudge selection by world pixels (1 px = 1 cm). Arrow keys use this.
     * withHistory=false for key-repeat steps after the first press.
     */
    nudgeSelected(dx, dy, withHistory) {
      const ids =
        this.selectedIds && this.selectedIds.length
          ? this.selectedIds.slice()
          : this.selectedId
            ? [this.selectedId]
            : [];
      if (!ids.length) return;

      const movable = ids
        .map((id) => this.objects.find((o) => o.id === id))
        .filter(
          (object): object is PlanObject =>
            object !== undefined && object.visible !== false
        );
      if (!movable.length) return;

      if (withHistory !== false) this.pushHistory();

      for (const o of movable) {
        o.x = Number(o.x) + dx;
        o.y = Number(o.y) + dy;
        const el = document.querySelector<HTMLElement>(
          '.fp-object[data-id="' + o.id + '"]'
        );
        if (el) {
          el.style.left = o.x + "px";
          el.style.top = o.y + "px";
        }
      }
    },

    /**
     * Drag a size label. Labels sit in a separate world layer (not inside .fp-object)
     * so interact.js cannot capture the gesture. Offsets live in labelOffsets[id].
     */
    onDimPointerDown(event, objId, axis) {
      // One gesture only
      if (this._dimDrag && this._dimDrag.active) return;
      if (event.button != null && event.button !== 0) return;

      event.preventDefault();
      event.stopPropagation();

      const obj = this.objects.find((o) => o.id === objId);
      if (!obj) return;

      this.pushHistory();

      // Bring this object's labels to the top before dragging
      this.selectObject(obj.id);
      this.setTool("select");

      const off = this.getLabelOffset(objId, axis);
      const badge =
        event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
      badge?.classList.add("is-dragging-dim");

      // Capture pointer on the badge so moves keep flowing to us
      try {
        if (badge && event.pointerId != null) {
          badge.setPointerCapture(event.pointerId);
        }
      } catch (_) {
        /* ignore */
      }

      const drag = {
        active: true,
        id: objId,
        axis: axis,
        x: Number(off.x) || 0,
        y: Number(off.y) || 0,
        lastX: event.clientX,
        lastY: event.clientY,
        badge: badge,
        pointerId: event.pointerId,
      };
      this._dimDrag = drag;

      const self = this;

      const onMove = (ev: PointerEvent) => {
        if (!self._dimDrag || !self._dimDrag.active) return;
        if (drag.pointerId != null && ev.pointerId != null && ev.pointerId !== drag.pointerId) {
          return;
        }

        const zoom = self.zoom || 1;
        const dx = (ev.clientX - drag.lastX) / zoom;
        const dy = (ev.clientY - drag.lastY) / zoom;
        if (dx === 0 && dy === 0) return;

        drag.x += dx;
        drag.y += dy;
        drag.lastX = ev.clientX;
        drag.lastY = ev.clientY;

        self.setLabelOffset(drag.id, drag.axis, drag.x, drag.y);
      };

      const onUp = (ev: PointerEvent) => {
        if (drag.pointerId != null && ev && ev.pointerId != null && ev.pointerId !== drag.pointerId) {
          return;
        }
        window.removeEventListener("pointermove", onMove, true);
        window.removeEventListener("pointerup", onUp, true);
        window.removeEventListener("pointercancel", onUp, true);

        try {
          if (drag.badge && drag.pointerId != null) {
            drag.badge.releasePointerCapture(drag.pointerId);
          }
        } catch (_) {
          /* ignore */
        }

        if (drag.badge && drag.badge.classList) {
          drag.badge.classList.remove("is-dragging-dim");
        }
        drag.active = false;
        if (self._dimDrag === drag) self._dimDrag = null;
      };

      window.addEventListener("pointermove", onMove, true);
      window.addEventListener("pointerup", onUp, true);
      window.addEventListener("pointercancel", onUp, true);
    },

    isSelected(id) {
      return this.selectedIds.includes(id) || this.selectedId === id;
    },

    isGroupSelected(groupId) {
      if (!groupId) return false;
      const members = this.objects.filter((o) => o.groupId === groupId);
      if (!members.length) return false;
      return members.every((m) => this.selectedIds.includes(m.id));
    },

    /**
     * @param {string} id
     * @param {{ additive?: boolean, toggle?: boolean, event?: MouseEvent, focus?: boolean }} [opts]
     */
    selectObject(id, opts = {}) {
      const obj = this.objects.find((o) => o.id === id);
      if (!obj) return;

      let additive = !!opts.additive;
      let toggle = !!opts.toggle;
      if (opts.event) {
        const e = opts.event;
        if (e.metaKey || e.ctrlKey) toggle = true;
        else if (e.shiftKey) additive = true;
      }

      if (toggle) {
        if (this.selectedIds.includes(id)) {
          this.selectedIds = this.selectedIds.filter((x) => x !== id);
          this.selectedId =
            this.selectedIds.length > 0
              ? this.selectedIds[this.selectedIds.length - 1]
              : null;
        } else {
          this.selectedIds = [...this.selectedIds, id];
          this.selectedId = id;
        }
      } else if (additive) {
        if (!this.selectedIds.includes(id)) {
          this.selectedIds = [...this.selectedIds, id];
        }
        this.selectedId = id;
      } else {
        this.selectedIds = [id];
        this.selectedId = id;
      }

      // Always refresh focus chrome after selection changes
      if (opts.focus !== false && this.selectedId) {
        this.focusSelection(this.selectedId);
      }
    },

    clearSelection() {
      this.selectedId = null;
      this.selectedIds = [];
    },

    /**
     * Scroll layers row into view and pan canvas so selection is visible.
     * Safe to call after DOM updates via $nextTick.
     */
    focusSelection(id) {
      const targetId = id || this.selectedId;
      if (!targetId) return;
      const run = () => {
        this.scrollLayerIntoView(targetId);
        this.ensureObjectInView(targetId);
      };
      if (typeof this.$nextTick === "function") {
        this.$nextTick(run);
      } else {
        run();
      }
    },

    scrollLayerIntoView(id) {
      try {
        const safe =
          typeof CSS !== "undefined" && CSS.escape
            ? CSS.escape(id)
            : String(id).replace(/"/g, '\\"');
        const row = document.querySelector<HTMLElement>(
          '.layer-row[data-layer-id="' + safe + '"]'
        );
        const list = document.querySelector<HTMLElement>(".layers-list");
        if (!row || !list) return;
        // Scroll only the layers list — never the window (that hid Tools)
        const rowTop = row.offsetTop;
        const rowBottom = rowTop + row.offsetHeight;
        const viewTop = list.scrollTop;
        const viewBottom = viewTop + list.clientHeight;
        if (rowTop < viewTop) {
          list.scrollTop = rowTop - 4;
        } else if (rowBottom > viewBottom) {
          list.scrollTop = rowBottom - list.clientHeight + 4;
        }
      } catch (_) {
        /* ignore */
      }
    },

    /** Pan the viewport so the object’s center is roughly on-screen. */
    ensureObjectInView(id) {
      const obj = this.objects.find((o) => o.id === id);
      const viewport = this.$refs && this.$refs.viewport;
      if (!obj || !viewport) return;

      const vr = viewport.getBoundingClientRect();
      const z = this.zoom || 1;
      // Object center in screen coords
      const cx = this.panX + (obj.x + obj.width / 2) * z;
      const cy = this.panY + (obj.y + obj.height / 2) * z;
      const pad = 48;
      let dx = 0;
      let dy = 0;
      if (cx < pad) dx = pad - cx;
      else if (cx > vr.width - pad) dx = vr.width - pad - cx;
      if (cy < pad) dy = pad - cy;
      else if (cy > vr.height - pad) dy = vr.height - pad - cy;
      if (dx !== 0 || dy !== 0) {
        this.panX += dx;
        this.panY += dy;
      }
    },

    selectGroup(groupId, opts = {}) {
      const members = this.objects.filter((o) => o.groupId === groupId);
      if (!members.length) return;
      if (opts.event && (opts.event.metaKey || opts.event.ctrlKey || opts.event.shiftKey)) {
        // Additive: add all members
        const ids = new Set(this.selectedIds);
        members.forEach((m) => ids.add(m.id));
        this.selectedIds = Array.from(ids);
        this.selectedId = members[members.length - 1].id;
      } else {
        this.selectedIds = members.map((m) => m.id);
        this.selectedId = members[members.length - 1].id;
      }
      if (this.selectedId) this.focusSelection(this.selectedId);
    },

    // --- Layers / groups ---

    layerDisplayName(obj) {
      if (!obj) return "";
      const name = obj.name && String(obj.name).trim();
      if (name) return name;
      if (obj.type === "wall") return "Wall";
      return obj.type.charAt(0).toUpperCase() + obj.type.slice(1);
    },

    getGroup(groupId) {
      return this.groups.find((g) => g.id === groupId) || null;
    },

    /**
     * Layers panel rows, top-of-stack first (reverse of paint order).
     * Groups appear once when first (topmost) member is hit.
     */
    layersView() {
      const levelObjs = this.visibleObjects();
      const ordered = levelObjs.slice().reverse();
      const seenGroups = new Set();
      const rows: LayerRow[] = [];

      for (const obj of ordered) {
        const gid = obj.groupId;
        if (gid) {
          if (!seenGroups.has(gid)) {
            seenGroups.add(gid);
            const g = this.getGroup(gid) || {
              id: gid,
              name: "Group",
              collapsed: false,
            };
            const members = levelObjs.filter((o) => o.groupId === gid);
            rows.push({
              kind: "group",
              id: gid,
              group: g,
              memberCount: members.length,
              allVisible: members.every((m) => m.visible !== false),
            });
          }
          const g = this.getGroup(gid);
          if (g && g.collapsed) continue;
          rows.push({
            kind: "object",
            id: obj.id,
            obj,
            indented: true,
          });
        } else {
          rows.push({
            kind: "object",
            id: obj.id,
            obj,
            indented: false,
          });
        }
      }
      return rows;
    },

    toggleGroupCollapsed(groupId) {
      const g = this.getGroup(groupId);
      if (!g) return;
      g.collapsed = !g.collapsed;
    },

    toggleVisible(id) {
      const obj = this.objects.find((o) => o.id === id);
      if (!obj) return;
      this.pushHistory();
      obj.visible = obj.visible === false;
    },

    toggleGroupVisible(groupId) {
      const members = this.objects.filter((o) => o.groupId === groupId);
      if (!members.length) return;
      this.pushHistory();
      const show = !members.every((m) => m.visible !== false);
      members.forEach((m) => {
        m.visible = show;
      });
    },

    /**
     * IDs that should move together when dragging `id`.
     * - Multi-selection containing it → move all selected
     * - Otherwise → only this object (groups are for Layers only, not forced co-drag)
     *   so every furniture piece (e.g. Armário lavanderia) can be moved alone.
     */
    movePeerIds(id) {
      if (this.selectedIds.length > 1 && this.selectedIds.includes(id)) {
        return this.selectedIds.slice();
      }
      return [id];
    },

    get canGroup() {
      return this.selectedIds.length >= 2;
    },

    get canUngroup() {
      return this.selectedIds.some((id) => {
        const o = this.objects.find((x) => x.id === id);
        return o && o.groupId;
      });
    },

    groupSelected() {
      if (!this.canGroup) return;
      this.pushHistory();
      const ids = this.selectedIds.slice();
      const gid = "group-" + this.groupSeq++;
      this.groups = [
        ...this.groups,
        {
          id: gid,
          name: "Group " + (this.groups.length + 1),
          collapsed: false,
        },
      ];

      const selected = [];
      const rest = [];
      for (const o of this.objects) {
        if (ids.includes(o.id)) {
          o.groupId = gid;
          selected.push(o);
        } else {
          rest.push(o);
        }
      }
      // Contiguous block at top of stack (end of array)
      this.objects = rest.concat(selected);
      this.selectedIds = ids;
      this.selectedId = ids[ids.length - 1];
    },

    ungroupSelected() {
      if (!this.canUngroup) return;
      this.pushHistory();
      const gids = new Set();
      for (const id of this.selectedIds) {
        const o = this.objects.find((x) => x.id === id);
        if (o && o.groupId) gids.add(o.groupId);
      }
      for (const o of this.objects) {
        if (o.groupId && gids.has(o.groupId)) o.groupId = null;
      }
      this.groups = this.groups.filter((g) => !gids.has(g.id));
    },

    renameGroup(groupId, name) {
      const g = this.getGroup(groupId);
      if (!g) return;
      this.pushHistory();
      g.name = String(name || "Group").trim() || "Group";
    },

    /** Move object (or whole group) in the stack. delta +1 = toward front. */
    nudgeLayer(id, delta) {
      const idx = this.objects.findIndex((o) => o.id === id);
      if (idx < 0) return;
      const obj = this.objects[idx];
      if (obj.groupId) {
        this.nudgeGroupLayer(obj.groupId, delta);
        return;
      }
      const next = idx + delta;
      if (next < 0 || next >= this.objects.length) return;
      this.pushHistory();
      const arr = this.objects.slice();
      const [item] = arr.splice(idx, 1);
      arr.splice(next, 0, item);
      this.objects = arr;
    },

    /** Move an entire group block by delta steps among non-members. */
    nudgeGroupLayer(groupId, delta) {
      const block = this.objects.filter((o) => o.groupId === groupId);
      if (!block.length) return;
      const indices = block.map((m) => this.objects.findIndex((o) => o.id === m.id));
      const minI = Math.min(...indices);
      const without = this.objects.filter((o) => o.groupId !== groupId);
      const packedMin = this.objects
        .slice(0, minI)
        .filter((o) => o.groupId !== groupId).length;
      let place = packedMin + delta;
      place = Math.max(0, Math.min(without.length, place));
      if (place === packedMin) return;
      this.pushHistory();
      const next = without.slice();
      next.splice(place, 0, ...block);
      this.objects = next;
    },

    bringToFront(id) {
      const obj = this.objects.find((o) => o.id === id);
      if (!obj) return;
      this.pushHistory();
      if (obj.groupId) {
        const block = this.objects.filter((o) => o.groupId === obj.groupId);
        const rest = this.objects.filter((o) => o.groupId !== obj.groupId);
        this.objects = rest.concat(block);
        return;
      }
      this.objects = this.objects.filter((o) => o.id !== id).concat([obj]);
    },

    sendToBack(id) {
      const obj = this.objects.find((o) => o.id === id);
      if (!obj) return;
      this.pushHistory();
      if (obj.groupId) {
        const block = this.objects.filter((o) => o.groupId === obj.groupId);
        const rest = this.objects.filter((o) => o.groupId !== obj.groupId);
        this.objects = block.concat(rest);
        return;
      }
      this.objects = [obj].concat(this.objects.filter((o) => o.id !== id));
    },

    bringForward(id) {
      this.nudgeLayer(id, 1);
    },

    sendBackward(id) {
      this.nudgeLayer(id, -1);
    },

    /**
     * Reorder by dragging a layer row onto another.
     * targetId: object id or group id; place dragged item above target in stack
     * (visually above in list = higher z).
     */
    reorderLayerOnto(dragId, dragKind, targetId, targetKind) {
      if (!dragId || dragId === targetId) return;

      this.pushHistory();

      const takeIds = (kind: string, id: string) => {
        if (kind === "group") {
          return this.objects.filter((o) => o.groupId === id).map((o) => o.id);
        }
        return [id];
      };

      const movingIds = takeIds(dragKind, dragId);
      const movingSet = new Set(movingIds);
      const moving = this.objects.filter((o) => movingSet.has(o.id));
      const rest = this.objects.filter((o) => !movingSet.has(o.id));

      // Target insert position in `rest`: put moving just after the topmost target member
      let targetIds = takeIds(targetKind, targetId);
      // Find highest index among target ids in original, map to rest
      let insertAt = rest.length;
      if (targetKind === "group" || targetKind === "object") {
        // In layers list (top first), drop onto target means "place above target" = higher z
        // = later in array than target's top member
        const targetObjs = this.objects.filter((o) => targetIds.includes(o.id));
        if (targetObjs.length) {
          // After removing moving, find first rest item that was above (after) all targets
          // Place moving immediately after the highest remaining target
          const maxTargetIdxOrig = Math.max(
            ...targetIds.map((tid) => this.objects.findIndex((o) => o.id === tid))
          );
          // Count rest items with original index <= maxTargetIdxOrig
          let count = 0;
          for (let i = 0; i < this.objects.length; i++) {
            const o = this.objects[i];
            if (movingSet.has(o.id)) continue;
            if (i <= maxTargetIdxOrig) count++;
            else break;
          }
          insertAt = count;
        }
      }

      const next = rest.slice();
      next.splice(insertAt, 0, ...moving);
      this.objects = next;
      this.layerDrag = { active: false, id: null, kind: null };
    },

    onLayerDragStart(e, id, kind) {
      this.layerDrag = { active: true, id, kind };
      if (!e.dataTransfer) return;
      e.dataTransfer.effectAllowed = "move";
      try {
        e.dataTransfer.setData("text/plain", kind + ":" + id);
      } catch (_) {
        /* ignore */
      }
    },

    onLayerDrop(e, targetId, targetKind) {
      e.preventDefault();
      if (!this.layerDrag.active) return;
      const { id, kind } = this.layerDrag;
      if (!id || !kind) return;
      this.reorderLayerOnto(id, kind, targetId, targetKind);
    },

    onLayerDragOver(e) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    },

    // --- History (undo / redo) ---

    captureSnapshot() {
      return JSON.stringify({
        objects: this.objects,
        groups: this.groups,
        groupSeq: this.groupSeq,
        floors: this.floors,
        floorSeq: this.floorSeq,
        activeFloorId: this.activeFloorId,
        snapToFloorBelow: this.snapToFloorBelow,
        labelOffsets: this.labelOffsets,
        selectedId: this.selectedId,
        selectedIds: this.selectedIds,
        showDimensionsGlobal: this.showDimensionsGlobal,
      });
    },

    /** Call before a user edit so undo can restore prior state. */
    pushHistory() {
      if (this._historyPaused) return;
      const snap = this.captureSnapshot();
      const last = this.historyPast[this.historyPast.length - 1];
      if (last === snap) return;
      this.historyPast.push(snap);
      if (this.historyPast.length > this.historyLimit) {
        this.historyPast.shift();
      }
      this.historyFuture = [];
      // Auto-save after user edits (not during apply/load)
      if (this.projectId) this.scheduleSave();
    },

    restoreSnapshot(snap) {
      if (!snap) return;
      this._historyPaused = true;
      try {
        const data = JSON.parse(snap);
        const migrated = normalizePlanDocument(data);
        this.objects = migrated.objects;
        this.groups = migrated.groups;
        this.groupSeq = migrated.groupSeq;
        this.floors = migrated.floors;
        this.floorSeq = migrated.floorSeq;
        this.activeFloorId =
          data.activeFloorId &&
          migrated.floors.some((floor) => floor.id === data.activeFloorId)
            ? data.activeFloorId
            : migrated.floors[0]?.id || null;
        this.snapToFloorBelow = !!data.snapToFloorBelow;
        this.labelOffsets = migrated.labelOffsets;
        this.selectedId = data.selectedId || null;
        this.selectedIds = Array.isArray(data.selectedIds)
          ? data.selectedIds
          : this.selectedId
            ? [this.selectedId]
            : [];
        this.showDimensionsGlobal =
          data.showDimensionsGlobal === undefined
            ? true
            : !!data.showDimensionsGlobal;
        this.snapGuides = { v: null, h: null, active: false };
        seedIdCounter(this.objects);
      } finally {
        // Allow Alpine to flush before accepting new history entries
        this.$nextTick(() => {
          this._historyPaused = false;
        });
      }
    },

    get canUndo() {
      return this.historyPast.length > 0;
    },

    get canRedo() {
      return this.historyFuture.length > 0;
    },

    undo() {
      if (!this.canUndo) return;
      const current = this.captureSnapshot();
      const prev = this.historyPast.pop();
      if (!prev) return;
      this.historyFuture.push(current);
      this.restoreSnapshot(prev);
      if (this.projectId) this.scheduleSave();
    },

    redo() {
      if (!this.canRedo) return;
      const current = this.captureSnapshot();
      const next = this.historyFuture.pop();
      if (!next) return;
      this.historyPast.push(current);
      this.restoreSnapshot(next);
      if (this.projectId) this.scheduleSave();
    },

    patchObject(id, patch) {
      const idx = this.objects.findIndex((o) => o.id === id);
      if (idx === -1) return;
      const current = this.objects[idx];

      // Allow ID rename with uniqueness check
      if (patch.id && patch.id !== id) {
        if (this.objects.some((o) => o.id === patch.id)) {
          return; // reject duplicate ids
        }
        Object.assign(current, patch);
        if (this.selectedId === id) this.selectedId = current.id;
        return;
      }

      // Mutate in place so Alpine keeps the same reactive object (smoother drag).
      Object.assign(current, patch);
    },

    updateSelected(patch) {
      if (!this.selectedId) return;
      this.pushHistory();
      this.patchObject(this.selectedId, patch);
    },

    deleteSelected() {
      const ids =
        this.selectedIds.length > 0
          ? this.selectedIds.slice()
          : this.selectedId
            ? [this.selectedId]
            : [];
      if (!ids.length) return;
      this.pushHistory();
      const idSet = new Set(ids);
      this.objects = this.objects.filter((o) => !idSet.has(o.id));
      // Drop empty groups
      const used = new Set(this.objects.map((o) => o.groupId).filter(Boolean));
      this.groups = this.groups.filter((g) => used.has(g.id));
      if (this.labelOffsets) {
        const next = { ...this.labelOffsets };
        ids.forEach((id) => {
          delete next[id];
        });
        this.labelOffsets = next;
      }
      this.clearSelection();
      this.snapGuides = { v: null, h: null, active: false };
    },

    /**
     * Clone selected object(s) with new ids, offset so the copy is visible.
     * Independent of groups. Selects the new clone(s).
     */
    duplicateSelected() {
      const ids =
        this.selectedIds.length > 0
          ? this.selectedIds.slice()
          : this.selectedId
            ? [this.selectedId]
            : [];
      if (!ids.length) return;

      const sources = ids
        .map((id) => this.objects.find((o) => o.id === id))
        .filter((source): source is PlanObject => source !== undefined);
      if (!sources.length) return;

      this.pushHistory();
      // 0.25 m southeast so the copy is not stacked on the original
      const offset = unitToPx(0.25, "m");
      const nextOffsets = { ...(this.labelOffsets || {}) };
      const clones = sources.map((src) => {
        const overrides: PlanObjectOverrides = {
          name: src.name,
          notes: src.notes ?? "",
          x: Number(src.x) + offset,
          y: Number(src.y) + offset,
          width: src.width,
          height: src.height,
          rotation: src.rotation,
          labelRotation: src.labelRotation,
          visible: src.visible !== false,
          // Fresh copy is not in the source group
          groupId: null,
          floorId: src.floorId || this.activeFloorId || "",
          opacity: src.opacity,
          showDimensions: src.showDimensions !== false,
        };
        if (src.type === "door") {
          overrides.hinge = src.hinge || "start";
          overrides.opens = src.opens || "neg";
        }
        const clone = createObject(src.type, overrides);
        const off = this.labelOffsets && this.labelOffsets[src.id];
        if (off) {
          nextOffsets[clone.id] = {
            w: { x: off.w?.x || 0, y: off.w?.y || 0 },
            h: { x: off.h?.x || 0, y: off.h?.y || 0 },
            n: { x: (off.n && off.n.x) || 0, y: (off.n && off.n.y) || 0 },
          };
        }
        return clone;
      });

      // Append so clones paint above the originals
      this.objects = this.objects.concat(clones);
      this.labelOffsets = nextOffsets;
      this.selectedIds = clones.map((c) => c.id);
      this.selectedId = clones.at(-1)?.id ?? null;
      this.snapGuides = { v: null, h: null, active: false };
    },

    onKeydown(e) {
      // Project browser: do not mutate plan with editor shortcuts
      if (this.screen !== "editor" || this.viewMode === "visualize") return;
      const mod = e.metaKey || e.ctrlKey;
      // Let inputs keep native text undo while focused
      if (mod && !this.isTypingTarget(e.target)) {
        if (e.key === "z" || e.key === "Z") {
          e.preventDefault();
          if (e.shiftKey) this.redo();
          else this.undo();
          return;
        }
        if (e.key === "y" || e.key === "Y") {
          e.preventDefault();
          this.redo();
          return;
        }
      }
      if (mod && (e.key === "d" || e.key === "D") && !this.isTypingTarget(e.target)) {
        e.preventDefault();
        this.duplicateSelected();
        return;
      }
      if (this.isTypingTarget(e.target)) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (this.selectedId) {
          e.preventDefault();
          this.deleteSelected();
        }
      }
      if (e.key === "Escape") {
        this.clearSelection();
      }
      // Arrow keys: nudge selection 1 world px (1 cm). Hold key = browser key-repeat.
      if (
        !mod &&
        (e.key === "ArrowUp" ||
          e.key === "ArrowDown" ||
          e.key === "ArrowLeft" ||
          e.key === "ArrowRight")
      ) {
        if (this.selectedId || (this.selectedIds && this.selectedIds.length)) {
          e.preventDefault();
          const step = 1;
          let dx = 0;
          let dy = 0;
          if (e.key === "ArrowLeft") dx = -step;
          if (e.key === "ArrowRight") dx = step;
          if (e.key === "ArrowUp") dy = -step;
          if (e.key === "ArrowDown") dy = step;
          // One history entry per held-key gesture (first press only)
          this.nudgeSelected(dx, dy, !e.repeat);
        }
        return;
      }
      // R / Shift+R: rotate selected ±15° (no modifier keys)
      if ((e.key === "r" || e.key === "R") && !mod) {
        if (this.selectedId) {
          e.preventDefault();
          this.nudgeRotation(e.shiftKey ? -15 : 15);
        }
      }
      // ⌘/Ctrl+G group · ⌘/Ctrl+Shift+G ungroup
      if (mod && (e.key === "g" || e.key === "G")) {
        e.preventDefault();
        if (e.shiftKey) this.ungroupSelected();
        else this.groupSelected();
      }
      // ] / [ : bring forward / send backward
      if (!mod && e.key === "]" && this.selectedId) {
        e.preventDefault();
        this.bringForward(this.selectedId);
      }
      if (!mod && e.key === "[" && this.selectedId) {
        e.preventDefault();
        this.sendBackward(this.selectedId);
      }
      // V = Select, H = Hand (pan)
      if (!mod && (e.key === "v" || e.key === "V")) {
        e.preventDefault();
        this.setTool("select");
      }
      if (!mod && (e.key === "h" || e.key === "H")) {
        e.preventDefault();
        this.setTool("pan");
      }
    },

    // --- Zoom ---
    // Clean steps so the control doesn't land on awkward values like 126%
    zoomSteps: [0.15, 0.2, 0.25, 0.35, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3],

    zoomIn() {
      const steps = this.zoomSteps;
      const next = steps.find((z) => z > this.zoom + 0.001);
      this.setZoom(next != null ? next : this.maxZoom);
    },

    zoomOut() {
      const steps = this.zoomSteps;
      let prev = steps[0];
      for (const z of steps) {
        if (z < this.zoom - 0.001) prev = z;
      }
      this.setZoom(prev);
    },

    setZoom(next, centerClientX, centerClientY) {
      const viewport = this.$refs.viewport;
      if (!viewport) {
        this.zoom = clamp(next, this.minZoom, this.maxZoom);
        return;
      }

      const rect = viewport.getBoundingClientRect();
      const cx = centerClientX ?? rect.left + rect.width / 2;
      const cy = centerClientY ?? rect.top + rect.height / 2;

      const prev = this.zoom;
      const z = clamp(next, this.minZoom, this.maxZoom);
      if (Math.abs(z - prev) < 0.0001) return;

      // Keep world point under cursor (or viewport center) stable
      const worldX = (cx - rect.left - this.panX) / prev;
      const worldY = (cy - rect.top - this.panY) / prev;

      this.zoom = z;
      this.panX = cx - rect.left - worldX * z;
      this.panY = cy - rect.top - worldY * z;
    },

    /**
     * Axis-aligned bounds of visible objects (world AABB, rotation-aware).
     * @returns null when there is nothing to frame
     */
    contentBounds() {
      const visible = this.visibleObjects().filter(
        (o) => o && o.visible !== false
      );
      if (!visible.length) return null;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const o of visible) {
        const box = worldAABB(o);
        minX = Math.min(minX, box.x);
        minY = Math.min(minY, box.y);
        maxX = Math.max(maxX, box.x + box.width);
        maxY = Math.max(maxY, box.y + box.height);
      }
      if (!Number.isFinite(minX)) return null;
      return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    },

    /**
     * Zoom + pan so all visible objects fit in the viewport (with padding).
     * Call after getting lost from zoom/pan, or on reset.
     */
    fitToContent() {
      const bounds = this.contentBounds();
      const viewport = this.$refs && this.$refs.viewport;
      if (!bounds || !viewport) {
        this.zoom = clamp(0.22, this.minZoom, this.maxZoom);
        this.panX = 48;
        this.panY = 16;
        return;
      }

      const vr = viewport.getBoundingClientRect();
      const pad = 48;
      const vw = Math.max(80, vr.width - pad * 2);
      const vh = Math.max(80, vr.height - pad * 2);
      const bw = Math.max(1, bounds.width);
      const bh = Math.max(1, bounds.height);

      let z = Math.min(vw / bw, vh / bh);
      z = clamp(z, this.minZoom, this.maxZoom);
      // Prefer a clean step at or below the fitted zoom so chrome stays readable
      const steps = this.zoomSteps || [];
      let stepped = z;
      for (const s of steps) {
        if (s <= z + 0.001) stepped = s;
      }
      z = stepped;

      const cx = bounds.x + bounds.width / 2;
      const cy = bounds.y + bounds.height / 2;
      this.zoom = z;
      this.panX = vr.width / 2 - cx * z;
      this.panY = vr.height / 2 - cy * z;
    },

    /** Frame the whole plan (fit content). Prefer this over a hard 100% zoom. */
    resetView() {
      this.fitToContent();
    },

    /**
     * Wheel / trackpad:
     * - plain scroll → pan canvas (smooth, 1:1 with gesture)
     * - Ctrl/⌘ + scroll (or trackpad pinch) → zoom toward cursor
     */
    onWheel(e) {
      // Normalize line/page deltas to pixels
      let dx = e.deltaX;
      let dy = e.deltaY;
      if (e.deltaMode === 1) {
        dx *= 16;
        dy *= 16;
      } else if (e.deltaMode === 2) {
        dx *= 400;
        dy *= 400;
      }

      const zoomGesture = e.ctrlKey || e.metaKey;
      if (zoomGesture) {
        // Continuous zoom (smooth). Pinch often arrives as ctrl+wheel.
        // Exponential scale so small trackpad steps feel even.
        const intensity = 0.0018;
        let factor = Math.exp(-dy * intensity);
        // Cap per-event change so a single mouse notch is not huge
        factor = clamp(factor, 0.88, 1.14);
        this.setZoom(this.zoom * factor, e.clientX, e.clientY);
        return;
      }

      // Pan canvas — natural scroll direction (content follows fingers)
      this.panX -= dx;
      this.panY -= dy;
    },

    // --- Pan ---

    onViewportPointerDown(e) {
      const isMiddle = e.button === 1;
      const isSpace = this.panState.spaceDown && e.button === 0;
      const isHand = this.activeTool === "pan" && e.button === 0;
      if (isMiddle || isSpace || isHand) {
        e.preventDefault();
        e.stopPropagation();
        this.panState.active = true;
        this.panState.startX = e.clientX;
        this.panState.startY = e.clientY;
        this.panState.originPanX = this.panX;
        this.panState.originPanY = this.panY;
        this.$refs.viewport.classList.add("is-panning", "is-dragging");
        this.$refs.viewport.setPointerCapture?.(e.pointerId);
        return;
      }

      // Marquee selection starts only with Select on blank canvas. Object,
      // resize, and dimension handlers retain ownership of their gestures.
      if (this.activeTool !== "select" || e.button !== 0) return;
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest(".fp-object, .handle, .dim-badge")
      ) {
        return;
      }
      const rect = this.$refs.viewport.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      this.marqueeSelection = {
        active: true,
        moved: false,
        additive: !!(e.shiftKey || e.metaKey || e.ctrlKey),
        pendingObjectId: null,
        pointerId: e.pointerId,
        startX: x,
        startY: y,
        currentX: x,
        currentY: y,
      };
      e.preventDefault();
      this.$refs.viewport.setPointerCapture?.(e.pointerId);
    },

    onViewportPointerMove(e) {
      if (this.panState.active) {
        const dx = e.clientX - this.panState.startX;
        const dy = e.clientY - this.panState.startY;
        this.panX = this.panState.originPanX + dx;
        this.panY = this.panState.originPanY + dy;
        return;
      }

      const marquee = this.marqueeSelection;
      if (!marquee.active) return;
      const rect = this.$refs.viewport.getBoundingClientRect();
      marquee.currentX = e.clientX - rect.left;
      marquee.currentY = e.clientY - rect.top;
      marquee.moved =
        Math.abs(marquee.currentX - marquee.startX) >= 4 ||
        Math.abs(marquee.currentY - marquee.startY) >= 4;
    },

    onViewportPointerUp(e) {
      if (this.panState.active) {
        this.panState.active = false;
        this.$refs.viewport.classList.remove("is-dragging");
        // Keep grab cursor while Hand tool or Space is held
        if (!this.panState.spaceDown && this.activeTool !== "pan") {
          this.$refs.viewport.classList.remove("is-panning");
        }
        try {
          this.$refs.viewport.releasePointerCapture?.(e.pointerId);
        } catch (_) {
          /* ignore */
        }
        return;
      }

      const marquee = this.marqueeSelection;
      if (!marquee.active) return;
      const viewport = this.$refs.viewport;
      const cancelled = e.type === "pointercancel";
      const rect = viewport.getBoundingClientRect();
      marquee.currentX = e.clientX - rect.left;
      marquee.currentY = e.clientY - rect.top;
      marquee.moved =
        marquee.moved ||
        Math.abs(marquee.currentX - marquee.startX) >= 4 ||
        Math.abs(marquee.currentY - marquee.startY) >= 4;

      if (marquee.moved && !cancelled) {
        const left = Math.min(marquee.startX, marquee.currentX);
        const top = Math.min(marquee.startY, marquee.currentY);
        const right = Math.max(marquee.startX, marquee.currentX);
        const bottom = Math.max(marquee.startY, marquee.currentY);
        const zoom = this.zoom || 1;
        const selectionBounds = {
          x: (left - this.panX) / zoom,
          y: (top - this.panY) / zoom,
          width: (right - left) / zoom,
          height: (bottom - top) / zoom,
        };
        const touchedIds = this.visibleObjects()
          .filter(
            (obj) => {
              if (obj.visible === false) return false;
              const bounds =
                obj.type === "door"
                  ? (() => {
                      const swing = doorGeometry(obj);
                      return {
                        x: swing.minX,
                        y: swing.minY,
                        width: swing.boxW,
                        height: swing.boxH,
                      };
                    })()
                  : worldAABB(obj);
              // Rooms and terrain are background slabs: require the marquee
              // to enclose them completely. Other objects are selected as
              // soon as the marquee touches their rotation-aware bounds.
              const isBackground = obj.type === "room" || obj.type === "terrain";
              return isBackground
                ? rectContainsRect(selectionBounds, bounds)
                : rectsIntersect(selectionBounds, bounds);
            }
          )
          .map((obj) => obj.id);

        if (marquee.additive) {
          const ids = new Set(this.selectedIds);
          touchedIds.forEach((id) => ids.add(id));
          this.selectedIds = Array.from(ids);
        } else {
          this.selectedIds = touchedIds;
        }
        this.selectedId =
          this.selectedIds.length > 0
            ? this.selectedIds[this.selectedIds.length - 1]
            : null;
        // Prevent the click synthesized after pointerup from clearing the result.
        this._suppressClearUntil = Date.now() + 200;
      } else if (!cancelled && marquee.pendingObjectId) {
        this.selectObject(marquee.pendingObjectId, { event: e, focus: false });
        const selectedId = marquee.pendingObjectId;
        if (typeof this.$nextTick === "function") {
          this.$nextTick(() => this.scrollLayerIntoView(selectedId));
        } else {
          this.scrollLayerIntoView(selectedId);
        }
        this._suppressClearUntil = Date.now() + 200;
      }

      this.marqueeSelection = {
        active: false,
        moved: false,
        additive: false,
        pendingObjectId: null,
        pointerId: null,
        startX: 0,
        startY: 0,
        currentX: 0,
        currentY: 0,
      };
      try {
        viewport.releasePointerCapture?.(e.pointerId);
      } catch (_) {
        /* ignore */
      }
    },

    /** @returns CSS positioning for the viewport-local marquee rectangle. */
    marqueeSelectionStyle() {
      const marquee = this.marqueeSelection;
      const left = Math.min(marquee.startX, marquee.currentX);
      const top = Math.min(marquee.startY, marquee.currentY);
      return {
        left: left + "px",
        top: top + "px",
        width: Math.abs(marquee.currentX - marquee.startX) + "px",
        height: Math.abs(marquee.currentY - marquee.startY) + "px",
      };
    },

    onViewportClick(e) {
      // Hand tool never places or clears selection on click
      if (this.activeTool === "pan") return;

      // Place tools may drop components over existing plan objects. Restricting
      // this to an empty target made it impossible to place, for example, a
      // wall inside a room.
      if (this.isPlaceTool) {
        this.placeFromPalette(e.clientX, e.clientY, this.activeTool);
        return;
      }

      // Ignore residual click after selecting a thin object (window/door/wall):
      // mousedown hits the leaf, mouseup slips onto the paper → empty target.
      if (this._suppressClearUntil && Date.now() < this._suppressClearUntil) {
        return;
      }

      const target = e.target;
      const empty =
        target === this.$refs.viewport ||
        (target instanceof Element &&
          (target.classList.contains("canvas-world") ||
            target.classList.contains("grid-bg") ||
            target.classList.contains("scale-bar") ||
            target.classList.contains("scale-bar-line") ||
            target.classList.contains("scale-bar-label")));

      if (!empty) return;

      this.clearSelection();
    },

    // --- Palette drag → place ---

    /**
     * Show the fixed help card next to a tools palette control.
     * Uses position:fixed so the left panel's overflow does not clip it.
     * @param event - mouseenter / focusin
     * @param label - Tool name
     * @param description - Longer help text
     */
    showPaletteTip(event, label, description) {
      // Clear structure ? state when opening a palette hover tip
      if (this.structureHelpKind && event.type !== "click") {
        this.structureHelpKind = null;
      }
      const el = event.currentTarget;
      if (!(el instanceof HTMLElement)) return;
      const r = el.getBoundingClientRect();
      const gap = 10;
      const tipW = 260;
      // Prefer left of the ? button when near the right edge
      let x = r.right + gap;
      if (x + tipW > window.innerWidth - 8) {
        x = Math.max(8, r.left - gap - tipW);
      }
      this.paletteHoverTip = {
        label: String(label || ""),
        description: String(description || ""),
        x,
        y: r.top + r.height / 2,
      };
    },

    /** Hide the tools palette help card. */
    hidePaletteTip() {
      this.paletteHoverTip = null;
    },

    /** Style map for the fixed palette tip. */
    paletteTipStyle() {
      const tip = this.paletteHoverTip;
      if (!tip) return { display: "none" };
      return {
        left: tip.x + "px",
        top: tip.y + "px",
      };
    },

    /**
     * Toggle floor help from the ? control (click).
     * @param event - click event
     * @param kind - "floor"
     */
    toggleStructureHelp(event, kind) {
      if (this.structureHelpKind === kind && this.paletteHoverTip) {
        this.structureHelpKind = null;
        this.hidePaletteTip();
        return;
      }
      const copy =
        {
          label: "Floor",
          description:
            "A floor is one story of the building (Ground, Floor 1, …). Higher floors show the floor below as a faded reference; enable Snap to align new work to it. Terrain is available only on Ground.",
        };
      this.showPaletteTip(event, copy.label, copy.description);
      this.structureHelpKind = kind;
    },

    /** Close structure help if open. */
    hideStructureHelp() {
      if (!this.structureHelpKind) return;
      this.structureHelpKind = null;
      this.hidePaletteTip();
    },

    startPaletteDrag(e, type) {
      if (e.button !== 0) return;
      if (type === "terrain" && !this.canPlaceTerrain()) return;
      e.preventDefault();
      this.hidePaletteTip();

      const def = CATALOG[type];
      this.paletteDrag = {
        active: true,
        type,
        x: e.clientX,
        y: e.clientY,
        width: def.defaults.width,
        height: def.defaults.height,
        pointerId: e.pointerId,
      };

      const onMove = (ev: PointerEvent) => {
        if (!this.paletteDrag.active) return;
        this.paletteDrag.x = ev.clientX;
        this.paletteDrag.y = ev.clientY;
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);

        if (!this.paletteDrag.active) return;
        this.placeFromPalette(ev.clientX, ev.clientY, type);
        this.paletteDrag.active = false;
        this.paletteDrag.type = null;
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },

    placeFromPalette(clientX, clientY, type) {
      if (!isObjectType(type)) return;
      if (type === "terrain" && !this.canPlaceTerrain()) return;
      const viewport = this.$refs.viewport;
      if (!viewport) return;

      const rect = viewport.getBoundingClientRect();
      // Only place if pointer is over the canvas
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return;
      }

      const def = CATALOG[type];
      const worldX = (clientX - rect.left - this.panX) / this.zoom - def.defaults.width / 2;
      const worldY = (clientY - rect.top - this.panY) / this.zoom - def.defaults.height / 2;

      const floorId = this.activeFloorId || "";
      let obj = createObject(type, {
        x: worldX,
        y: worldY,
        floorId,
      });

      const partners = this.snapPartners();
      const snapped = snapPosition(obj, partners, type, {
        useGrid: true,
        zoom: this.zoom || 1,
      });
      obj = { ...obj, x: snapped.x, y: snapped.y };

      this.pushHistory();
      this.objects.push(obj);
      this.selectedIds = [obj.id];
      this.selectedId = obj.id;
      // Placement tools are single-use: return to the default Select tool.
      this.setTool("select");

      // Brief snap guide feedback
      if (snapped.active) {
        this.snapGuides = { v: snapped.guides.v, h: snapped.guides.h, active: true };
        setTimeout(() => {
          this.snapGuides = { v: null, h: null, active: false };
        }, 250);
      }
    },

    /**
     * Domain factory for tests and internal use (no window globals).
     * @param type - Catalog type
     * @param overrides - Field overrides
     */
    createObject(type, overrides = {}) {
      return createObject(type as ObjectType, overrides);
    },

    /**
     * Meters → world pixels (test/helper surface).
     * @param meters - Length in meters
     */
    m(meters) {
      return unitToPx(Number(meters) || 0, "m");
    },
  };

  // Alpine injects $nextTick and $refs before init runs on the #app component.
  return app as FloorPlanApp;
}
