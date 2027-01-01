import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlateDisplay } from "./PlateDisplay";
import {
  Bell,
  ClipboardCheck,
  Gavel,
  Image as ImageIcon,
  Radio,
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
  ALERT_STATUS_STYLES,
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
    setLiveAlerts((previous) => [
      incoming,
      ...previous.filter((item) => item.id !== incoming.id),
    ]);
  }, []);

  const handleAlertUpdated = useCallback(
    (updated: AlertDetailResponse) => {
      setLiveAlerts((previous) =>
        previous.map((item) =>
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
    const seenIds = new Set<number>();

    for (const alert of liveAlerts) {
      if (!seenIds.has(alert.id)) {
        seenIds.add(alert.id);
        merged.push(alert);
      }
    }

    for (const alert of initialPage?.content ?? []) {
      if (!seenIds.has(alert.id)) {
        seenIds.add(alert.id);
        merged.push(alert);
      }
    }

    return merged;
  }, [liveAlerts, initialPage]);

  const isConnected = status === "connected";

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-rose-700" />
          <h2 className="text-sm font-semibold text-slate-800">
            Alertes temps réel ({alerts.length})
          </h2>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            isConnected
              ? "bg-emerald-100 text-emerald-800"
              : "bg-slate-100 text-slate-600"
          }`}
        >
          {isConnected ? (
            <Radio className="h-3.5 w-3.5" />
          ) : (
            <WifiOff className="h-3.5 w-3.5" />
          )}
          {isConnected ? "Connecté" : "Déconnecté"}
        </span>
      </div>

      {lastError && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Flux WebSocket : {lastError}
        </p>
      )}

      {quickActionError && (
        <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {quickActionError}
        </p>
      )}

      {isError && (
        <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          Impossible de charger les alertes initiales (<code>GET /api/v1/alerts</code>).
        </p>
      )}

      {isLoading ? (
        <p className="py-6 text-center text-sm text-slate-500">
          Chargement des alertes...
        </p>
      ) : alerts.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">
          Aucune alerte enregistrée pour le moment.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Type</th>
                <th className="py-2 pr-3 font-medium">Statut</th>
                <th className="py-2 pr-3 font-medium">Plaque</th>
                <th className="py-2 pr-3 font-medium">Caméra</th>
                <th className="py-2 pr-3 font-medium">OCR</th>
                <th className="py-2 pr-3 font-medium">Horodatage</th>
                <th className="py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {alerts.map((alert) => (
                <tr key={alert.id} className="text-slate-700">
                  <td className="py-2.5 pr-3 font-medium text-slate-900">
                    {ALERT_TYPE_LABELS[alert.typeAlerte]}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${ALERT_STATUS_STYLES[alert.statut]}`}
                    >
                      {ALERT_STATUS_LABELS[alert.statut]}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3">
                    <PlateDisplay value={alert.matriculeLu} />
                  </td>
                  <td className="py-2.5 pr-3">
                    {alert.cameraNom ?? alert.cameraId ?? "—"}
                  </td>
                  <td className="py-2.5 pr-3">
                    {formatPercent(alert.confianceOcr)}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-slate-500">
                    {formatDateTime(alert.createdAt)}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      {alert.statut === AlertStatus.NEW && (
                        <button
                          type="button"
                          disabled={quickReviewMutation.isPending}
                          onClick={() => quickReviewMutation.mutate(alert.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Prendre en charge
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedAlertId(alert.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Gavel className="h-3.5 w-3.5" />
                        Examiner / Décider
                      </button>
                      {alert.detectionId !== null && (
                        <button
                          type="button"
                          onClick={() => {
                            const detectionId = alert.detectionId;
                            if (detectionId !== null) {
                              setSelectedCapture({
                                detectionId,
                                plateLabel: alert.matriculeLu ?? "Inconnue",
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          Voir capture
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
    </section>
  );
}
