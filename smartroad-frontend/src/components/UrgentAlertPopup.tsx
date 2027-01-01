/**
 * UrgentAlertPopup
 * Déclenché automatiquement sur chaque alerte VEHICLE_MATCH entrante via WebSocket.
 * Affiche une alerte modale critique avec son d'alarme, capture et localisation caméra.
 */
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Camera,
  ExternalLink,
  MapPin,
  Search,
} from "lucide-react";
import { MapContainer, Marker, Popup, TileLayer } from "react-leaflet";
import L from "leaflet";
import { fetchCameraById } from "../api/cameras";
import { fetchDetectionCaptureUrl } from "../api/media";
import { formatDateTime, formatPercent } from "../lib/formatters";
import { formatCameraName } from "../lib/cameraName";
import { ALERT_TYPE_LABELS } from "../lib/labels";
import { AlertType, type AlertListItemResponse, type PresignedUrlResponse } from "../types/domain";
import { PlateDisplay } from "./PlateDisplay";
import { Button } from "./ui/Button";
import { Skeleton } from "./ui/FeedbackStates";
import {
  ModalBody,
  ModalDescription,
  ModalDialog,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "./ui/ModalDialog";
import { StatusBadge } from "./ui/StatusBadge";

// Fix Leaflet default icon (Vite asset issue)
delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

export interface UrgentAlertPopupProps {
  alert: AlertListItemResponse;
  pendingCount: number;
  onDismiss: () => void;
  onExamine: (alertId: number) => void;
}

export function UrgentAlertPopup({
  alert,
  pendingCount,
  onDismiss,
  onExamine,
}: UrgentAlertPopupProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [soundError, setSoundError] = useState(false);

  // Charge la caméra pour avoir ses coordonnées GPS
  const { data: camera, isLoading: cameraLoading } = useQuery({
    queryKey: ["camera", alert.cameraId],
    queryFn: () => fetchCameraById(alert.cameraId!),
    enabled: alert.cameraId !== null,
    staleTime: 60_000,
  });

  // Charge la capture de la détection
  const { data: captureData, isLoading: captureLoading } =
    useQuery<PresignedUrlResponse>({
      queryKey: ["urgent-capture-url", alert.detectionId],
      queryFn: () => fetchDetectionCaptureUrl(alert.detectionId!),
      enabled: alert.detectionId !== null,
      retry: false,
      staleTime: 0,
    });

  // Joue le son d'alarme au montage
  useEffect(() => {
    const audio = new Audio();
    try {
      const ctx = new AudioContext();
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.type = "square";
      oscillator.frequency.setValueAtTime(880, ctx.currentTime);
      oscillator.frequency.setValueAtTime(660, ctx.currentTime + 0.15);
      oscillator.frequency.setValueAtTime(880, ctx.currentTime + 0.3);
      oscillator.frequency.setValueAtTime(660, ctx.currentTime + 0.45);

      gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);

      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 1.2);

      oscillator.onended = () => {
        void ctx.close();
      };
    } catch {
      setSoundError(true);
    }
    audioRef.current = audio;

    return () => {
      audioRef.current = null;
    };
  }, []);

  const isVehicleMatch = alert.typeAlerte === AlertType.VEHICLE_MATCH;

  return (
    <ModalDialog
      open
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
      size="lg"
      closeLabel="Fermer l'alerte"
      className={isVehicleMatch ? "border-2 border-danger/60" : "border-2 border-warning/60"}
      dialogClassName="z-[2000]"
    >
      <ModalHeader className={isVehicleMatch ? "border-danger/30 bg-destructive-surface" : "border-warning/30 bg-warning-surface"}>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={isVehicleMatch ? "danger" : "warning"} dot>
            <AlertTriangle className="size-3" aria-hidden="true" />
            {isVehicleMatch ? "Alerte urgente" : "Vérification requise"}
          </StatusBadge>
          <ModalTitle className={isVehicleMatch ? "text-destructive-foreground" : "text-warning-foreground"}>
            {isVehicleMatch ? "Véhicule recherché détecté" : "Incohérence d’attributs détectée"}
          </ModalTitle>
        </div>
        <ModalDescription className={isVehicleMatch ? "text-destructive-foreground/80 tabular-nums" : "text-warning-foreground/80 tabular-nums"}>
          {isVehicleMatch ? "Correspondance exacte" : "Vérification des attributs"} ·
          Détectée le {formatDateTime(alert.createdAt)}
        </ModalDescription>
        {pendingCount > 1 && (
            <p className="mt-2 text-sm font-medium text-foreground">
            {pendingCount - 1} autre{pendingCount > 2 ? "s" : ""} alerte{pendingCount > 2 ? "s" : ""} urgente{pendingCount > 2 ? "s" : ""} en attente.
          </p>
        )}
      </ModalHeader>

      <ModalBody className="space-y-4">
        <section aria-label="Capture de la détection" className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Camera className="size-3.5 text-destructive" aria-hidden="true" />
            Capture de la détection
          </div>

          {alert.detectionId === null ? (
            <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle text-xs text-muted-foreground">
              Aucune capture associée
            </div>
          ) : captureLoading ? (
            <Skeleton className="aspect-video w-full rounded-xl" />
          ) : captureData ? (
            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-danger/40 bg-surface-subtle">
              <img
                src={captureData.url}
                alt={`Capture détection ${alert.detectionId}`}
                className="h-full w-full object-contain"
              />
              <a
                href={captureData.url}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute right-2 bottom-2 inline-flex min-h-8 items-center gap-1 rounded-md border border-border bg-card/90 px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card motion-reduce:transition-none"
              >
                <ExternalLink className="size-3" aria-hidden="true" />
                Plein écran
              </a>
            </div>
          ) : (
            <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle text-xs text-muted-foreground">
              Capture indisponible
            </div>
          )}
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <div className="rounded-xl border border-danger/40 bg-destructive-surface px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-destructive-foreground/80">
                Plaque détectée
              </p>
              <div className="mt-1.5">
                <PlateDisplay
                  value={alert.matriculeLu}
                  className="text-2xl font-bold"
                />
              </div>
            </div>

            <dl className="space-y-2 rounded-xl border border-border bg-surface-subtle px-4 py-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Type d&apos;alerte</dt>
                <dd className="font-semibold text-destructive-foreground">
                  {ALERT_TYPE_LABELS[alert.typeAlerte]}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Caméra</dt>
                <dd className="font-semibold text-foreground">
                  {formatCameraName(alert.cameraNom ?? alert.cameraId)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Confiance OCR</dt>
                <dd className="font-semibold text-foreground tabular-nums">
                  {formatPercent(alert.confianceOcr)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Détectée le</dt>
                <dd className="font-semibold text-foreground tabular-nums">
                  {formatDateTime(alert.createdAt)}
                </dd>
              </div>
            </dl>

            {soundError && (
              <p className="text-[11px] text-muted-foreground">
                Son d&apos;alarme indisponible sur ce navigateur.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <MapPin className="size-3.5 text-destructive" aria-hidden="true" />
              Localisation de la caméra
            </div>

            {camera ? (
              <div className="min-h-44 flex-1 overflow-hidden rounded-xl border border-border">
                <MapContainer
                  center={[camera.latitude, camera.longitude]}
                  zoom={17}
                  className="h-full min-h-44 w-full"
                  scrollWheelZoom={false}
                  zoomControl={false}
                >
                  <TileLayer
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution="© OpenStreetMap"
                  />
                  <Marker position={[camera.latitude, camera.longitude]}>
                    <Popup>
                      <strong>{camera.nom}</strong>
                      <br />
                      {camera.latitude.toFixed(4)}, {camera.longitude.toFixed(4)}
                    </Popup>
                  </Marker>
                </MapContainer>
              </div>
            ) : cameraLoading && alert.cameraId !== null ? (
              <Skeleton className="min-h-44 flex-1 rounded-xl" />
            ) : (
              <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                Localisation indisponible.
              </p>
            )}

            {camera && (
              <p className="flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                <MapPin className="size-3 shrink-0" aria-hidden="true" />
                <span>
                  {camera.latitude.toFixed(5)}, {camera.longitude.toFixed(5)} —{" "}
                  {camera.nom}
                </span>
              </p>
            )}
          </div>
        </div>
      </ModalBody>

      <ModalFooter>
        <Button variant="secondary" onClick={onDismiss}>
          Ignorer pour l&apos;instant
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            onExamine(alert.id);
          }}
        >
          <Search className="size-3.5" aria-hidden="true" />
          Examiner l&apos;alerte
        </Button>
      </ModalFooter>
    </ModalDialog>
  );
}
