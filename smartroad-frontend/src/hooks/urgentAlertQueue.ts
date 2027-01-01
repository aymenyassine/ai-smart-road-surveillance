import type { AlertListItemResponse } from "../types/domain";

export interface UrgentAlertQueueState {
  readonly pending: readonly AlertListItemResponse[];
  readonly seenIds: ReadonlySet<number>;
}

export type UrgentAlertQueueAction =
  | { type: "enqueue"; alert: AlertListItemResponse }
  | { type: "acknowledge"; id: number };

export function createUrgentAlertQueue(): UrgentAlertQueueState {
  return { pending: [], seenIds: new Set<number>() };
}

export function urgentAlertQueueReducer(
  state: UrgentAlertQueueState,
  action: UrgentAlertQueueAction,
): UrgentAlertQueueState {
  if (action.type === "acknowledge") {
    return { ...state, pending: state.pending.filter((alert) => alert.id !== action.id) };
  }
  if (state.seenIds.has(action.alert.id)) return state;
  const seenIds = new Set(state.seenIds);
  seenIds.add(action.alert.id);
  return { pending: [...state.pending, action.alert], seenIds };
}
