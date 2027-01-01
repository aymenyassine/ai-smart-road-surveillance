import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  X,
  XCircle,
} from "lucide-react";
import { PlateDisplay } from "./PlateDisplay";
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

  const { data: detail, isLoading, isError, error } =
    useQuery<AlertDetailResponse>({
      queryKey: ["alert-detail", alertId],
      queryFn: () => fetchAlertDetail(alertId),
      retry: false,
    });

  const handleSuccess = (updated: AlertDetailResponse) => {
    setActionError(null);
    queryClient.setQueryData<AlertDetailResponse>(
      ["alert-detail", alertId],
      updated
    );
    onAlertUpdated(updated);
  };

  const reviewMutation = useMutation({
    mutationFn: () => startAlertReview(alertId),
    onSuccess: handleSuccess,
    onError: (err: unknown) => {
      setActionError(
        extractApiErrorMessage(err, "Impossible de prendre en charge l'alerte.")
      );
    },
  });

  const decisionMutation = useMutation({
    mutationFn: (decision: AlertDecision) =>
      decideAlert(alertId, { decision, motif: motif.trim() }),
    onSuccess: (updated) => {
      handleSuccess(updated);
      onClose();
    },
    onError: (err: unknown) => {
      setActionError(
        extractApiErrorMessage(err, "Impossible d'enregistrer la décision.")
      );
    },
  });

  const handleDecision = (decision: AlertDecision) => {
    const trimmed = motif.trim();
    if (trimmed.length === 0) {
      setValidationError("Le motif de décision est obligatoire.");
      return;
    }
    if (trimmed.length > MAX_MOTIF_LENGTH) {
      setValidationError(
        `Le motif ne doit pas dépasser ${MAX_MOTIF_LENGTH} caractères.`
      );
      return;
    }
    setValidationError(null);
    setActionError(null);
    decisionMutation.mutate(decision);
  };

  const isBusy = reviewMutation.isPending || decisionMutation.isPending;
  const canStartReview = detail?.statut === AlertStatus.NEW;
  const canDecide =
    detail?.statut === AlertStatus.NEW ||
    detail?.statut === AlertStatus.UNDER_REVIEW;

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center p-4"
      style={{ background: "rgba(7,17,27,0.75)" }}
      role="dialog"
      aria-modal="true"
      aria-label={`Décision alerte #${alertId}`}
    >
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl p-5 shadow-xl"
        style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }}
      >
        <div className="flex items-center justify-between gap-2 pb-3" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
              Arbitrage de l&apos;alerte #{alertId}
            </h3>
            {detail && (
              <span
                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${ALERT_STATUS_STYLES[detail.statut]}`}
              >
                {ALERT_STATUS_LABELS[detail.statut]}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5"
            style={{ color: "var(--muted)" }}
            aria-label="Fermer la modale d'alerte"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {isLoading && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Chargement du détail de l&apos;alerte...
            </div>
          )}

          {isError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                {extractApiErrorMessage(
                  error,
                  "Impossible de charger le détail de l'alerte."
                )}
              </p>
            </div>
          )}

          {detail && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs" style={{ background: "var(--raised)", color: "var(--muted)" }}>
                <span>
                  Type :{" "}
                  <strong className="text-slate-900">
                    {ALERT_TYPE_LABELS[detail.typeAlerte]}
                  </strong>
                </span>
                <span>Créée le {formatDateTime(detail.createdAt)}</span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg p-3.5 text-xs" style={{ border: "1px solid var(--border)" }}>
                  <h4 className="mb-2 font-semibold" style={{ color: "var(--text)" }}>
                    Détection IA
                  </h4>
                  {detail.detection ? (
                    <dl className="space-y-1.5" style={{ color: "var(--muted)" }}>
                      <div className="flex justify-between gap-2">
                        <dt>Plaque lue</dt>
                        <dd className="plate">
                          <PlateDisplay value={detail.detection.matriculeLu} />
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Caméra</dt>
                        <dd className="text-slate-900">
                          {detail.detection.cameraNom ||
                            detail.detection.cameraId}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Catégorie détectée</dt>
                        <dd className="text-slate-900">
                          {detail.detection.categorieIa ?? "—"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Couleur détectée</dt>
                        <dd className="text-slate-900">
                          {detail.detection.couleurIa ?? "—"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Marque / modèle détecté</dt>
                        <dd className="text-slate-900">
                          {[
                            detail.detection.marqueIa,
                            detail.detection.modeleIa,
                          ]
                            .map((value) => value?.trim() ?? "")
                            .filter((value) => value.length > 0)
                            .join(" ") || "—"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Confiance YOLO / OCR</dt>
                        <dd className="text-slate-900">
                          {formatPercent(detail.detection.confianceYolo)} /{" "}
                          {formatPercent(detail.detection.confianceOcr)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Confiance marque</dt>
                        <dd className="text-slate-900">
                          {formatPercent(detail.detection.confianceMarque)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Capturée le</dt>
                        <dd className="text-slate-900">
                          {formatDateTime(detail.detection.capturedAt)}
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="text-slate-500">Aucune détection associée.</p>
                  )}
                </div>

                <div className="rounded-lg p-3.5 text-xs" style={{ border: "1px solid var(--border)" }}>
                  <h4 className="mb-2 font-semibold" style={{ color: "var(--text)" }}>
                    Signalement de référence
                  </h4>
                  {detail.signalement ? (
                    <dl className="space-y-1.5" style={{ color: "var(--muted)" }}>
                      <div className="flex justify-between gap-2">
                        <dt>Matricule</dt>
                        <dd className="plate">
                          <PlateDisplay value={detail.signalement.matricule} />
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Statut</dt>
                        <dd className="text-slate-900">
                          {SIGNALEMENT_STATUS_LABELS[detail.signalement.statut]}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Marque / Modèle</dt>
                        <dd className="text-slate-900">
                          {[
                            detail.signalement.marque,
                            detail.signalement.modele,
                          ]
                            .filter(Boolean)
                            .join(" ") || "—"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Catégorie</dt>
                        <dd className="text-slate-900">
                          {detail.signalement.categorie ?? "—"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>Couleur</dt>
                        <dd className="text-slate-900">
                          {detail.signalement.couleur ?? "—"}
                        </dd>
                      </div>
                      <div className="pt-1">
                        <dt className="font-medium text-slate-700">Motif</dt>
                        <dd className="mt-0.5 text-slate-900">
                          {detail.signalement.motif}
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="text-slate-500">
                      Aucun signalement lié (ex. confiance OCR faible).
                    </p>
                  )}
                </div>
              </div>

              {actionError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>{actionError}</p>
                </div>
              )}

              {canDecide ? (
                <div className="space-y-3 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="alert-decision-motif" className="text-xs font-semibold" style={{ color: "var(--text)" }}>
                        Motif de la décision (obligatoire)
                      </label>
                      <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                        {motif.length} / {MAX_MOTIF_LENGTH}
                      </span>
                    </div>
                    <textarea
                      id="alert-decision-motif"
                      rows={3}
                      maxLength={MAX_MOTIF_LENGTH}
                      value={motif}
                      onChange={(event) => {
                        setMotif(event.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      placeholder="Ex. Véhicule identifié visuellement sur la capture, patrouille alertée..."
                      className="mt-1.5 w-full rounded-lg px-3 py-2 text-xs focus:outline-none"
                      style={{ background: "var(--raised)", border: "1px solid var(--border)", color: "var(--text)" }}
                    />
                    {validationError && (
                      <p className="mt-1 text-xs font-medium text-rose-400">{validationError}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {canStartReview && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => reviewMutation.mutate()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        Prendre en charge
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDecision(AlertDecision.DISMISSED)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Rejeter
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDecision(AlertDecision.CONFIRMED)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Confirmer
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg p-3 text-xs" style={{ border: "1px solid var(--border)", background: "var(--raised)", color: "var(--muted)" }}>
                  <p className="font-semibold" style={{ color: "var(--text)" }}>
                    Décision déjà enregistrée ({formatDateTime(detail.decidedAt)})
                  </p>
                  <p className="mt-1">Motif : {detail.decisionMotif ?? "Non renseigné"}</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
