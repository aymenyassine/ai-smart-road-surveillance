import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  XCircle,
} from "lucide-react";
import {
  decideAlert,
  fetchAlertDetail,
  startAlertReview,
} from "../api/alerts";
import {
  fetchDetectionCaptureUrl,
  fetchSignalementPhotoUrl,
} from "../api/media";
import { cn } from "../lib/cn";
import {
  extractApiErrorMessage,
  formatDateTime,
  formatPercent,
} from "../lib/formatters";
import {
  ALERT_STATUS_LABELS,
  ALERT_TYPE_LABELS,
  SIGNALEMENT_STATUS_LABELS,
} from "../lib/labels";
import {
  AlertDecision,
  AlertStatus,
  AlertType,
  SignalementStatus,
  type AlertDetailResponse,
  type PresignedUrlResponse,
} from "../types/domain";
import { PlateDisplay } from "./PlateDisplay";
import { Button } from "./ui/Button";
import { ErrorAlert, Skeleton } from "./ui/FeedbackStates";
import { FormField, Textarea } from "./ui/FormField";
import {
  ModalBody,
  ModalDescription,
  ModalDialog,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "./ui/ModalDialog";
import { StatusBadge, type StatusBadgeTone } from "./ui/StatusBadge";

export interface AlertDecisionModalProps {
  alertId: number;
  onAlertUpdated: (updated: AlertDetailResponse) => void;
  onClose: () => void;
}

const MAX_MOTIF_LENGTH = 1000;

const ALERT_STATUS_TONES: Record<AlertStatus, StatusBadgeTone> = {
  [AlertStatus.NEW]: "danger",
  [AlertStatus.UNDER_REVIEW]: "warning",
  [AlertStatus.CONFIRMED]: "success",
  [AlertStatus.DISMISSED]: "neutral",
};

const ALERT_TYPE_TONES: Record<AlertType, StatusBadgeTone> = {
  [AlertType.VEHICLE_MATCH]: "danger",
  [AlertType.ATTRIBUTE_MISMATCH]: "warning",
  [AlertType.LOW_CONFIDENCE]: "info",
};

const SIGNALEMENT_STATUS_TONES: Record<SignalementStatus, StatusBadgeTone> = {
  [SignalementStatus.ACTIF]: "danger",
  [SignalementStatus.CLOS]: "neutral",
};

function normalizeAttribute(value: string | null | undefined): string {
  return value?.trim().toLocaleLowerCase("fr-FR") ?? "";
}

function formatBrandModel(
  brand: string | null | undefined,
  model: string | null | undefined,
): string {
  return [brand, model]
    .map((part) => part?.trim() ?? "")
    .filter((part) => part.length > 0)
    .join(" ");
}

function hasAttributeDifference(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const normalizedLeft = normalizeAttribute(left);
  const normalizedRight = normalizeAttribute(right);
  return (
    normalizedLeft.length > 0 &&
    normalizedRight.length > 0 &&
    normalizedLeft !== normalizedRight
  );
}

interface ComparisonRowProps {
  label: string;
  value: string;
  mismatch?: boolean;
  tabular?: boolean;
}

function ComparisonRow({
  label,
  value,
  mismatch = false,
  tabular = false,
}: ComparisonRowProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-md px-2 py-1",
        mismatch && "border border-warning/40 bg-warning-surface",
      )}
    >
      <dt
        className={cn(
          "text-xs",
          mismatch ? "font-medium text-warning-foreground" : "text-muted-foreground",
        )}
      >
        {label}
      </dt>
      <dd className="flex items-center gap-2 text-right">
        {mismatch && <StatusBadge tone="warning">Écart</StatusBadge>}
        <span
          className={cn(
            "text-xs font-medium",
            mismatch ? "text-warning-foreground" : "text-foreground",
            tabular && "tabular-nums",
          )}
        >
          {value}
        </span>
      </dd>
    </div>
  );
}

interface MediaPreviewFrameProps {
  url: string | undefined;
  alt: string;
  isLoading: boolean;
  hasKey: boolean;
  emptyLabel: string;
  errorLabel: string;
}

