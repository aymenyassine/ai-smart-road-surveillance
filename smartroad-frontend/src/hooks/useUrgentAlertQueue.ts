import { useCallback, useReducer } from "react";
import { AlertType, type AlertListItemResponse } from "../types/domain";
import { createUrgentAlertQueue, urgentAlertQueueReducer } from "./urgentAlertQueue";

/** Keep the current notification stable while subsequent alerts wait in order. */
export function useUrgentAlertQueue() {
  const [{ pending }, dispatch] = useReducer(
    urgentAlertQueueReducer,
    undefined,
    createUrgentAlertQueue,
  );

  const enqueue = useCallback((alert: AlertListItemResponse) => {
    if (
      alert.typeAlerte !== AlertType.VEHICLE_MATCH &&
      alert.typeAlerte !== AlertType.ATTRIBUTE_MISMATCH
    ) return;
    dispatch({ type: "enqueue", alert });
  }, []);

  const acknowledge = useCallback((id: number) => {
    dispatch({ type: "acknowledge", id });
  }, []);

  return { currentAlert: pending[0] ?? null, pendingCount: pending.length, enqueue, acknowledge };
}
