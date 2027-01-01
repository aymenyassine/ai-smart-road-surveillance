import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Video,
} from "lucide-react";
import { fetchAlerts, startAlertReview } from "../api/alerts";
import { extractApiErrorMessage, formatDateTime, formatPercent } from "../lib/formatters";
import { formatCameraName } from "../lib/cameraName";
import { ALERT_STATUS_LABELS, ALERT_TYPE_LABELS } from "../lib/labels";
import {
  AlertStatus,
  type AlertDetailResponse,
  type AlertListItemResponse,
  type PageResponse,
} from "../types/domain";
import { AlertDecisionModal } from "./AlertDecisionModal";
import { CaptureModal } from "./CaptureModal";
import { CaptureThumbnail } from "./CaptureThumbnail";
import { PlateDisplay } from "./PlateDisplay";
import { Button } from "./ui/Button";
import { ErrorAlert, Skeleton } from "./ui/FeedbackStates";
import { StatusBadge, type StatusBadgeTone } from "./ui/StatusBadge";
import "./alerts-live.css";

export interface AlertsLivePanelProps {
  enabled: boolean;
  streamError: string | null;
  liveAlerts: AlertListItemResponse[];
  setLiveAlerts: Dispatch<SetStateAction<AlertListItemResponse[]>>;
  onOverlayChange?: (open: boolean) => void;
  onCameraHighlight?: (cameraId: string | null) => void;
}

type StatusFilter = "TO_HANDLE" | "ALL" | AlertStatus;

const STATUS_FILTER_OPTIONS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: "TO_HANDLE", label: "À traiter" },
  { value: "ALL", label: "Toutes" },
  { value: AlertStatus.NEW, label: "Nouvelles" },
  { value: AlertStatus.UNDER_REVIEW, label: "En cours" },
  { value: AlertStatus.CONFIRMED, label: "Confirmées" },
  { value: AlertStatus.DISMISSED, label: "Écartées" },
];

const EMPTY_MESSAGES: Record<StatusFilter, string> = {
  TO_HANDLE: "Aucune alerte à traiter",
  ALL: "Aucune alerte enregistrée",
  [AlertStatus.NEW]: "Aucune nouvelle alerte",
  [AlertStatus.UNDER_REVIEW]: "Aucune alerte en cours",
  [AlertStatus.CONFIRMED]: "Aucune alerte confirmée",
  [AlertStatus.DISMISSED]: "Aucune alerte écartée",
};

const ALERT_STATUS_TONES: Record<AlertStatus, StatusBadgeTone> = {
  [AlertStatus.NEW]: "danger",
  [AlertStatus.UNDER_REVIEW]: "warning",
  [AlertStatus.CONFIRMED]: "success",
  [AlertStatus.DISMISSED]: "neutral",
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
    confianceOcr: detail.detection?.confianceOcr ?? existing?.confianceOcr ?? null,
    signalementId: detail.signalement?.id ?? existing?.signalementId ?? null,
    decidedBy: detail.decidedBy,
    decidedAt: detail.decidedAt,
  };
}

const ALERTS_PAGE_SIZE = 10;

// Simulation names contain a long machine ID. Keep the full, selectable value one tap away.
function CameraName({ name }: { name: string }) {
  const short = formatCameraName(name);
  const label = (
    <>
      <Video size={14} aria-hidden="true" />
      <span>{short}</span>
    </>
  );

  return short === name ? (
    <span className="live-camera-name">{label}</span>
  ) : (
    <details className="live-camera-details">
      <summary className="live-camera-name" title={name}>
        {label}
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      <span>{name}</span>
    </details>
  );
}

