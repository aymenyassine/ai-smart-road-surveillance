import { useState, useCallback, lazy, Suspense } from "react";
import { AlertsLivePanel } from "../../components/AlertsLivePanel";
import { CameraMap } from "../../components/CameraMap";
import { AlertDecisionModal } from "../../components/AlertDecisionModal";
import { useAlertStream } from "../../hooks/useAlertStream";
import {
  AlertType,
  type AlertListItemResponse,
  type AlertDetailResponse,
} from "../../types/domain";

const UrgentAlertPopup = lazy(() =>
  import("../../components/UrgentAlertPopup").then((m) => ({ default: m.UrgentAlertPopup }))
);

export function AdminSupervisionPage() {
  const [urgentAlert, setUrgentAlert] = useState<AlertListItemResponse | null>(null);
  const [examineAlertId, setExamineAlertId] = useState<number | null>(null);

  const handleIncomingAlert = useCallback((alert: AlertListItemResponse) => {
    if (
      alert.typeAlerte === AlertType.VEHICLE_MATCH ||
      alert.typeAlerte === AlertType.ATTRIBUTE_MISMATCH
    ) {
      setUrgentAlert(alert);
    }
  }, []);

  useAlertStream({ enabled: true, onAlert: handleIncomingAlert });

  const handleAlertUpdated = useCallback((_updated: AlertDetailResponse) => {
    setExamineAlertId(null);
  }, []);

  return (
    <>
      <header className="page-heading">
        <div>
          <span className="eyebrow">ADMINISTRATEUR · SUPERVISION</span>
          <h1>Supervision et alertes</h1>
          <p>Carte des caméras et traitement des alertes reçues en temps réel.</p>
        </div>
      </header>

      <div className="admin-section-stack">
        <CameraMap />
        <AlertsLivePanel enabled />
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
    </>
  );
}
