import { useState, useCallback, lazy, Suspense } from "react";
import { AlertsLivePanel } from "../../components/AlertsLivePanel";
import { CameraMap } from "../../components/CameraMap";
import { AlertDecisionModal } from "../../components/AlertDecisionModal";
import { useAlertStream } from "../../hooks/useAlertStream";
import { AlertType, type AlertListItemResponse, type AlertDetailResponse } from "../../types/domain";

// Lazy import pour éviter que react-leaflet plante au chargement de la page
const UrgentAlertPopup = lazy(() =>
  import("../../components/UrgentAlertPopup").then((m) => ({ default: m.UrgentAlertPopup }))
);

export function OperatorSupervisionPage() {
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

  // Un seul stream ici — AlertsLivePanel a son propre stream interne
  useAlertStream({ enabled: true, onAlert: handleIncomingAlert });

  const handleAlertUpdated = useCallback((_updated: AlertDetailResponse) => {
    setExamineAlertId(null);
  }, []);

  return (
    <>
      <header className="page-heading">
        <div>
          <span className="eyebrow">OPÉRATEUR · SUPERVISION</span>
          <h1>Supervision et alertes</h1>
          <p>Carte des caméras actives et traitement des alertes reçues en temps réel.</p>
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
