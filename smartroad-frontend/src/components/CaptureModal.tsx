import { useEffect, useState } from "react";
import axios from "axios";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, Loader2, X } from "lucide-react";
import { fetchDetectionCaptureUrl } from "../api/media";
import type { PresignedUrlResponse } from "../types/domain";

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
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Capture détection ${detectionId}`}
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Capture de détection #{detectionId}
            </h3>
            <p className="text-xs text-slate-500">Plaque lue : {plateLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Fermer la visionneuse"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">
          {isLoading && (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Génération de l&apos;URL présignée...
            </div>
          )}

          {isError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{resolveCaptureErrorMessage(error)}</p>
            </div>
          )}

          {data && (
            <div className="space-y-3">
              {imageLoadError ? (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Impossible de charger l&apos;image depuis MinIO. Le lien présigné a
                    peut-être expiré ou le stockage média est inaccessible.
                  </p>
                </div>
              ) : (
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
                  <img
                    src={data.url}
                    alt={`Capture détection ${detectionId}`}
                    className="max-h-96 w-full object-contain"
                    onError={() => setImageLoadError(true)}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Lien présigné valide jusqu&apos;à{" "}
                  <strong className="text-slate-900">
                    {formatExpirationTime(data.expiresAt)}
                  </strong>
                </span>
                <a
                  href={data.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-rose-800 hover:underline"
                >
                  Ouvrir dans un nouvel onglet
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
