/**
 * UrgentAlertPopup
 * Déclenché automatiquement sur chaque alerte VEHICLE_MATCH entrante via WebSocket.
 * Affiche une popup rouge plein écran avec son d'alarme, capture et localisation caméra.
 */
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Camera, ExternalLink, Loader2, MapPin, X } from "lucide-react";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import { fetchCameraById } from "../api/cameras";
import { fetchDetectionCaptureUrl } from "../api/media";
import { formatDateTime, formatPercent } from "../lib/formatters";
import { PlateDisplay } from "./PlateDisplay";
import type { AlertListItemResponse, PresignedUrlResponse } from "../types/domain";
import { AlertType } from "../types/domain";

// Fix Leaflet default icon (Vite asset issue)
delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

export interface UrgentAlertPopupProps {
  alert: AlertListItemResponse;
  onDismiss: () => void;
  onExamine: (alertId: number) => void;
}

export function UrgentAlertPopup({
  alert,
  onDismiss,
  onExamine,
}: UrgentAlertPopupProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [soundError, setSoundError] = useState(false);

  // Charge la caméra pour avoir ses coordonnées GPS
  const { data: camera } = useQuery({
    queryKey: ["camera", alert.cameraId],
    queryFn: () => fetchCameraById(alert.cameraId!),
    enabled: alert.cameraId !== null,
    staleTime: 60_000,
  });

  // Charge la capture de la détection
  const { data: captureData, isLoading: captureLoading } = useQuery<PresignedUrlResponse>({
    queryKey: ["urgent-capture-url", alert.detectionId],
    queryFn: () => fetchDetectionCaptureUrl(alert.detectionId!),
    enabled: alert.detectionId !== null,
    retry: false,
    staleTime: 0,
  });

  // Joue le son d'alarme au montage
  useEffect(() => {
    const audio = new Audio();
    // Son généré via Web Audio API — pas besoin de fichier externe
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
    <div
      className="fixed inset-0 z-[2000] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-label="Alerte urgente — véhicule signalé détecté"
    >
      {/* Overlay rouge pulsant */}
      <div
        className="absolute inset-0 bg-rose-900/80 backdrop-blur-sm"
        style={{ animation: "urgentPulse 1s ease-in-out 3" }}
      />

      <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border-2 border-rose-400 bg-white shadow-2xl">
        {/* Bandeau rouge urgence */}
        <div className="flex items-center justify-between gap-3 bg-rose-600 px-5 py-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-6 w-6 animate-bounce text-white" />
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-rose-200">
                ALERTE URGENTE
              </p>
              <p className="text-base font-black text-white">
                VÉHICULE RECHERCHÉ DÉTECTÉ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg p-1.5 text-rose-200 hover:bg-rose-700 hover:text-white"
            aria-label="Fermer l'alerte"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">

          {/* === CAPTURE CAMÉRA === */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Camera className="h-3.5 w-3.5 text-rose-600" />
              Capture de la détection
            </div>

            {alert.detectionId === null ? (
              <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                Aucune capture associée
              </div>
            ) : captureLoading ? (
              <div className="flex h-36 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Chargement de la capture…
              </div>
            ) : captureData ? (
              <div className="relative overflow-hidden rounded-xl border-2 border-rose-300 bg-black">
                <img
                  src={captureData.url}
                  alt={`Capture détection ${alert.detectionId}`}
                  className="max-h-52 w-full object-contain"
                />
                <a
                  href={captureData.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-[11px] font-medium text-white hover:bg-black/80"
                >
                  <ExternalLink className="h-3 w-3" />
                  Plein écran
                </a>
              </div>
            ) : (
              <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                Capture indisponible
              </div>
            )}
          </div>

          {/* === INFOS + CARTE en 2 colonnes === */}
          <div className="grid gap-4 md:grid-cols-2">

            {/* Infos alerte */}
            <div className="space-y-3">
              <div className="rounded-xl border-2 border-rose-200 bg-rose-50 px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">
                  Plaque détectée
                </p>
                <div className="mt-1 text-3xl font-black text-rose-900">
                  <PlateDisplay value={alert.matriculeLu} className="text-3xl font-black text-rose-900" />
                </div>
              </div>

              <dl className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Type d'alerte</dt>
                  <dd className="font-semibold text-rose-800">
                    {isVehicleMatch ? "Correspondance exacte" : "Incohérence attributs"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Caméra</dt>
                  <dd className="font-semibold text-slate-900">
                    {alert.cameraNom ?? alert.cameraId ?? "—"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Confiance OCR</dt>
                  <dd className="font-semibold text-slate-900">
                    {formatPercent(alert.confianceOcr)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Détectée le</dt>
                  <dd className="font-semibold text-slate-900">
                    {formatDateTime(alert.createdAt)}
                  </dd>
                </div>
              </dl>

              {soundError && (
                <p className="text-[11px] text-slate-400">Son indisponible</p>
              )}
            </div>

            {/* Carte localisation */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <MapPin className="h-3.5 w-3.5 text-rose-600" />
                Localisation de la caméra
              </div>

              {camera ? (
                <div className="flex-1 min-h-[160px] overflow-hidden rounded-xl border border-slate-200">
                  <MapContainer
                    center={[camera.latitude, camera.longitude]}
                    zoom={17}
                    style={{ height: "100%", width: "100%", minHeight: "160px" }}
                    scrollWheelZoom={false}
                    zoomControl={false}
                  >
                    <TileLayer
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      attribution="© OpenStreetMap"
                    />
                    <Marker position={[camera.latitude, camera.longitude]}>
                      <Popup>
                        <strong>{camera.nom}</strong><br />
                        {camera.latitude.toFixed(4)}, {camera.longitude.toFixed(4)}
                      </Popup>
                    </Marker>
                  </MapContainer>
                </div>
              ) : (
                <div className="flex flex-1 min-h-[160px] items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                  Coordonnées en cours de chargement…
                </div>
              )}

              {camera && (
                <p className="text-[11px] text-slate-500">
                  <MapPin size={12} aria-hidden="true" style={{ display: "inline", verticalAlign: "middle" }} /> {camera.latitude.toFixed(5)}, {camera.longitude.toFixed(5)} — {camera.nom}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Boutons d'action */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Ignorer pour l'instant
          </button>
          <button
            type="button"
            onClick={() => {
              onExamine(alert.id);
              onDismiss();
            }}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700"
          >
            Examiner l’alerte
          </button>
        </div>
      </div>

      {/* Animation CSS inline */}
      <style>{`
        @keyframes urgentPulse {
          0%, 100% { opacity: 0.7; }
          50% { opacity: 0.95; }
        }
      `}</style>
    </div>
  );
}
