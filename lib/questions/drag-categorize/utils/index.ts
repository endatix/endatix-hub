export { getDisplayLabel, hasExplicitLabel } from "./item-labels";
export { resolveAnswerZones } from "./answer-display";
export { itemLabel, pdfLabelText, zoneLabel } from "./answer-labels";
export type { DragCategorizeLabel } from "./answer-labels";
export type {
  AnswerItemDisplay,
  AnswerZoneDisplay,
} from "./answer-display";
export {
  createPlacement,
  getItemZones,
  isItemPlaced,
  isPlacementEmpty,
  parsePlacement,
  placeItem,
  reconcilePlacement,
} from "./zone-helpers";
export type {
  PlacementByItem,
  PlaceItemOptions,
  ReconcilePlacementOptions,
  ReconcilePlacementResult,
} from "./zone-helpers";
