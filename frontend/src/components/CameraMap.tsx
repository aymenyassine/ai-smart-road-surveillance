import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIconUrl from "leaflet/dist/images/marker-icon.png";
import markerIcon2xUrl from "leaflet/dist/images/marker-icon-2x.png";
import markerShadowUrl from "leaflet/dist/images/marker-shadow.png";
import { Camera as CameraIcon, MapPin } from "lucide-react";
import { fetchCameras } from "../api/cameras";
import type { CameraResponse } from "../types/domain";

const MAARIF_CENTER: L.LatLngTuple = [33.5861, -7.6328];
const DEFAULT_ZOOM = 16;
const OSM_TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = "&copy; OpenStreetMap contributors";

const CAMERA_MARKER_ICON = L.icon({
  iconUrl: markerIconUrl,
  iconRetinaUrl: markerIcon2xUrl,
  shadowUrl: markerShadowUrl,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function buildPopup(camera: CameraResponse): HTMLElement {
  const el = document.createElement("div");
  el.style.cssText = "font-size:12px;line-height:1.6;min-width:160px;";

  const title = document.createElement("div");
  title.style.cssText = "font-weight:600;font-size:13px;margin-bottom:4px;";
  title.textContent = camera.nom;
  el.appendChild(title);

  const rows: [string, string][] = [
    ["ID", camera.id],
    ["Position", `${camera.latitude.toFixed(5)}, ${camera.longitude.toFixed(5)}`],
    ["Optique", `H ${camera.hauteur}m · Yaw ${camera.yaw}° · FOV ${camera.fov}°`],
    ["Statut", camera.active ? "Active" : "Inactive"],
  ];

  for (const [label, value] of rows) {
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:6px;";
    row.innerHTML = `<span style="color:#6b7280;min-width:56px">${label}</span><span style="color:#111827;font-weight:500">${value}</span>`;
    el.appendChild(row);
  }
  return el;
}

export function CameraMap() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const { data: cameras, isLoading, isError } = useQuery<CameraResponse[]>({
    queryKey: ["cameras"],
    queryFn: () => fetchCameras(true),
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = L.map(container, { center: MAARIF_CENTER, zoom: DEFAULT_ZOOM });
    L.tileLayer(OSM_TILE_URL, { attribution: OSM_ATTRIBUTION, maxZoom: 19 }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = layer;

    return () => {
      layer.clearLayers();
      markersLayerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!cameras?.length) return;

    for (const cam of cameras) {
      const marker = L.marker([cam.latitude, cam.longitude], {
        icon: CAMERA_MARKER_ICON,
        title: cam.nom,
      });
      marker.bindPopup(buildPopup(cam));
      marker.addTo(layer);
    }
  }, [cameras]);

  const countLabel = isLoading
    ? "Chargement…"
    : isError
    ? "Indisponible"
    : `${cameras?.length ?? 0} caméra(s)`;

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">
          <MapPin size={15} />
          Carte des caméras — Maârif
        </div>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            fontSize: 11,
            fontWeight: 500,
            padding: "3px 10px",
            borderRadius: 20,
            background: "#f3f4f6",
            color: "#374151",
          }}
        >
          <CameraIcon size={12} />
          {countLabel}
        </span>
      </div>

      {isError && (
        <div className="card-body">
          <div className="msg msg-warn">
            Impossible de charger les caméras depuis <code>GET /api/v1/cameras</code>.
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        style={{
          height: 360,
          width: "100%",
          position: "relative",
          zIndex: 0,
        }}
      />
    </div>
  );
}
