import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  ClipboardCheck,
  Gavel,
  Image as ImageIcon,
  WifiOff,
} from "lucide-react";
import { fetchAlerts, startAlertReview } from "../api/alerts";
import { useAlertStream } from "../hooks/useAlertStream";
import {
  extractApiErrorMessage,
  formatDateTime,
  formatPercent,
} from "../lib/formatters";
import {
  ALERT_STATUS_LABELS,
  ALERT_TYPE_LABELS,
} from "../lib/labels";
import {
  AlertStatus,
  type AlertDetailResponse,
  type AlertListItemResponse,
  type PageResponse,
} from "../types/domain";
import { AlertDecisionModal } from "./AlertDecisionModal";
import { CaptureModal } from "./CaptureModal";

export interface AlertsLivePanelProps {
  enabled: boolean;
}

function toAlertListItem(
  detail: AlertDetailResponse,
  existing?: AlertListItemResponse
): AlertListItemResponse {
  return {
    id: detail.id,
    typeAlerte: detail.typeAlerte,
    statut: detail.statut,
    createdAt: detail.createdAt,
    detectionId: detail.detection?.id ?? existing?.detectionId ?? null,
    matriculeLu: detail.detection?.matriculeLu ?? existing?.matriculeLu ?? null,
    cameraId: detail.detection?.cameraId ?? existing?.cameraId ?? null,
    cameraNom: detail.detection?.cameraNom ?? existing?.cameraNom ?? null,
    confianceOcr:
      detail.detection?.confianceOcr ?? existing?.confianceOcr ?? null,
    signalementId: detail.signalement?.id ?? existing?.signalementId ?? null,
    decidedBy: detail.decidedBy,
    decidedAt: detail.decidedAt,
  };
}

const STATUS_CLASS: Record<AlertStatus, string> = {
  [AlertStatus.NEW]: "badge badge-new",
  [AlertStatus.UNDER_REVIEW]: "badge badge-review",
  [AlertStatus.CONFIRMED]: "badge badge-confirmed",
  [AlertStatus.DISMISSED]: "badge badge-dismissed",
};

