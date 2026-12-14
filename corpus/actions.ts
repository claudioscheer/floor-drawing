/**
 * Commands this corpus is allowed to execute.
 * A refusal lists these rows. It does not invent a capability from the sentence.
 */

import type { CorpusAction } from "./types";

/** Closed action list for the first command corpus. */
export const CORPUS_ACTIONS: readonly CorpusAction[] = [
  {
    id: "addObject",
    requiresSelection: false,
    summaryEn: "Add a room, wall, door, window, terrain, or piece of furniture",
    summaryPt: "Adicionar um cômodo, parede, porta, janela, terreno ou móvel",
    summaryEs: "Agregar una habitación, pared, puerta, ventana, terreno o mueble",
  },
  {
    id: "addFloor",
    requiresSelection: false,
    summaryEn: "Add a building floor",
    summaryPt: "Adicionar um andar",
    summaryEs: "Agregar un piso",
  },
  {
    id: "renameFloor",
    requiresSelection: false,
    summaryEn: "Rename the current floor",
    summaryPt: "Renomear o andar atual",
    summaryEs: "Renombrar el piso actual",
  },
  {
    id: "deleteFloor",
    requiresSelection: false,
    summaryEn: "Delete the current floor",
    summaryPt: "Apagar o andar atual",
    summaryEs: "Eliminar el piso actual",
  },
  {
    id: "resize",
    requiresSelection: true,
    summaryEn: "Change the width or depth of the selection",
    summaryPt: "Mudar a largura ou a profundidade da seleção",
    summaryEs: "Cambiar el ancho o el fondo de la selección",
  },
  {
    id: "rename",
    requiresSelection: true,
    summaryEn: "Rename the selection",
    summaryPt: "Renomear a seleção",
    summaryEs: "Renombrar la selección",
  },
  {
    id: "rotate",
    requiresSelection: true,
    summaryEn: "Rotate the selection",
    summaryPt: "Girar a seleção",
    summaryEs: "Girar la selección",
  },
  {
    id: "delete",
    requiresSelection: true,
    summaryEn: "Delete the selection",
    summaryPt: "Apagar a seleção",
    summaryEs: "Eliminar la selección",
  },
  {
    id: "duplicate",
    requiresSelection: true,
    summaryEn: "Duplicate the selection",
    summaryPt: "Duplicar a seleção",
    summaryEs: "Duplicar la selección",
  },
];
