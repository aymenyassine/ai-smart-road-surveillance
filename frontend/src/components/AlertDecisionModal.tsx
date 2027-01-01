import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  X,
  XCircle,
} from "lucide-react";
import {
  decideAlert,
  fetchAlertDetail,
  startAlertReview,
} from "../api/alerts";
import {
  extractApiErrorMessage,
  formatDateTime,
  formatPercent,
} from "../lib/formatters";
import {
  ALERT_STATUS_LABELS,
  ALERT_STATUS_STYLES,
  ALERT_TYPE_LABELS,
  SIGNALEMENT_STATUS_LABELS,
} from "../lib/labels";
import {
  AlertDecision,
  AlertStatus,
  type AlertDetailResponse,
} from "../types/domain";

export interface AlertDecisionModalProps {
  alertId: number;
  onAlertUpdated: (updated: AlertDetailResponse) => void;
  onClose: () => void;
}

const MAX_MOTIF_LENGTH = 1000;

export function AlertDecisionModal({
  alertId,
  onAlertUpdated,
  onClose,
}: AlertDecisionModalProps) {
  const queryClient = useQueryClient();
  const [motif, setMotif] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: detail, isLoading, isError, error } = useQuery<AlertDetailResponse>({
    queryKey: ["alert-detail", alertId],
    queryFn: () => fetchAlertDetail(alertId),
    retry: false,
  });

  const handleSuccess = (updated: AlertDetailResponse) => {
    setActionError(null);
    queryClient.setQueryData<AlertDetailResponse>(["alert-detail", alertId], updated);
    onAlertUpdated(updated);
  };

  const reviewMutation = useMutation({
    mutationFn: () => startAlertReview(alertId),
    onSuccess: handleSuccess,
    onError: (err: unknown) => {
      setActionError(extractApiErrorMessage(err, "Impossible de prendre en charge l'alerte."));
    },
  });

  const decisionMutation = useMutation({
    mutationFn: (decision: AlertDecision) =>
      decideAlert(alertId, { decision, motif: motif.trim() }),
    onSuccess: (updated) => { handleSuccess(updated); onClose(); },
    onError: (err: unknown) => {
      setActionError(extractApiErrorMessage(err, "Impossible d'enregistrer la décision."));
    },
  });

  const handleDecision = (decision: AlertDecision) => {
    const trimmed = motif.trim();
    if (!trimmed) { setValidationError("Le motif de décision est obligatoire."); return; }
    if (trimmed.length > MAX_MOTIF_LENGTH) {
      setValidationError(`Le motif ne doit pas dépasser ${MAX_MOTIF_LENGTH} caractères.`);
      return;
    }
    setValidationError(null);
    setActionError(null);
    decisionMutation.mutate(decision);
  };

  const isBusy = reviewMutation.isPending || decisionMutation.isPending;
  const canStartReview = detail?.statut === AlertStatus.NEW;
  const canDecide =
    detail?.statut === AlertStatus.NEW || detail?.statut === AlertStatus.UNDER_REVIEW;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal" style={{ maxWidth: 700 }}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span className="modal-title">Arbitrage — Alerte #{alertId}</span>
            {detail && (
              <span className={`badge ${ALERT_STATUS_STYLES[detail.statut] ?? ""}`}>
                {ALERT_STATUS_LABELS[detail.statut]}
              </span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-default btn-sm"
            onClick={onClose}
            aria-label="Fermer"
          >
            <X size={13} />
          </button>
        </div>

        <div className="modal-body" style={{ paddingTop: 16 }}>
          {isLoading && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "32px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} />
              Chargement…
            </div>
          )}

          {isError && (
            <div className="msg msg-error">
              {extractApiErrorMessage(error, "Impossible de charger le détail de l'alerte.")}
            </div>
          )}

          {detail && (
            <div className="space-y">
              {/* Meta */}
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, background: "#f9fafb", borderRadius: 7, padding: "8px 12px", fontSize: 12 }}>
                <span>Type : <strong>{ALERT_TYPE_LABELS[detail.typeAlerte]}</strong></span>
                <span style={{ color: "var(--color-text-secondary)" }}>Créée le {formatDateTime(detail.createdAt)}</span>
              </div>

              {/* Two columns */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="card" style={{ borderRadius: 8 }}>
                  <div className="card-header" style={{ padding: "10px 14px" }}>
                    <span className="card-title" style={{ fontSize: 12 }}>Détection IA</span>
                  </div>
                  <div className="card-body" style={{ padding: "10px 14px" }}>
                    {detail.detection ? (
                      <div className="space-y-sm" style={{ fontSize: 12 }}>
                        {[
                          ["Plaque lue", <span className="plate-text">{detail.detection.matriculeLu ?? "—"}</span>],
                          ["Caméra", detail.detection.cameraNom || detail.detection.cameraId],
                          ["Catégorie", detail.detection.categorieIa ?? "—"],
                          ["Couleur", detail.detection.couleurIa ?? "—"],
                          ["Marque / Modèle", [detail.detection.marqueIa, detail.detection.modeleIa].filter(Boolean).join(" ") || "—"],
                          ["Confiance YOLO / OCR", `${formatPercent(detail.detection.confianceYolo)} / ${formatPercent(detail.detection.confianceOcr)}`],
                          ["Capturée le", formatDateTime(detail.detection.capturedAt)],
                        ].map(([label, val]) => (
                          <div key={String(label)} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                            <span style={{ color: "var(--color-text-secondary)" }}>{label}</span>
                            <span style={{ fontWeight: 500, textAlign: "right" }}>{val}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span style={{ color: "var(--color-text-secondary)", fontSize: 12 }}>Aucune détection associée.</span>
                    )}
                  </div>
                </div>

                <div className="card" style={{ borderRadius: 8 }}>
                  <div className="card-header" style={{ padding: "10px 14px" }}>
                    <span className="card-title" style={{ fontSize: 12 }}>Signalement de référence</span>
                  </div>
                  <div className="card-body" style={{ padding: "10px 14px" }}>
                    {detail.signalement ? (
                      <div className="space-y-sm" style={{ fontSize: 12 }}>
                        {[
                          ["Matricule", <span className="plate-text">{detail.signalement.matricule}</span>],
                          ["Statut", SIGNALEMENT_STATUS_LABELS[detail.signalement.statut]],
                          ["Marque / Modèle", [detail.signalement.marque, detail.signalement.modele].filter(Boolean).join(" ") || "—"],
                          ["Catégorie", detail.signalement.categorie ?? "—"],
                          ["Couleur", detail.signalement.couleur ?? "—"],
                        ].map(([label, val]) => (
                          <div key={String(label)} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                            <span style={{ color: "var(--color-text-secondary)" }}>{label}</span>
                            <span style={{ fontWeight: 500, textAlign: "right" }}>{val}</span>
                          </div>
                        ))}
                        <div style={{ paddingTop: 6, borderTop: "1px solid #f3f4f6" }}>
                          <div style={{ color: "var(--color-text-secondary)", marginBottom: 2 }}>Motif</div>
                          <div style={{ fontWeight: 500 }}>{detail.signalement.motif}</div>
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: "var(--color-text-secondary)", fontSize: 12 }}>Aucun signalement lié.</span>
                    )}
                  </div>
                </div>
              </div>

              {actionError && <div className="msg msg-error">{actionError}</div>}

              {canDecide ? (
                <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: 14 }}>
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                      <label htmlFor="alert-motif" style={{ fontSize: 12, fontWeight: 600 }}>
                        Motif de la décision <span style={{ color: "#dc2626" }}>*</span>
                      </label>
                      <span style={{ fontSize: 11, color: "var(--color-text-muted)" }}>
                        {motif.length} / {MAX_MOTIF_LENGTH}
                      </span>
                    </div>
                    <textarea
                      id="alert-motif"
                      rows={3}
                      maxLength={MAX_MOTIF_LENGTH}
                      className="input"
                      style={{ width: "100%", resize: "vertical" }}
                      value={motif}
                      onChange={(e) => { setMotif(e.target.value); if (validationError) setValidationError(null); }}
                      placeholder="Ex. Véhicule identifié visuellement sur la capture, patrouille alertée…"
                    />
                    {validationError && (
                      <div style={{ fontSize: 11, color: "#dc2626", marginTop: 4 }}>{validationError}</div>
                    )}
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
                    {canStartReview && (
                      <button
                        type="button"
                        className="btn btn-warn btn-sm"
                        disabled={isBusy}
                        onClick={() => reviewMutation.mutate()}
                      >
                        <ClipboardCheck size={12} />
                        Prendre en charge
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-default btn-sm"
                      disabled={isBusy}
                      onClick={() => handleDecision(AlertDecision.DISMISSED)}
                    >
                      <XCircle size={12} />
                      Rejeter
                    </button>
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      disabled={isBusy}
                      onClick={() => handleDecision(AlertDecision.CONFIRMED)}
                    >
                      <CheckCircle2 size={12} />
                      Confirmer
                    </button>
                  </div>
                </div>
              ) : (
                <div className="msg msg-info" style={{ marginBottom: 0 }}>
                  <strong>Décision enregistrée</strong> ({formatDateTime(detail.decidedAt)})
                  <div style={{ marginTop: 4 }}>Motif : {detail.decisionMotif ?? "Non renseigné"}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
