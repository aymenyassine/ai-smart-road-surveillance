import { lazy, Suspense, useCallback, useState } from "react";
import { ArrowUp, MapPin, Radio, WifiOff } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAlertStream } from "../hooks/useAlertStream";
import { useUrgentAlertQueue } from "../hooks/useUrgentAlertQueue";
import type { AlertDetailResponse, AlertListItemResponse } from "../types/domain";
import { AlertDecisionModal } from "./AlertDecisionModal";
import { AlertsLivePanel, toAlertListItem } from "./AlertsLivePanel";
import { CameraMap } from "./CameraMap";
import { ControlCenterMetrics, ControlCenterServices, LatestPassages } from "./ControlCenterOverview";
import { StatusBadge } from "./ui/StatusBadge";
import "./supervision.css";

const UrgentAlertPopup = lazy(() =>
  import("./UrgentAlertPopup").then((m) => ({ default: m.UrgentAlertPopup })),
);

export function SupervisionWorkspace({ audience }: { audience: "ADMINISTRATEUR" | "OPÉRATEUR" }) {
  const queryClient = useQueryClient();
  const { currentAlert, pendingCount, enqueue, acknowledge } = useUrgentAlertQueue();
  const [liveAlerts, setLiveAlerts] = useState<AlertListItemResponse[]>([]);
  const [highlightedCamera, setHighlightedCamera] = useState<string | null>(null);
  const [examineAlertId, setExamineAlertId] = useState<number | null>(null);
  const [panelOverlayOpen, setPanelOverlayOpen] = useState(false);
  const receiveAlert = useCallback(
    (alert: AlertListItemResponse) => {
      setLiveAlerts((current) => [alert, ...current.filter((item) => item.id !== alert.id)]);
      enqueue(alert);
    },
    [enqueue],
  );
  const { status, lastError } = useAlertStream({ enabled: true, onAlert: receiveAlert });
  const handleAlertUpdated = useCallback(
    (updated: AlertDetailResponse) => {
      // Keep the decision open after taking ownership. The modal closes itself
      // after a final decision has been recorded.
      void queryClient.invalidateQueries({ queryKey: ["alerts"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setLiveAlerts((current) =>
        current.map((alert) => (alert.id === updated.id ? toAlertListItem(updated, alert) : alert)),
      );
    },
    [queryClient],
  );

  function examineUrgent(id: number) {
    acknowledge(id);
    setExamineAlertId(id);
  }

  function dismissUrgent(alert: AlertListItemResponse) {
    acknowledge(alert.id);
  }

  return (
    <div className="supervision-workspace control-center">
      <header className="console-heading" id="supervision-top" tabIndex={-1}>
        <h1>
          Centre de contrôle
          <span className="sr-only">, {audience.toLocaleLowerCase("fr")}</span>
        </h1>
        <div className="supervision-tools">
          <StatusBadge role="status" tone={status === "connected" ? "success" : "warning"}>
            {status === "connected" ? (
              <>
                <Radio size={15} aria-hidden="true" />
                Flux en direct
              </>
            ) : (
              <>
                <WifiOff size={15} aria-hidden="true" />
                Flux déconnecté
              </>
            )}
          </StatusBadge>
          <a href="#supervision-map" className="supervision-jump">
            <MapPin size={16} aria-hidden="true" /> Voir la carte
          </a>
        </div>
      </header>
      <ControlCenterMetrics />
      {pendingCount > 0 && (examineAlertId !== null || panelOverlayOpen) && (
        <p
          role="status"
          className="rounded-lg border border-warning/40 bg-warning-surface px-4 py-2 text-sm text-warning-foreground"
        >
          {pendingCount} alerte{pendingCount > 1 ? "s" : ""} urgente{pendingCount > 1 ? "s" : ""} en
          attente.
        </p>
      )}
      <div className="supervision-body">
        <div id="supervision-map" tabIndex={-1} className="supervision-map">
          <CameraMap expanded highlightedCamera={highlightedCamera} />
          <a href="#supervision-top" className="supervision-jump">
            <ArrowUp size={16} aria-hidden="true" /> Retour aux alertes
          </a>
        </div>
        <div className="supervision-queue">
          <AlertsLivePanel
            enabled
            streamError={lastError}
            liveAlerts={liveAlerts}
            setLiveAlerts={setLiveAlerts}
            onOverlayChange={setPanelOverlayOpen}
            onCameraHighlight={setHighlightedCamera}
          />
        </div>
      </div>
      <LatestPassages audience={audience} />
      {audience === "ADMINISTRATEUR" && <ControlCenterServices />}
      {currentAlert && examineAlertId === null && !panelOverlayOpen && (
        <Suspense fallback={null}>
          <UrgentAlertPopup
            key={currentAlert.id}
            alert={currentAlert}
            pendingCount={pendingCount}
            onDismiss={() => dismissUrgent(currentAlert)}
            onExamine={examineUrgent}
          />
        </Suspense>
      )}
      {examineAlertId !== null && (
        <AlertDecisionModal
          key={examineAlertId}
          alertId={examineAlertId}
          onAlertUpdated={handleAlertUpdated}
          onClose={() => setExamineAlertId(null)}
        />
      )}
    </div>
  );
}
