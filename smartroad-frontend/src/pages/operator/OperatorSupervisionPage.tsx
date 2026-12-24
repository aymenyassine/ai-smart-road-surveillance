import { useState, useCallback, lazy, Suspense } from "react";
import { Radio, WifiOff } from "lucide-react";
import { AlertsLivePanel } from "../../components/AlertsLivePanel";
import { CameraMap } from "../../components/CameraMap";
import { AlertDecisionModal } from "../../components/AlertDecisionModal";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { ErrorAlert } from "../../components/ui/FeedbackStates";
import { useAlertStream } from "../../hooks/useAlertStream";
import {
  AlertType,
  type AlertListItemResponse,
  type AlertDetailResponse,
} from "../../types/domain";

// Lazy import pour éviter que react-leaflet plante au chargement de la page
const UrgentAlertPopup = lazy(() =>
  import("../../components/UrgentAlertPopup").then((m) => ({
    default: m.UrgentAlertPopup,
  })),
);

export function OperatorSupervisionPage() {
  const [urgentAlert, setUrgentAlert] =
    useState<AlertListItemResponse | null>(null);
  const [examineAlertId, setExamineAlertId] = useState<number | null>(null);

  const handleIncomingAlert = useCallback((alert: AlertListItemResponse) => {
    if (
      alert.typeAlerte === AlertType.VEHICLE_MATCH ||
      alert.typeAlerte === AlertType.ATTRIBUTE_MISMATCH
    ) {
      setUrgentAlert(alert);
    }
  }, []);

  // Un seul stream ici — AlertsLivePanel a son propre stream interne
  const { status: streamStatus, lastError: streamError } = useAlertStream({
    enabled: true,
    onAlert: handleIncomingAlert,
  });

  const handleAlertUpdated = useCallback((_updated: AlertDetailResponse) => {
    setExamineAlertId(null);
  }, []);

  const isConnected = streamStatus === "connected";

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="min-w-0 space-y-1">
          <p className="type-eyebrow text-muted-foreground">
            OPÉRATEUR · SUPERVISION
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Supervision et alertes
          </h1>
          <p className="text-sm text-muted-foreground text-pretty">
            Carte des caméras actives et traitement des alertes reçues en temps
            réel.
          </p>
        </div>

        <StatusBadge
          tone={isConnected ? "success" : "neutral"}
          dot
          aria-label={
            isConnected
              ? "Flux STOMP temps réel connecté"
              : "Flux STOMP temps réel déconnecté"
          }
        >
          {isConnected ? (
            <Radio className="size-3" aria-hidden="true" />
          ) : (
            <WifiOff className="size-3" aria-hidden="true" />
          )}
          {isConnected ? "STOMP connecté" : "STOMP déconnecté"}
        </StatusBadge>
      </header>

      {streamError !== null && (
        <ErrorAlert
          title="Interruption du flux temps réel"
          message={streamError}
        />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 lg:col-span-5 lg:sticky lg:top-6">
          <CameraMap />
        </div>
        <div className="min-w-0 lg:col-span-7">
          <AlertsLivePanel enabled />
        </div>
      </div>

      {urgentAlert !== null && (
        <Suspense fallback={null}>
          <UrgentAlertPopup
            alert={urgentAlert}
            onDismiss={() => setUrgentAlert(null)}
            onExamine={(id) => {
              setUrgentAlert(null);
              setExamineAlertId(id);
            }}
          />
        </Suspense>
      )}

      {examineAlertId !== null && (
        <AlertDecisionModal
          alertId={examineAlertId}
          onAlertUpdated={handleAlertUpdated}
          onClose={() => setExamineAlertId(null)}
        />
      )}
    </div>
  );
}
