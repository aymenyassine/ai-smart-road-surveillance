import { useEffect, useRef, useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIconUrl from "leaflet/dist/images/marker-icon.png";
import markerIcon2xUrl from "leaflet/dist/images/marker-icon-2x.png";
import markerShadowUrl from "leaflet/dist/images/marker-shadow.png";
import { Camera as CameraIcon, MapPin, Wifi } from "lucide-react";
import { fetchCameras } from "../api/cameras";
import type { CameraResponse } from "../types/domain";
import { useAlertStream } from "../hooks/useAlertStream";
import type { AlertListItemResponse } from "../types/domain";

const CASABLANCA_CENTER: L.LatLngTuple = [33.5731, -7.5898];
const DEFAULT_ZOOM = 13;
const OSM_TILE_URL   = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = "&copy; OpenStreetMap contributors";

/* ── Icône caméra normale ───────────────────────────────────── */
const CAMERA_ICON = L.icon({
  iconUrl:       markerIconUrl,
  iconRetinaUrl: markerIcon2xUrl,
  shadowUrl:     markerShadowUrl,
  iconSize:    [25, 41],
  iconAnchor:  [12, 41],
  popupAnchor: [1, -34],
  shadowSize:  [41, 41],
});

/* ── Icône caméra en alerte (rouge pulsante via CSS injecté) ── */
function makePulseIcon(color: string) {
  const html = `
    <div style="
      position:relative;
      width:28px;height:28px;
    ">
      <span style="
        position:absolute;inset:0;border-radius:50%;
        background:${color};opacity:.35;
        animation:cameraAlertPulse 1.2s ease-in-out infinite;
      "></span>
      <span style="
        position:absolute;inset:5px;border-radius:50%;
        background:${color};
        box-shadow:0 0 8px ${color};
      "></span>
    </div>`;
  return L.divIcon({
    html,
    className: "",
    iconSize:   [28, 28],
    iconAnchor: [14, 14],
    popupAnchor:[0, -16],
  });
}

const PULSE_RED    = makePulseIcon("#b94d45");
const PULSE_AMBER  = makePulseIcon("#a5671f");

/* Inject CSS animation une seule fois */
if (!document.getElementById("camera-pulse-style")) {
  const style = document.createElement("style");
  style.id = "camera-pulse-style";
  style.textContent = `
    @keyframes cameraAlertPulse {
      0%,100% { transform:scale(1);   opacity:.35; }
      50%      { transform:scale(2.2); opacity:0;   }
    }
  `;
  document.head.appendChild(style);
}

/* ── Popup contenu ──────────────────────────────────────────── */
function buildPopup(camera: CameraResponse, alertCount: number): HTMLElement {
  const c = document.createElement("div");
  c.style.cssText = "font-size:12px;line-height:1.5;min-width:180px";

  c.innerHTML = `
    <p style="font-weight:700;font-size:13px;margin:0 0 6px;color:#202c29">${camera.nom}</p>
    <p style="margin:0;color:#697570">ID : <code>${camera.id}</code></p>
    <p style="margin:0;color:#697570">Position : ${camera.latitude.toFixed(5)}, ${camera.longitude.toFixed(5)}</p>
    <p style="margin:0;color:#697570">Hauteur ${camera.hauteur}m · Yaw ${camera.yaw}° · FOV ${camera.fov}°</p>
    <p style="margin:4px 0 0;font-weight:600;color:${camera.active ? "#176c5a" : "#697570"}">
      ${camera.active ? "● Active" : "○ Inactive"}
    </p>
    ${alertCount > 0 ? `<p style="margin:6px 0 0;font-weight:700;color:#b94d45">Alertes en cours : ${alertCount} alerte${alertCount > 1 ? "s" : ""}</p>` : ""}
  `;
  return c;
}

/* ═══════════════════════════════════════════════════════════ */
export function CameraMap() {
  const containerRef      = useRef<HTMLDivElement | null>(null);
  const mapRef            = useRef<L.Map | null>(null);
  const markersRef        = useRef<Map<string, L.Marker>>(new Map());
  const alertCountsRef    = useRef<Map<string, number>>(new Map());
  const alertTimersRef    = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  /* Compteur d'alertes live pour l'indicateur topbar */
  const [liveAlertCount, setLiveAlertCount] = useState(0);
  const [streamStatus, setStreamStatus]     = useState<"connected"|"disconnected">("disconnected");

  const { data: cameras, isLoading, isError } = useQuery<CameraResponse[]>({
    queryKey: ["cameras"],
    queryFn:  () => fetchCameras(true),
    refetchInterval: 30000,
  });

  /* ── Init carte ─────────────────────────────────────────── */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = L.map(container, { center: CASABLANCA_CENTER, zoom: DEFAULT_ZOOM });
    L.tileLayer(OSM_TILE_URL, { attribution: OSM_ATTRIBUTION, maxZoom: 19 }).addTo(map);
    mapRef.current = map;

    return () => {
      markersRef.current.clear();
      alertCountsRef.current.clear();
      alertTimersRef.current.forEach(t => clearTimeout(t));
      alertTimersRef.current.clear();
      mapRef.current = null;
      map.remove();
    };
  }, []);

  /* ── Placer/mettre à jour les marqueurs ─────────────────── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cameras) return;

    cameras.forEach(camera => {
      const existing = markersRef.current.get(camera.id);
      const alertCount = alertCountsRef.current.get(camera.id) ?? 0;
      const icon = alertCount > 0
        ? (alertCount >= 2 ? PULSE_RED : PULSE_AMBER)
        : CAMERA_ICON;

      if (existing) {
        existing.setIcon(icon);
        existing.setPopupContent(buildPopup(camera, alertCount));
      } else {
        const marker = L.marker([camera.latitude, camera.longitude], {
          icon,
          title: camera.nom,
        });
        marker.bindPopup(buildPopup(camera, alertCount));
        marker.addTo(map);
        markersRef.current.set(camera.id, marker);
      }
    });
  }, [cameras]);

  /* ── Callback alerte — pulse le bon marqueur ────────────── */
  const handleAlert = useCallback((alert: AlertListItemResponse) => {
    if (!alert.cameraId) return;
    const cameraId = alert.cameraId;

    /* incrémenter le compteur */
    const prev = alertCountsRef.current.get(cameraId) ?? 0;
    alertCountsRef.current.set(cameraId, prev + 1);
    setLiveAlertCount(c => c + 1);

    /* mettre à jour l'icône du marqueur */
    const marker = markersRef.current.get(cameraId);
    const cam    = cameras?.find(c => c.id === cameraId);
    if (marker) {
      const count = alertCountsRef.current.get(cameraId) ?? 1;
      marker.setIcon(count >= 2 ? PULSE_RED : PULSE_AMBER);
      if (cam) marker.setPopupContent(buildPopup(cam, count));

      /* Ouvrir un popup flash */
      if (mapRef.current) {
        mapRef.current.setView([marker.getLatLng().lat, marker.getLatLng().lng], 15, { animate: true });
        marker.openPopup();
      }
    }

    /* Réinitialiser après 8 secondes */
    const existing = alertTimersRef.current.get(cameraId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      const current = alertCountsRef.current.get(cameraId) ?? 1;
      const next    = Math.max(0, current - 1);
      alertCountsRef.current.set(cameraId, next);
      const m   = markersRef.current.get(cameraId);
      const cam = cameras?.find(c => c.id === cameraId);
      if (m) {
        m.setIcon(next === 0 ? CAMERA_ICON : next >= 2 ? PULSE_RED : PULSE_AMBER);
        if (cam) m.setPopupContent(buildPopup(cam, next));
      }
    }, 8000);
    alertTimersRef.current.set(cameraId, timer);
  }, [cameras]);

  const { status } = useAlertStream({ enabled: true, onAlert: handleAlert });

  useEffect(() => { setStreamStatus(status); }, [status]);

  return (
    <section style={{
      background: "#ffffff",
      border: "1px solid #e0e4de",
      borderRadius: 14,
      overflow: "hidden",
      boxShadow: "0 2px 6px #24362c06",
    }}>
      {/* ── Header ────────────────────────────────────────── */}
      <div style={{
        padding: "14px 18px",
        borderBottom: "1px solid #e0e4de",
        background: "#f3f5f1",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        flexWrap: "wrap",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <MapPin size={16} color="#b94d45" />
          <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "#202c29" }}>
            Carte des caméras — Casablanca
          </h2>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* Badge alertes live */}
          {liveAlertCount > 0 && (
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 5,
              padding: "4px 10px", borderRadius: 30,
              background: "#f9eae6", border: "1px solid #e8c0bc",
              color: "#b94d45", fontSize: 11, fontWeight: 700,
            }}>
              <span style={{
                width: 7, height: 7, borderRadius: "50%",
                background: "#b94d45", display: "inline-block",
                animation: "cameraAlertPulse 1.2s ease-in-out infinite",
              }} />
              {liveAlertCount} alerte{liveAlertCount > 1 ? "s" : ""} live
            </span>
          )}

          {/* Badge stream */}
          <span style={{
            display: "inline-flex", alignItems: "center", gap: 5,
            padding: "4px 10px", borderRadius: 30,
            background: streamStatus === "connected" ? "#e8f2ec" : "#f3f5f1",
            border: `1px solid ${streamStatus === "connected" ? "#d5e6d9" : "#e0e4de"}`,
            color: streamStatus === "connected" ? "#176c5a" : "#697570",
            fontSize: 11, fontWeight: 700,
          }}>
            <Wifi size={11} />
            {streamStatus === "connected" ? "Live" : "Déconnecté"}
          </span>

          {/* Compteur caméras */}
          <span style={{
            display: "inline-flex", alignItems: "center", gap: 5,
            padding: "4px 10px", borderRadius: 30,
            background: "#f3f5f1", border: "1px solid #e0e4de",
            color: "#697570", fontSize: 11, fontWeight: 600,
          }}>
            <CameraIcon size={11} />
            {isLoading ? "Chargement…" : isError ? "Indisponible" : `${cameras?.length ?? 0} caméra(s)`}
          </span>
        </div>
      </div>

      {isError && (
        <div style={{ margin: "10px 16px", padding: "10px 13px", background: "#f8efdf", border: "1px solid #e8d5b8", borderRadius: 8, color: "#a5671f", fontSize: 12 }}>
          Impossible de charger les caméras — vérifiez <code>GET /api/v1/cameras</code>
        </div>
      )}

      {/* ── Carte Leaflet ─────────────────────────────────── */}
      <div ref={containerRef} style={{ height: 380, width: "100%" }} />

      {/* ── Légende ───────────────────────────────────────── */}
      <div style={{
        padding: "10px 18px",
        borderTop: "1px solid #e0e4de",
        background: "#f3f5f1",
        display: "flex", gap: 20, flexWrap: "wrap",
      }}>
        {[
          { color: "#6ea8fe", label: "Caméra active" },
          { color: "#a5671f", label: "1 alerte en cours" },
          { color: "#b94d45", label: "2+ alertes en cours" },
        ].map(({ color, label }) => (
          <span key={label} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#697570" }}>
            <span style={{ width: 10, height: 10, borderRadius: "50%", background: color, display: "inline-block" }} />
            {label}
          </span>
        ))}
      </div>
    </section>
  );
}
