import {
  AlertStatus,
  AlertType,
  SignalementStatus,
  SimulationState,
} from "../types/domain";

export const ALERT_TYPE_LABELS: Record<AlertType, string> = {
  [AlertType.VEHICLE_MATCH]: "Correspondance véhicule",
  [AlertType.ATTRIBUTE_MISMATCH]: "Incohérence attributs",
  [AlertType.LOW_CONFIDENCE]: "Confiance OCR faible",
};

export const ALERT_STATUS_LABELS: Record<AlertStatus, string> = {
  [AlertStatus.NEW]: "Nouvelle",
  [AlertStatus.UNDER_REVIEW]: "En cours",
  [AlertStatus.CONFIRMED]: "Confirmée",
  [AlertStatus.DISMISSED]: "Écartée",
};

export const SIGNALEMENT_STATUS_LABELS: Record<SignalementStatus, string> = {
  [SignalementStatus.ACTIF]: "Actif",
  [SignalementStatus.CLOS]: "Clos",
};

export const SIMULATION_STATE_LABELS: Record<SimulationState, string> = {
  [SimulationState.RUNNING]: "En cours",
  [SimulationState.PAUSED]: "En pause",
  [SimulationState.STOPPED]: "Arrêtée",
};
