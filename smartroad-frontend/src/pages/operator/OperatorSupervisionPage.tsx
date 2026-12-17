import { useState, useCallback } from "react";
import { AlertsLivePanel } from "../../components/AlertsLivePanel";
import { CameraMap } from "../../components/CameraMap";
import { UrgentAlertPopup } from "../../components/UrgentAlertPopup";
import { AlertDecisionModal } from "../../components/AlertDecisionModal";
import { useAlertStream } from "../../hooks/useAlertStream";
import { AlertType, type AlertListItemResponse, type AlertDetailResponse } from "../../types/domain";

export function OperatorSupervisionPage() {
  const [urgentAlert, setUrgentAlert] = useState<AlertListItemResponse | null>(null);
  const [examineAlertId, setExamineAlertId] = useState<number | null>(null);

  // Écoute le WebSocket — déclenche la popup uniquement pour VEHICLE_MATCH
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
          <span className="eyebrow">OPÉRATEUR · SUPERVISION</span>
          <h1>Supervision et alertes</h1>
          <p>
            Carte des caméras actives et traitement des alertes reçues en temps
            réel.
          </p>
        </div>
      </header>

      <div className="admin-section-stack">
        <CameraMap />
        <AlertsLivePanel enabled />
      </div>

      {/* Popup urgence — VEHICLE_MATCH / ATTRIBUTE_MISMATCH */}
      {urgentAlert !== null && (
        <UrgentAlertPopup
          alert={urgentAlert}
          onDismiss={() => setUrgentAlert(null)}
          onExamine={(id) => {
            setUrgentAlert(null);
            setExamineAlertId(id);
          }}
        />
      )}

      {/* Modal d'arbitrage ouvert depuis la popup urgence */}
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
