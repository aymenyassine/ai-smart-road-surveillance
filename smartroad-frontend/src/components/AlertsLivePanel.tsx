import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Gavel,
  Image as ImageIcon,
  Radio,
  WifiOff,
} from "lucide-react";
import { fetchAlerts, startAlertReview } from "../api/alerts";
import type { AlertStreamStatus } from "../hooks/useAlertStream";
import { cn } from "../lib/cn";
import {
  extractApiErrorMessage,
  formatDateTime,
  formatPercent,
} from "../lib/formatters";
import { ALERT_STATUS_LABELS, ALERT_TYPE_LABELS } from "../lib/labels";
import {
  AlertStatus,
  AlertType,
  type AlertDetailResponse,
  type AlertListItemResponse,
  type PageResponse,
} from "../types/domain";
import { AlertDecisionModal } from "./AlertDecisionModal";
import { CaptureModal } from "./CaptureModal";
import { PlateDisplay } from "./PlateDisplay";
import { Button } from "./ui/Button";
import { EmptyState, ErrorAlert, Skeleton } from "./ui/FeedbackStates";
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelDescription,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "./ui/Panel";
import { StatusBadge, type StatusBadgeTone } from "./ui/StatusBadge";

export interface AlertsLivePanelProps {
  enabled: boolean;
  streamStatus: AlertStreamStatus;
  streamError: string | null;
  liveAlerts: AlertListItemResponse[];
  setLiveAlerts: Dispatch<SetStateAction<AlertListItemResponse[]>>;
  onOverlayChange?: (open: boolean) => void;
}

type StatusFilter = "ALL" | AlertStatus;

const STATUS_FILTER_OPTIONS: ReadonlyArray<{
  readonly value: StatusFilter;
  readonly label: string;
}> = [
  { value: "ALL", label: "Toutes" },
  { value: AlertStatus.NEW, label: ALERT_STATUS_LABELS[AlertStatus.NEW] },
  {
    value: AlertStatus.UNDER_REVIEW,
    label: ALERT_STATUS_LABELS[AlertStatus.UNDER_REVIEW],
  },
  {
    value: AlertStatus.CONFIRMED,
    label: ALERT_STATUS_LABELS[AlertStatus.CONFIRMED],
  },
  {
    value: AlertStatus.DISMISSED,
    label: ALERT_STATUS_LABELS[AlertStatus.DISMISSED],
  },
];

const ALERT_STATUS_TONES: Record<AlertStatus, StatusBadgeTone> = {
  [AlertStatus.NEW]: "danger",
  [AlertStatus.UNDER_REVIEW]: "warning",
  [AlertStatus.CONFIRMED]: "success",
  [AlertStatus.DISMISSED]: "neutral",
};

const ALERT_TYPE_ACCENT_BORDER: Record<AlertType, string> = {
  [AlertType.VEHICLE_MATCH]: "border-l-destructive",
  [AlertType.ATTRIBUTE_MISMATCH]: "border-l-warning",
  [AlertType.LOW_CONFIDENCE]: "border-l-info",
};