function MediaPreviewFrame({
  url,
  alt,
  isLoading,
  hasKey,
  emptyLabel,
  errorLabel,
}: MediaPreviewFrameProps) {
  const [imageError, setImageError] = useState(false);

  if (!hasKey) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-lg border border-dashed border-border bg-surface-subtle px-4 text-center text-xs text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  if (isLoading) {
    return <Skeleton className="aspect-video w-full rounded-lg" />;
  }

  if (!url || imageError) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-lg border border-dashed border-border bg-surface-subtle px-4 text-center text-xs text-muted-foreground">
        {errorLabel}
      </div>
    );
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-border bg-surface-subtle">
      <img
        src={url}
        alt={alt}
        className="h-full w-full object-contain"
        onError={() => setImageError(true)}
      />
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute right-2 bottom-2 inline-flex min-h-8 items-center gap-1 rounded-md border border-border bg-card/90 px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card motion-reduce:transition-none"
      >
        <ExternalLink className="size-3" aria-hidden="true" />
        Agrandir
      </a>
    </div>
  );
}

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

  const detectionId = detail?.detection?.id ?? null;
  const hasDetectionCapture = Boolean(
    detectionId !== null && detail?.detection?.imageS3Key,
  );
  const signalementId = detail?.signalement?.id ?? null;
  const hasSignalementPhoto = Boolean(
    signalementId !== null && detail?.signalement?.photoRefKey,
  );

  const { data: captureUrlData, isLoading: captureLoading } =
    useQuery<PresignedUrlResponse>({
      queryKey: ["alert-detection-capture-url", detectionId],
      queryFn: () => fetchDetectionCaptureUrl(detectionId!),
      enabled: hasDetectionCapture,
      retry: false,
      staleTime: 0,
    });

  const { data: refPhotoUrlData, isLoading: refPhotoLoading } =
    useQuery<PresignedUrlResponse>({
      queryKey: ["alert-signalement-photo-url", signalementId],
      queryFn: () => fetchSignalementPhotoUrl(signalementId!),
      enabled: hasSignalementPhoto,
      retry: false,
      staleTime: 0,
    });

  const handleSuccess = (updated: AlertDetailResponse) => {
    setActionError(null);
    queryClient.setQueryData<AlertDetailResponse>(
      ["alert-detail", alertId],
      updated,
    );
    onAlertUpdated(updated);
  };

  const reviewMutation = useMutation({
    mutationFn: () => startAlertReview(alertId),
    onSuccess: handleSuccess,
    onError: (err: unknown) => {
      setActionError(
        extractApiErrorMessage(err, "Impossible de prendre en charge l'alerte."),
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
        extractApiErrorMessage(err, "Impossible d'enregistrer la décision."),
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
        `Le motif ne doit pas dépasser ${MAX_MOTIF_LENGTH} caractères.`,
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

  const detectionBrandModel = detail?.detection
    ? formatBrandModel(detail.detection.marqueIa, detail.detection.modeleIa)
    : "";
  const signalementBrandModel = detail?.signalement
    ? formatBrandModel(detail.signalement.marque, detail.signalement.modele)
    : "";

  const isAttributeMismatchAlert =
    detail?.typeAlerte === AlertType.ATTRIBUTE_MISMATCH;
  const categoryMismatch =
    Boolean(detail?.detection && detail?.signalement) &&
    hasAttributeDifference(
      detail?.detection?.categorieIa,
      detail?.signalement?.categorie,
    );
  const colorMismatch =
    Boolean(detail?.detection && detail?.signalement) &&
    hasAttributeDifference(
      detail?.detection?.couleurIa,
      detail?.signalement?.couleur,
    );
  const brandModelMismatch =
    Boolean(detail?.detection && detail?.signalement) &&
    hasAttributeDifference(detectionBrandModel, signalementBrandModel);

  return (
    <ModalDialog
      open
      dismissible={!isBusy}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="xl"
      closeLabel="Fermer la modale d'alerte"
    >
      <ModalHeader>
        <div className="flex flex-wrap items-center gap-2">
          <ModalTitle>Arbitrage de l&apos;alerte #{alertId}</ModalTitle>
          {detail && (
            <>
              <StatusBadge tone={ALERT_STATUS_TONES[detail.statut]} dot>
                {ALERT_STATUS_LABELS[detail.statut]}
              </StatusBadge>
              <StatusBadge tone={ALERT_TYPE_TONES[detail.typeAlerte]}>
                {ALERT_TYPE_LABELS[detail.typeAlerte]}
              </StatusBadge>
            </>
          )}
        </div>
        {detail ? (
          <ModalDescription className="tabular-nums">
            Créée le {formatDateTime(detail.createdAt)}
            {detail.detection
              ? ` · Caméra ${detail.detection.cameraNom || detail.detection.cameraId}`
              : ""}
          </ModalDescription>
        ) : (
          <ModalDescription>
            Chargement des informations de l&apos;alerte…
          </ModalDescription>
        )}
      </ModalHeader>

      <ModalBody className="space-y-5">
        {isLoading && (
          <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
            {[0, 1].map((panel) => (
              <div
                key={panel}
                className="space-y-3 rounded-xl border border-border bg-surface-subtle p-4"
              >
                <Skeleton className="h-4 w-36" />
                <Skeleton className="aspect-video w-full rounded-lg" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        )}

        {isError && (
          <ErrorAlert
            title="Chargement impossible"
            message={extractApiErrorMessage(
              error,
              "Impossible de charger le détail de l'alerte.",
            )}
          />
        )}

        {detail && (
          <>
            <section
              aria-label="Synthèse de l’alerte"
              className={cn(
                "space-y-3 rounded-xl border p-4",
                isAttributeMismatchAlert
                  ? "border-warning/40 bg-warning-surface"
                  : "border-border bg-surface-subtle",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">Synthèse de l’alerte</h3>
                <StatusBadge tone={ALERT_TYPE_TONES[detail.typeAlerte]}>
                  {ALERT_TYPE_LABELS[detail.typeAlerte]}
                </StatusBadge>
              </div>
              {isAttributeMismatchAlert && (
                <p className="text-sm text-warning-foreground">
                  Divergence d&apos;attributs détectée entre l&apos;observation IA et la fiche de référence.
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-card px-3 py-2">
                  <p className="mb-1 text-xs text-muted-foreground">Plaque lue</p>
                  <PlateDisplay value={detail.detection?.matriculeLu ?? null} />
                </div>
                <div className="rounded-lg border border-border bg-card px-3 py-2">
                  <p className="mb-1 text-xs text-muted-foreground">Matricule de référence</p>
                  <PlateDisplay value={detail.signalement?.matricule ?? null} />
                </div>
              </div>
            </section>

            <div className="grid gap-4 md:grid-cols-2">
              <section
                aria-label="Observation IA"
                className="flex flex-col gap-3 rounded-xl border border-border bg-surface-subtle p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
                    Observation IA
                  </h3>
                  {detail.detection && (
                    <StatusBadge tone="info" className="tabular-nums">
                      OCR {formatPercent(detail.detection.confianceOcr)}
                    </StatusBadge>
                  )}
                </div>

                {detail.detection ? (
                  <>
                    <MediaPreviewFrame
                      url={captureUrlData?.url}
                      alt={`Capture détection ${detail.detection.id}`}
                      isLoading={captureLoading}
                      hasKey={hasDetectionCapture}
                      emptyLabel="Aucune capture associée à cette détection."
                      errorLabel="Capture indisponible depuis MinIO."
                    />

                    <dl className="space-y-1">
                      <div className="flex items-center justify-between gap-3 px-2 py-1">
                        <dt className="text-xs text-muted-foreground">
                          Plaque lue
                        </dt>
                        <dd>
                          <PlateDisplay value={detail.detection.matriculeLu} />
                        </dd>
                      </div>
                      <ComparisonRow
                        label="Caméra"
                        value={
                          detail.detection.cameraNom ||
                          detail.detection.cameraId
                        }
                      />
                      <ComparisonRow
                        label="Catégorie IA"
                        value={detail.detection.categorieIa ?? "—"}
                        mismatch={categoryMismatch}
                      />
                      <ComparisonRow
                        label="Couleur IA"
                        value={detail.detection.couleurIa ?? "—"}
                        mismatch={colorMismatch}
                      />
                      <ComparisonRow
                        label="Marque / Modèle IA"
                        value={detectionBrandModel || "—"}
                        mismatch={brandModelMismatch}
                      />
                      <ComparisonRow
                        label="Confiance YOLO / OCR"
                        value={`${formatPercent(detail.detection.confianceYolo)} / ${formatPercent(detail.detection.confianceOcr)}`}
                        tabular
                      />
                      <ComparisonRow
                        label="Confiance marque"
                        value={formatPercent(detail.detection.confianceMarque)}
                        tabular
                      />
                      <ComparisonRow
                        label="Capturée le"
                        value={formatDateTime(detail.detection.capturedAt)}
                        tabular
                      />
                    </dl>
                  </>
                ) : (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    Aucune détection associée.
                  </p>
                )}
              </section>

              <section
                aria-label="Fiche de référence"
                className="flex flex-col gap-3 rounded-xl border border-border bg-surface-subtle p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
                    Fiche de référence
                  </h3>
                  {detail.signalement && (
                    <StatusBadge
                      tone={SIGNALEMENT_STATUS_TONES[detail.signalement.statut]}
                    >
                      {SIGNALEMENT_STATUS_LABELS[detail.signalement.statut]}
                    </StatusBadge>
                  )}
                </div>

                {detail.signalement ? (
                  <>
                    <MediaPreviewFrame
                      url={refPhotoUrlData?.url}
                      alt={`Photo de référence ${detail.signalement.matricule}`}
                      isLoading={refPhotoLoading}
                      hasKey={hasSignalementPhoto}
                      emptyLabel="Aucune photo de référence enregistrée."
                      errorLabel="Photo de référence indisponible depuis MinIO."
                    />

                    <dl className="space-y-1">
                      <div className="flex items-center justify-between gap-3 px-2 py-1">
                        <dt className="text-xs text-muted-foreground">
                          Matricule
                        </dt>
                        <dd>
                          <PlateDisplay value={detail.signalement.matricule} />
                        </dd>
                      </div>
                      <ComparisonRow
                        label="Statut"
                        value={
                          SIGNALEMENT_STATUS_LABELS[detail.signalement.statut]
                        }
                      />
                      <ComparisonRow
                        label="Catégorie"
                        value={detail.signalement.categorie ?? "—"}
                        mismatch={categoryMismatch}
                      />
                      <ComparisonRow
                        label="Couleur"
                        value={detail.signalement.couleur ?? "—"}
                        mismatch={colorMismatch}
                      />
                      <ComparisonRow
                        label="Marque / Modèle"
                        value={signalementBrandModel || "—"}
                        mismatch={brandModelMismatch}
                      />
                      <div className="rounded-md border border-border bg-card px-2.5 py-2">
                        <dt className="text-[11px] font-medium text-muted-foreground">
                          Motif du signalement
                        </dt>
                        <dd className="mt-1 text-xs leading-relaxed text-foreground">
                          {detail.signalement.motif}
                        </dd>
                      </div>
                    </dl>
                  </>
                ) : (
                  <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground">
                    Aucun signalement lié (ex. confiance OCR faible).
                  </div>
                )}
              </section>
            </div>

            {actionError && <ErrorAlert message={actionError} />}

            {canDecide ? (
              <div className="border-t border-border pt-4">
                <FormField
                  label="Motif de la décision (obligatoire)"
                  required
                  hint={`${motif.length} / ${MAX_MOTIF_LENGTH} caractères`}
                  error={validationError ?? undefined}
                >
                  <Textarea
                    rows={3}
                    maxLength={MAX_MOTIF_LENGTH}
                    value={motif}
                    onChange={(event) => {
                      setMotif(event.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="Ex. Véhicule identifié visuellement sur la capture, patrouille alertée..."
                  />
                </FormField>
              </div>
            ) : (
              <div className="rounded-lg border border-border bg-surface-subtle p-3.5 text-xs text-muted-foreground">
                <p className="font-semibold text-foreground tabular-nums">
                  Décision déjà enregistrée ({formatDateTime(detail.decidedAt)})
                </p>
                <p className="mt-1 text-foreground/90">
                  Motif : {detail.decisionMotif ?? "Non renseigné"}
                </p>
              </div>
            )}
          </>
        )}
      </ModalBody>

      {detail && (
        <ModalFooter>
          {canDecide ? (
            <>
              {canStartReview && (
                <Button
                  variant="secondary"
                  loading={reviewMutation.isPending}
                  disabled={isBusy}
                  onClick={() => reviewMutation.mutate()}
                >
                  <ClipboardCheck className="size-3.5" aria-hidden="true" />
                  Prendre en charge
                </Button>
              )}
              <Button
                variant="danger"
                loading={
                  decisionMutation.isPending &&
                  decisionMutation.variables === AlertDecision.DISMISSED
                }
                disabled={isBusy}
                onClick={() => handleDecision(AlertDecision.DISMISSED)}
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                Rejeter
              </Button>
              <Button
                variant="success"
                loading={
                  decisionMutation.isPending &&
                  decisionMutation.variables === AlertDecision.CONFIRMED
                }
                disabled={isBusy}
                onClick={() => handleDecision(AlertDecision.CONFIRMED)}
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Confirmer
              </Button>
            </>
          ) : (
            <Button variant="secondary" disabled={isBusy} onClick={onClose}>
              Fermer
            </Button>
          )}
        </ModalFooter>
      )}
    </ModalDialog>
  );
}
