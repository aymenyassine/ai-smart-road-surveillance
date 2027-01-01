import axios from "axios";
import type { ApiErrorResponse, FieldValidationError } from "../types/domain";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFieldValidationError(value: unknown): value is FieldValidationError {
  return (
    isRecord(value) &&
    typeof value.field === "string" &&
    typeof value.message === "string"
  );
}

function parseApiErrorResponse(data: unknown): Partial<ApiErrorResponse> | null {
  if (!isRecord(data)) {
    return null;
  }
  const message = typeof data.message === "string" ? data.message : undefined;
  const fieldErrors = Array.isArray(data.fieldErrors)
    ? data.fieldErrors.filter(isFieldValidationError)
    : undefined;

  return { message, fieldErrors };
}

export function extractApiErrorMessage(
  error: unknown,
  fallback: string
): string {
  if (!axios.isAxiosError(error)) {
    return fallback;
  }

  const status = error.response?.status;
  const parsed = parseApiErrorResponse(error.response?.data);

  if (parsed?.fieldErrors && parsed.fieldErrors.length > 0) {
    const details = parsed.fieldErrors
      .map((item) => `${item.field} : ${item.message}`)
      .join(" ; ");
    return `Validation invalide (${status ?? 400}) — ${details}`;
  }

  if (parsed?.message && parsed.message.trim().length > 0) {
    return status ? `${parsed.message} (${status})` : parsed.message;
  }

  if (status === 409) {
    return "Conflit d'état métier : l'opération n'est plus autorisée (409).";
  }
  if (status === 400) {
    return "Données de requête invalides (400).";
  }
  if (status === 403) {
    return "Action non autorisée pour votre rôle (403).";
  }
  if (status === 404) {
    return "Ressource introuvable (404).";
  }

  return status ? `${fallback} (${status})` : fallback;
}

export function formatDateTime(isoTimestamp: string | null): string {
  if (!isoTimestamp) {
    return "—";
  }
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatPercent(value: number | null): string {
  if (value === null) {
    return "—";
  }
  return `${Math.round(value * 100)} %`;
}
