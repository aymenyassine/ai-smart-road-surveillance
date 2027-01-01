import { useEffect, useRef, useState } from "react";
import { Client, type IFrame, type IMessage } from "@stomp/stompjs";
import { keycloak } from "../auth/keycloak";
import {
  AlertStatus,
  AlertType,
  type AlertListItemResponse,
} from "../types/domain";

export type AlertStreamStatus = "connected" | "disconnected";

export interface UseAlertStreamOptions {
  enabled: boolean;
  onAlert: (alert: AlertListItemResponse) => void;
}

export interface UseAlertStreamResult {
  status: AlertStreamStatus;
  lastError: string | null;
}

const ALERT_TOPIC = "/topic/alerts";
const RECONNECT_DELAY_MS = 5000;
const HEARTBEAT_MS = 10000;

const VALID_ALERT_TYPES = new Set<string>(Object.values(AlertType));
const VALID_ALERT_STATUSES = new Set<string>(Object.values(AlertStatus));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullableNumber(value: unknown): value is number | null {
  return (
    value === null || (typeof value === "number" && Number.isFinite(value))
  );
}

function isAlertType(value: unknown): value is AlertType {
  return typeof value === "string" && VALID_ALERT_TYPES.has(value);
}

function isAlertStatus(value: unknown): value is AlertStatus {
  return typeof value === "string" && VALID_ALERT_STATUSES.has(value);
}

export function isAlertListItemResponse(
  value: unknown
): value is AlertListItemResponse {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    isAlertType(value.typeAlerte) &&
    isAlertStatus(value.statut) &&
    typeof value.createdAt === "string" &&
    isNullableNumber(value.detectionId) &&
    isNullableString(value.matriculeLu) &&
    isNullableString(value.cameraId) &&
    isNullableString(value.cameraNom) &&
    isNullableNumber(value.confianceOcr) &&
    isNullableNumber(value.signalementId) &&
    isNullableNumber(value.decidedBy) &&
    isNullableString(value.decidedAt)
  );
}

function buildWebSocketUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

export function useAlertStream({
  enabled,
  onAlert,
}: UseAlertStreamOptions): UseAlertStreamResult {
  const [status, setStatus] = useState<AlertStreamStatus>("disconnected");
  const [lastError, setLastError] = useState<string | null>(null);
  const onAlertRef = useRef(onAlert);

  useEffect(() => {
    onAlertRef.current = onAlert;
  }, [onAlert]);

  useEffect(() => {
    if (!enabled) {
      setStatus("disconnected");
      setLastError(null);
      return;
    }

    let active = true;

    const client = new Client({
      brokerURL: buildWebSocketUrl(),
      reconnectDelay: RECONNECT_DELAY_MS,
      heartbeatIncoming: HEARTBEAT_MS,
      heartbeatOutgoing: HEARTBEAT_MS,
      beforeConnect: async () => {
        try {
          if (keycloak.authenticated) {
            await keycloak.updateToken(30);
          }
        } catch {
          if (active) {
            setLastError("Échec du renouvellement de session Keycloak");
          }
        }
        client.connectHeaders = keycloak.token
          ? { Authorization: `Bearer ${keycloak.token}` }
          : {};
      },
      onConnect: () => {
        if (!active) {
          return;
        }
        setStatus("connected");
        setLastError(null);
        client.subscribe(ALERT_TOPIC, (frame: IMessage) => {
          if (!active) {
            return;
          }
          try {
            const parsed: unknown = JSON.parse(frame.body);
            if (isAlertListItemResponse(parsed)) {
              onAlertRef.current(parsed);
            } else {
              setLastError("Message d'alerte reçu dans un format invalide");
            }
          } catch {
            setLastError("Impossible de décoder le message WebSocket");
          }
        });
      },
      onDisconnect: () => {
        if (active) {
          setStatus("disconnected");
        }
      },
      onWebSocketClose: () => {
        if (active) {
          setStatus("disconnected");
        }
      },
      onStompError: (frame: IFrame) => {
        if (!active) {
          return;
        }
        setStatus("disconnected");
        const reason = frame.headers.message;
        setLastError(
          reason ? `Erreur STOMP : ${reason}` : "Erreur de connexion STOMP"
        );
      },
      onWebSocketError: () => {
        if (!active) {
          return;
        }
        setStatus("disconnected");
        setLastError("Connexion WebSocket interrompue");
      },
    });

    client.activate();

    return () => {
      active = false;
      setStatus("disconnected");
      void client.deactivate();
    };
  }, [enabled]);

  return { status, lastError };
}
