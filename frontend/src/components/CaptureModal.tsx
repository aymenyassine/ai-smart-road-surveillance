import axios from "axios";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Loader2, X } from "lucide-react";
import { fetchDetectionCaptureUrl } from "../api/media";
import type { PresignedUrlResponse } from "../types/domain";

export interface CaptureModalProps {
  detectionId: number;
  plateLabel: string;
  onClose: () => void;
}

function resolveCaptureError(error: unknown): string {
  if (!axios.isAxiosError(error)) return "Impossible de récupérer l'image de capture.";
  const status = error.response?.status;
  if (status === 404) return "Aucune capture associée à cette détection (404).";
  if (status === 403) return "Accès refusé à cette capture (403).";
  if (status === 503) return "Le service de stockage MinIO est indisponible (503).";
  return `Erreur lors de la récupération de la capture (${status ?? "réseau"}).`;
}

function fmtExpiry(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function CaptureModal({ detectionId, plateLabel, onClose }: CaptureModalProps) {
  const { data, isLoading, isError, error } = useQuery<PresignedUrlResponse>({
    queryKey: ["detection-capture-url", detectionId],
    queryFn: () => fetchDetectionCaptureUrl(detectionId),
    retry: false,
    staleTime: 0,
  });

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal">
        <div className="modal-header">
          <div>
            <div className="modal-title">Capture #{detectionId}</div>
            <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 1 }}>
              Plaque lue : <span className="plate-text">{plateLabel}</span>
            </div>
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

        <div className="modal-body">
          {isLoading && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "40px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} />
              Génération de l'URL présignée…
            </div>
          )}

          {isError && (
            <div className="msg msg-error">{resolveCaptureError(error)}</div>
          )}

          {data && (
            <div>
              <div
                style={{
                  borderRadius: 8,
                  overflow: "hidden",
                  background: "#0f172a",
                  marginBottom: 12,
                  border: "1px solid var(--color-border)",
                }}
              >
                <img
                  src={data.url}
                  alt={`Capture détection ${detectionId}`}
                  style={{ maxHeight: 380, width: "100%", objectFit: "contain", display: "block" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 11, color: "var(--color-text-secondary)" }}>
                <span>
                  Lien valide jusqu'à <strong style={{ color: "var(--color-text)" }}>{fmtExpiry(data.expiresAt)}</strong>
                </span>
                <a
                  href={data.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--color-accent)", fontWeight: 500, textDecoration: "none", fontSize: 12 }}
                >
                  Ouvrir dans un nouvel onglet
                  <ExternalLink size={12} />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