export function AlertsLivePanel({
  enabled,
  streamError: lastError,
  liveAlerts,
  setLiveAlerts,
  onOverlayChange,
  onCameraHighlight,
}: AlertsLivePanelProps) {
  const queryClient = useQueryClient();
  const panelRef = useRef<HTMLElement>(null);
  const allFilterRef = useRef<HTMLButtonElement>(null);
  const focusedCameraId = useRef<string | null>(null);
  const reviewFocus = useRef<{ id: number; button: HTMLButtonElement } | null>(null);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("TO_HANDLE");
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
    queryFn: async () => {
      if (statusFilter === "TO_HANDLE") {
        const [newPage, reviewPage] = await Promise.all([
          fetchAlerts({ page, size: ALERTS_PAGE_SIZE, statut: AlertStatus.NEW }),
          fetchAlerts({ page, size: ALERTS_PAGE_SIZE, statut: AlertStatus.UNDER_REVIEW }),
        ]);
        return {
          content: [...newPage.content, ...reviewPage.content],
          page,
          size: ALERTS_PAGE_SIZE * 2,
          totalElements: newPage.totalElements + reviewPage.totalElements,
          totalPages: Math.max(newPage.totalPages, reviewPage.totalPages),
          first: newPage.first && reviewPage.first,
          last: newPage.last && reviewPage.last,
        };
      }
      return fetchAlerts({ page, size: ALERTS_PAGE_SIZE, statut: statusFilter === "ALL" ? undefined : statusFilter });
    },
    enabled,
  });

  useEffect(() => {
    const incoming = liveAlerts[0];
    if (!incoming || incoming.id === lastAnnouncedId.current) return;
    lastAnnouncedId.current = incoming.id;
    const plateInfo = incoming.matriculeLu ? ` — Plaque ${incoming.matriculeLu}` : "";
    setLiveAnnouncement(`Nouvelle alerte : ${ALERT_TYPE_LABELS[incoming.typeAlerte]}${plateInfo}`);
  }, [liveAlerts]);

  const handleAlertUpdated = useCallback(
    (updated: AlertDetailResponse) => {
      setLiveAlerts((previous) =>
        previous.map((item) => (item.id === updated.id ? toAlertListItem(updated, item) : item)),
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
      const previous = reviewFocus.current;
      reviewFocus.current = null;
      if (previous) {
        requestAnimationFrame(() => {
          if (
            document.activeElement !== previous.button &&
            document.activeElement !== document.body
          )
            return;
          const activeFilter = panelRef.current?.querySelector<HTMLButtonElement>(
            '.live-alerts-filters [aria-pressed="true"]',
          );
          const target =
            statusFilter === AlertStatus.NEW
              ? activeFilter
              : panelRef.current?.querySelector<HTMLButtonElement>(
                  `[data-examine-alert="${previous.id}"]`,
                );
          (target ?? activeFilter)?.focus();
        });
      }
    },
    onError: (err: unknown) => {
      const previous = reviewFocus.current;
      reviewFocus.current = null;
      if (previous) {
        requestAnimationFrame(() => {
          if (document.activeElement === document.body && previous.button.isConnected)
            previous.button.focus();
        });
      }
      setQuickActionError(extractApiErrorMessage(err, "Impossible de prendre en charge l'alerte."));
    },
  });

  const alerts = useMemo<AlertListItemResponse[]>(() => {
    const merged: AlertListItemResponse[] = [];
    const seenIds = new Set<number>();
    const liveById = new Map(liveAlerts.map((alert) => [alert.id, alert]));
    const matchesFilter = (alert: AlertListItemResponse) =>
      statusFilter === "ALL" ||
      (statusFilter === "TO_HANDLE"
        ? alert.statut === AlertStatus.NEW || alert.statut === AlertStatus.UNDER_REVIEW
        : alert.statut === statusFilter);

    if (page === 0) {
      for (const alert of liveAlerts) {
        if (matchesFilter(alert) && !seenIds.has(alert.id)) {
          seenIds.add(alert.id);
          merged.push(alert);
        }
      }
    }

    for (const item of initialPage?.content ?? []) {
      const alert = liveById.get(item.id) ?? item;
      if (matchesFilter(alert) && !seenIds.has(alert.id)) {
        seenIds.add(alert.id);
        merged.push(alert);
      }
    }

    if (statusFilter === "TO_HANDLE") {
      merged.sort((left, right) =>
        (left.statut === AlertStatus.NEW ? 0 : 1) - (right.statut === AlertStatus.NEW ? 0 : 1) ||
        Date.parse(right.createdAt) - Date.parse(left.createdAt),
      );
    }
    return merged;
  }, [liveAlerts, initialPage, page, statusFilter]);

  const handleSelectFilter = (nextFilter: StatusFilter) => {
    focusedCameraId.current = null;
    onCameraHighlight?.(null);
    setStatusFilter(nextFilter);
    setPage(0);
  };

  return (
    <section ref={panelRef} className="live-alerts-panel" aria-labelledby="live-alerts-heading">
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      <header className="live-alerts-header">
        <h2 id="live-alerts-heading">Alertes</h2>
        {initialPage && (
          <span className="live-alerts-count">
            {alerts.length}
            <span className="sr-only">
              {alerts.length > 1 ? " alertes affichées" : " alerte affichée"}
            </span>
          </span>
        )}
      </header>

      <div className="live-alerts-filters" role="group" aria-label="Filtrer les alertes par statut">
        {STATUS_FILTER_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            ref={option.value === "ALL" ? allFilterRef : undefined}
            aria-pressed={statusFilter === option.value}
            onClick={() => handleSelectFilter(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="live-alerts-content">
        {lastError !== null && <ErrorAlert title="Flux en direct interrompu" message={lastError} />}
        {quickActionError !== null && <ErrorAlert message={quickActionError} />}
        {isError && (
          <ErrorAlert
            title="Chargement impossible"
            message="Impossible de charger les alertes initiales."
            retryAction={
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                Réessayer
              </Button>
            }
          />
        )}

        {isLoading ? (
          <div className="live-alerts-loading" aria-busy="true" aria-label="Chargement des alertes">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="live-alerts-skeleton">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-3 w-3/4" />
              </div>
            ))}
          </div>
        ) : isError && alerts.length === 0 ? null : alerts.length === 0 ? (
          <div className="live-alerts-empty" role="status">
            <p>{EMPTY_MESSAGES[statusFilter]}</p>
            {statusFilter === "ALL" ? (
              <span>Les nouvelles alertes apparaîtront ici.</span>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  handleSelectFilter("ALL");
                  allFilterRef.current?.focus();
                }}
              >
                Afficher toutes les alertes
              </Button>
            )}
          </div>
        ) : (
          <ul className="live-alerts-list" aria-label="Liste des alertes">
            {alerts.map((alert) => {
              const camera = alert.cameraNom ?? alert.cameraId ?? "—";
              const reviewing =
                quickReviewMutation.isPending && quickReviewMutation.variables === alert.id;
              return (
                <li
                  className="live-alerts-item"
                  key={alert.id}
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") onCameraHighlight?.(alert.cameraId);
                  }}
                  onPointerLeave={() => onCameraHighlight?.(focusedCameraId.current)}
                  onFocus={() => {
                    focusedCameraId.current = alert.cameraId;
                    onCameraHighlight?.(alert.cameraId);
                  }}
                  onBlur={(event) => {
                    if (event.currentTarget.contains(event.relatedTarget)) return;
                    focusedCameraId.current = null;
                    onCameraHighlight?.(null);
                  }}
                >
                  <div className="live-alerts-item-heading">
                    <span className="live-alerts-type">{ALERT_TYPE_LABELS[alert.typeAlerte]}</span>
                    <StatusBadge tone={ALERT_STATUS_TONES[alert.statut]} dot>
                      {ALERT_STATUS_LABELS[alert.statut]}
                    </StatusBadge>
                  </div>
                  <div className="live-alerts-observation">
                    <CaptureThumbnail className="live-alerts-preview" detectionId={alert.detectionId} label={`Agrandir la capture de l’alerte ${alert.id}`} onOpen={() => {
                      if (alert.detectionId !== null) setSelectedCapture({ detectionId: alert.detectionId, plateLabel: alert.matriculeLu ?? "Inconnue" });
                    }} />
                    <div className="live-alerts-observation-detail">
                  <div className="live-alerts-reading">
                    <span>
                      Plaque <PlateDisplay value={alert.matriculeLu} />
                    </span>
                    <span>
                      OCR <strong>{formatPercent(alert.confianceOcr)}</strong>
                    </span>
                  </div>
                  <div className="live-alerts-meta">
                    <CameraName name={camera} />
                    <time dateTime={alert.createdAt}>{formatDateTime(alert.createdAt)}</time>
                  </div>
                    </div>
                  </div>
                  <div className="live-alerts-actions">
                    <button
                      type="button"
                      className="live-alerts-examine"
                      data-examine-alert={alert.id}
                      onClick={() => setSelectedAlertId(alert.id)}
                      aria-label={`Examiner l’alerte ${alert.id}`}
                    >
                      Examiner
                    </button>
                    {alert.statut === AlertStatus.NEW && (
                      <button
                        type="button"
                        className="live-alerts-take"
                        disabled={quickReviewMutation.isPending}
                        aria-busy={reviewing || undefined}
                        onClick={(event) => {
                          if (quickReviewMutation.isPending) return;
                          reviewFocus.current = { id: alert.id, button: event.currentTarget };
                          quickReviewMutation.mutate(alert.id);
                        }}
                        aria-label={`Prendre en charge l’alerte ${alert.id}`}
                      >
                        <ClipboardCheck size={15} aria-hidden="true" />
                        {reviewing ? "Prise en charge…" : "Prendre en charge"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {initialPage && initialPage.totalPages > 1 && (
        <footer className="live-alerts-footer">
          <span>
            Page {initialPage.page + 1} sur {initialPage.totalPages} sur un total de{" "}
            {initialPage.totalElements} alertes
          </span>
          <div>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Page précédente"
              disabled={initialPage.first}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Page suivante"
              disabled={initialPage.last}
              onClick={() => setPage((current) => current + 1)}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </Button>
          </div>
        </footer>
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