export function toAlertListItem(
  detail: AlertDetailResponse,
  existing?: AlertListItemResponse,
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

const ALERTS_PAGE_SIZE = 10;

export function AlertsLivePanel({
  enabled, streamStatus: status, streamError: lastError, liveAlerts, setLiveAlerts, onOverlayChange,
}: AlertsLivePanelProps) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const lastAnnouncedId = useRef<number | null>(null);
  const [selectedAlertId, setSelectedAlertId] = useState<number | null>(null);
  const [quickActionError, setQuickActionError] = useState<string | null>(null);
  const [selectedCapture, setSelectedCapture] = useState<{
    detectionId: number;
    plateLabel: string;
  } | null>(null);

  // Defer urgent dialogs while the user is examining a decision or capture.
  useEffect(() => {
    onOverlayChange?.(selectedAlertId !== null || selectedCapture !== null);
    return () => onOverlayChange?.(false);
  }, [onOverlayChange, selectedAlertId, selectedCapture]);

  const {
    data: initialPage,
    isLoading,
    isError,
    refetch,
  } = useQuery<PageResponse<AlertListItemResponse>>({
    queryKey: ["alerts", page, statusFilter],
    queryFn: () =>
      fetchAlerts({
        page,
        size: ALERTS_PAGE_SIZE,
        statut: statusFilter === "ALL" ? undefined : statusFilter,
      }),
    enabled,
  });

  useEffect(() => {
    const incoming = liveAlerts[0];
    if (!incoming || incoming.id === lastAnnouncedId.current) return;
    lastAnnouncedId.current = incoming.id;
    const plateInfo = incoming.matriculeLu
      ? ` — Plaque ${incoming.matriculeLu}`
      : "";
    setLiveAnnouncement(
      `Nouvelle alerte : ${ALERT_TYPE_LABELS[incoming.typeAlerte]}${plateInfo}`,
    );
  }, [liveAlerts]);

  const handleAlertUpdated = useCallback(
    (updated: AlertDetailResponse) => {
      setLiveAlerts((previous) =>
        previous.map((item) =>
          item.id === updated.id ? toAlertListItem(updated, item) : item,
        ),
      );
      void queryClient.invalidateQueries({ queryKey: ["alerts"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    [queryClient, setLiveAlerts],
  );

  const quickReviewMutation = useMutation({
    mutationFn: (alertId: number) => startAlertReview(alertId),
    onSuccess: (updated) => {
      setQuickActionError(null);
      handleAlertUpdated(updated);
    },
    onError: (err: unknown) => {
      setQuickActionError(
        extractApiErrorMessage(err, "Impossible de prendre en charge l'alerte."),
      );
    },
  });

  const alerts = useMemo<AlertListItemResponse[]>(() => {
    const merged: AlertListItemResponse[] = [];
    const seenIds = new Set<number>();
    const liveById = new Map(liveAlerts.map((alert) => [alert.id, alert]));

    if (page === 0) {
      for (const alert of liveAlerts) {
        const matchesFilter =
          statusFilter === "ALL" || alert.statut === statusFilter;
        if (matchesFilter && !seenIds.has(alert.id)) {
          seenIds.add(alert.id);
          merged.push(alert);
        }
      }
    }

    for (const item of initialPage?.content ?? []) {
      const alert = liveById.get(item.id) ?? item;
      const matchesFilter = statusFilter === "ALL" || alert.statut === statusFilter;
      if (matchesFilter && !seenIds.has(alert.id)) {
        seenIds.add(alert.id);
        merged.push(alert);
      }
    }

    return merged;
  }, [liveAlerts, initialPage, page, statusFilter]);

  const handleSelectFilter = (nextFilter: StatusFilter) => {
    setStatusFilter(nextFilter);
    setPage(0);
  };

  const isConnected = status === "connected";

  return (
    <Panel density="compact">
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>

      <PanelHeader>
        <div className="flex items-center gap-2">
          <Bell className="size-4 shrink-0 text-destructive" aria-hidden="true" />
          <PanelTitle className="tabular-nums">
            Alertes temps réel ({alerts.length})
          </PanelTitle>
        </div>
        <PanelDescription>
          File de triage en direct et historique paginé des alertes.
        </PanelDescription>
        <PanelAction>
          <StatusBadge tone={isConnected ? "success" : "neutral"} dot>
            {isConnected ? (
              <Radio className="size-3" aria-hidden="true" />
            ) : (
              <WifiOff className="size-3" aria-hidden="true" />
            )}
            {isConnected ? "Connecté" : "Déconnecté"}
          </StatusBadge>
        </PanelAction>
      </PanelHeader>

      <PanelBody className="space-y-4">
        <div
          role="group"
          aria-label="Filtrer les alertes par statut"
          className="flex flex-wrap items-center gap-1.5"
        >
          {STATUS_FILTER_OPTIONS.map((option) => {
            const isActive = statusFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectFilter(option.value)}
                className={cn(
                  "inline-flex min-h-8 pointer-coarse:min-h-11 items-center rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none",
                  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  isActive
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-surface-subtle text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {lastError !== null && (
          <ErrorAlert
            title="Flux WebSocket interrompu"
            message={lastError}
          />
        )}

        {quickActionError !== null && (
          <ErrorAlert message={quickActionError} />
        )}

        {isError && (
          <ErrorAlert
            title="Chargement impossible"
            message="Impossible de charger les alertes initiales (GET /api/v1/alerts)."
            retryAction={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  void refetch();
                }}
              >
                Réessayer
              </Button>
            }
          />
        )}

        {isLoading ? (
          <div
            className="space-y-2"
            aria-busy="true"
            aria-label="Chargement des alertes"
          >
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={`alert-skeleton-${index}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-subtle px-3.5 py-3"
              >
                <div className="space-y-2">
                  <Skeleton className="h-3.5 w-44" />
                  <Skeleton className="h-3 w-64" />
                </div>
                <Skeleton className="h-8 w-28" />
              </div>
            ))}
          </div>
        ) : alerts.length === 0 ? (
          <EmptyState
            icon={<Bell className="size-4" />}
            title={
              statusFilter === "ALL"
                ? "Aucune alerte enregistrée"
                : `Aucune alerte « ${ALERT_STATUS_LABELS[statusFilter]} »`
            }
            description={
              statusFilter === "ALL"
                ? "Les nouvelles détections à arbitrer apparaîtront automatiquement ici."
                : "Aucune alerte ne correspond au filtre sélectionné."
            }
            action={
              statusFilter !== "ALL" ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleSelectFilter("ALL")}
                >
                  Afficher toutes les alertes
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul
            className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-subtle"
            aria-label="Liste des alertes"
          >
            {alerts.map((alert) => (
              <li
                key={alert.id}
                className={cn(
                  "flex flex-col gap-3 border-l-2 bg-card px-3.5 py-3 transition-colors duration-150 hover:bg-muted/35 motion-reduce:transition-none sm:flex-row sm:items-center sm:justify-between",
                  ALERT_TYPE_ACCENT_BORDER[alert.typeAlerte],
                )}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      {ALERT_TYPE_LABELS[alert.typeAlerte]}
                    </span>
                    <StatusBadge tone={ALERT_STATUS_TONES[alert.statut]} dot>
                      {ALERT_STATUS_LABELS[alert.statut]}
                    </StatusBadge>
                    <PlateDisplay value={alert.matriculeLu} />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>
                      Caméra :{" "}
                      <span className="text-foreground">
                        {alert.cameraNom ?? alert.cameraId ?? "—"}
                      </span>
                    </span>
                    <span className="tabular-nums">
                      OCR :{" "}
                      <span className="font-medium text-foreground">
                        {formatPercent(alert.confianceOcr)}
                      </span>
                    </span>
                    <time
                      dateTime={alert.createdAt}
                      className="tabular-nums text-muted-foreground"
                    >
                      {formatDateTime(alert.createdAt)}
                    </time>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                  {alert.statut === AlertStatus.NEW && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={
                        quickReviewMutation.isPending &&
                        quickReviewMutation.variables === alert.id
                      }
                      disabled={quickReviewMutation.isPending}
                      onClick={() => quickReviewMutation.mutate(alert.id)}
                    >
                      <ClipboardCheck className="size-3.5" aria-hidden="true" />
                      Prendre en charge
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setSelectedAlertId(alert.id)}
                  >
                    <Gavel className="size-3.5" aria-hidden="true" />
                    Examiner / Décider
                  </Button>
                  {alert.detectionId !== null && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const detectionId = alert.detectionId;
                        if (detectionId !== null) {
                          setSelectedCapture({
                            detectionId,
                            plateLabel: alert.matriculeLu ?? "Inconnue",
                          });
                        }
                      }}
                    >
                      <ImageIcon className="size-3.5" aria-hidden="true" />
                      Voir capture
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </PanelBody>

      {initialPage && initialPage.totalPages > 1 && (
        <PanelFooter className="text-xs text-muted-foreground">
          <span className="tabular-nums">
            Page {initialPage.page + 1} sur {initialPage.totalPages} (
            {initialPage.totalElements} alerte(s))
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={initialPage.first}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
            >
              <ChevronLeft className="size-3.5" aria-hidden="true" />
              Précédent
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={initialPage.last}
              onClick={() => setPage((current) => current + 1)}
            >
              Suivant
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </PanelFooter>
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
    </Panel>
  );
}
