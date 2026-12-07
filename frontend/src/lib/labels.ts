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

export const ALERT_STATUS_STYLES: Record<AlertStatus, string> = {
  [AlertStatus.NEW]: "bg-rose-100 text-rose-800",
  [AlertStatus.UNDER_REVIEW]: "bg-amber-100 text-amber-800",
  [AlertStatus.CONFIRMED]: "bg-emerald-100 text-emerald-800",
  [AlertStatus.DISMISSED]: "bg-slate-100 text-slate-600",
};

export const SIGNALEMENT_STATUS_LABELS: Record<SignalementStatus, string> = {
  [SignalementStatus.ACTIF]: "Actif",
  [SignalementStatus.CLOS]: "Clos",
};

export const SIGNALEMENT_STATUS_STYLES: Record<SignalementStatus, string> = {
  [SignalementStatus.ACTIF]: "bg-rose-100 text-rose-800",
  [SignalementStatus.CLOS]: "bg-slate-100 text-slate-600",
};

export const SIMULATION_STATE_LABELS: Record<SimulationState, string> = {
  [SimulationState.RUNNING]: "En cours",
  [SimulationState.PAUSED]: "En pause",
  [SimulationState.STOPPED]: "Arrêtée",
};

export const SIMULATION_STATE_STYLES: Record<SimulationState, string> = {
  [SimulationState.RUNNING]: "bg-emerald-100 text-emerald-800",
  [SimulationState.PAUSED]: "bg-amber-100 text-amber-800",
  [SimulationState.STOPPED]: "bg-slate-100 text-slate-700",
};
