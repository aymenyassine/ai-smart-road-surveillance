import { useEffect, useState } from "react";
import axios from "axios";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { fetchDetectionCaptureUrl } from "../api/media";
import type { PresignedUrlResponse } from "../types/domain";
import { PlateDisplay } from "./PlateDisplay";
import { ErrorAlert, Skeleton } from "./ui/FeedbackStates";
import {
  ModalBody,
  ModalDescription,
  ModalDialog,
  ModalHeader,
  ModalTitle,
} from "./ui/ModalDialog";

export interface CaptureModalProps {
  detectionId: number;
  plateLabel: string;
  onClose: () => void;
}

function resolveCaptureErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return "Impossible de récupérer l'image de capture.";
  }

  const status = error.response?.status;
  if (status === 404) {
    return "Aucune capture associée à cette détection (404).";
  }
  if (status === 403) {
    return "Accès refusé à cette capture média (403).";
  }
  if (status === 503) {
    return "Le service de stockage média MinIO est temporairement indisponible (503).";
  }
  return `Erreur lors de la récupération de la capture (${status ?? "réseau"}).`;
}

function formatExpirationTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return date.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function CaptureModal({
  detectionId,
  plateLabel,
  onClose,
}: CaptureModalProps) {
  const { data, isLoading, isError, error } = useQuery<PresignedUrlResponse>({
    queryKey: ["detection-capture-url", detectionId],
    queryFn: () => fetchDetectionCaptureUrl(detectionId),
    retry: false,
    staleTime: 0,
  });
  const [imageLoadError, setImageLoadError] = useState(false);

  useEffect(() => {
    setImageLoadError(false);
  }, [detectionId, data?.url]);

  return (
    <ModalDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="lg"
      closeLabel="Fermer la visionneuse"
    >
      <ModalHeader>
        <ModalTitle>Capture de détection #{detectionId}</ModalTitle>
        <ModalDescription className="flex flex-wrap items-center gap-2">
          <span>Plaque lue :</span>
          <PlateDisplay value={plateLabel} />
        </ModalDescription>
      </ModalHeader>

      <ModalBody className="space-y-3">
        {isLoading && (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="aspect-video w-full rounded-lg" />
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-52" />
              <Skeleton className="h-4 w-36" />
            </div>
          </div>
        )}

        {isError && <ErrorAlert message={resolveCaptureErrorMessage(error)} />}

        {data && (
          <>
            {imageLoadError ? (
              <ErrorAlert message="Impossible de charger l'image depuis MinIO. Le lien présigné a peut-être expiré ou le stockage média est inaccessible." />
            ) : (
              <div className="aspect-video w-full overflow-hidden rounded-lg border border-border bg-surface-subtle">
                <img
                  src={data.url}
                  alt={`Capture détection ${detectionId}`}
                  className="h-full w-full object-contain"
                  onError={() => setImageLoadError(true)}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-subtle px-3 py-2 text-xs text-muted-foreground tabular-nums">
              <span>
                Lien présigné valide jusqu&apos;à{" "}
                <strong className="font-semibold text-foreground">
                  {formatExpirationTime(data.expiresAt)}
                </strong>
              </span>
              <a
                href={data.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md font-medium text-primary hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              >
                Ouvrir dans un nouvel onglet
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </div>
          </>
        )}
      </ModalBody>
    </ModalDialog>
  );
}
