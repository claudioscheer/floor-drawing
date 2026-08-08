/**
 * Projects library: API client + document helpers.
 * No DOM/window — download stays in @fp/app.
 */

export {
  ProjectsApiError,
  listProjects,
  getProject,
  createProject,
  updateProject,
  duplicateProject,
  deleteProject,
} from "./client";

export {
  emptyPlanDocument,
  buildPlanDocument,
  normalizePlanDocument,
  planDocumentToExport,
  planImportFromJson,
  planImportFromText,
} from "./document";

export type { PlanDocumentSource, PlanImportResult } from "./document";

export {
  PROJECTS_LIST_PATH,
  isProjectId,
  projectPath,
  parseProjectIdFromPath,
  isProjectsListPath,
} from "./routes";

export {
  DEFAULT_FLOOR_ID,
  createDefaultStructure,
  normalizeFloors,
  ensureObjectStructure,
  nextFloorName,
} from "./structure";