export function AlertsLivePanel({ enabled }: AlertsLivePanelProps) {
  const queryClient = useQueryClient();
  const [liveAlerts, setLiveAlerts] = useState<AlertListItemResponse[]>([]);
  const [selectedAlertId, setSelectedAlertId] = useState<number | null>(null);
  const [quickActionError, setQuickActionError] = useState<string | null>(null);
  const [selectedCapture, setSelectedCapture] = useState<{
    detectionId: number;
    plateLabel: string;
  } | null>(null);

  const { data: initialPage, isLoading, isError } = useQuery<
    PageResponse<AlertListItemResponse>
  >({
    queryKey: ["alerts"],
    queryFn: () => fetchAlerts({ page: 0, size: 20 }),
    enabled,
  });

  const handleIncomingAlert = useCallback((incoming: AlertListItemResponse) => {
    setLiveAlerts((prev) => [
      incoming,
      ...prev.filter((item) => item.id !== incoming.id),
    ]);
  }, []);

  const handleAlertUpdated = useCallback(
    (updated: AlertDetailResponse) => {
      setLiveAlerts((prev) =>
        prev.map((item) =>
          item.id === updated.id ? toAlertListItem(updated, item) : item
        )
      );
      void queryClient.invalidateQueries({ queryKey: ["alerts"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    [queryClient]
  );

  const quickReviewMutation = useMutation({
    mutationFn: (alertId: number) => startAlertReview(alertId),
    onSuccess: (updated) => {
      setQuickActionError(null);
      handleAlertUpdated(updated);
    },
    onError: (err: unknown) => {
      setQuickActionError(
        extractApiErrorMessage(err, "Impossible de prendre en charge l'alerte.")
      );
    },
  });

  const { status, lastError } = useAlertStream({
    enabled,
    onAlert: handleIncomingAlert,
  });

  const alerts = useMemo<AlertListItemResponse[]>(() => {
    const merged: AlertListItemResponse[] = [];
    const seen = new Set<number>();
    for (const a of liveAlerts) {
      if (!seen.has(a.id)) { seen.add(a.id); merged.push(a); }
    }
    for (const a of initialPage?.content ?? []) {
      if (!seen.has(a.id)) { seen.add(a.id); merged.push(a); }
    }
    return merged;
  }, [liveAlerts, initialPage]);

  const isConnected = status === "connected";

  return (
    <>
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <Bell size={15} />
            Alertes en direct
            <span
              style={{
                fontSize: 11,
                fontWeight: 500,
                color: "var(--color-text-secondary)",
                marginLeft: 2,
              }}
            >
              ({alerts.length})
            </span>
          </div>

          <span className={`live-badge${!isConnected ? " " : ""}`}
            style={!isConnected ? { background: "#f9fafb", borderColor: "#e5e7eb", color: "#6b7280" } : undefined}
          >
            {isConnected ? (
              <>
                <span className="pulse" />
                En direct
              </>
            ) : (
              <>
                <WifiOff size={11} />
                Déconnecté
              </>
            )}
          </span>
        </div>

        <div className="card-body">
          {lastError && (
            <div className="msg msg-warn">Flux WebSocket : {lastError}</div>
          )}
          {quickActionError && (
            <div className="msg msg-error">{quickActionError}</div>
          )}
          {isError && (
            <div className="msg msg-error">
              Impossible de charger les alertes initiales (<code>GET /api/v1/alerts</code>).
            </div>
          )}

          {isLoading ? (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              Chargement des alertes…
            </div>
          ) : alerts.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              Aucune alerte enregistrée pour le moment.
            </div>
          ) : (
            <div className="overflow-x">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Statut</th>
                    <th>Plaque</th>
                    <th>Caméra</th>
                    <th>OCR</th>
                    <th>Horodatage</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.map((alert) => (
                    <tr key={alert.id}>
                      <td style={{ fontWeight: 500 }}>
                        {ALERT_TYPE_LABELS[alert.typeAlerte]}
                      </td>
                      <td>
                        <span className={STATUS_CLASS[alert.statut] ?? "badge badge-dismissed"}>
                          {ALERT_STATUS_LABELS[alert.statut]}
                        </span>
                      </td>
                      <td>
                        {alert.matriculeLu ? (
                          <span className="plate-text">{alert.matriculeLu}</span>
                        ) : "—"}
                      </td>
                      <td style={{ color: "var(--color-text-secondary)" }}>
                        {alert.cameraNom ?? alert.cameraId ?? "—"}
                      </td>
                      <td style={{ color: "var(--color-text-secondary)" }}>
                        {formatPercent(alert.confianceOcr)}
                      </td>
                      <td style={{ color: "var(--color-text-secondary)", whiteSpace: "nowrap" }}>
                        {formatDateTime(alert.createdAt)}
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                          {alert.statut === AlertStatus.NEW && (
                            <button
                              type="button"
                              className="btn btn-warn btn-sm"
                              disabled={quickReviewMutation.isPending}
                              onClick={() => quickReviewMutation.mutate(alert.id)}
                            >
                              <ClipboardCheck size={12} />
                              Prendre en charge
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-default btn-sm"
                            onClick={() => setSelectedAlertId(alert.id)}
                          >
                            <Gavel size={12} />
                            Examiner
                          </button>
                          {alert.detectionId !== null && (
                            <button
                              type="button"
                              className="btn btn-default btn-sm"
                              onClick={() => {
                                const id = alert.detectionId;
                                if (id !== null) {
                                  setSelectedCapture({
                                    detectionId: id,
                                    plateLabel: alert.matriculeLu ?? "Inconnue",
                                  });
                                }
                              }}
                            >
                              <ImageIcon size={12} />
                              Capture
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {selectedAlertId !== null && (
        <AlertDecisionModal
          alertId={selectedAlertId}
          onAlertUpdated={handleAlertUpdated}
          onClose={() => setSelectedAlertId(null)}
        />
      )}
      {selectedCapture && (
        <CaptureModal
          detectionId={selectedCapture.detectionId}
          plateLabel={selectedCapture.plateLabel}
          onClose={() => setSelectedCapture(null)}
        />
      )}
    </>
  );
}
