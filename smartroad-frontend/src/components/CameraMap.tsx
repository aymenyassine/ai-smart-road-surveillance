import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIconUrl from "leaflet/dist/images/marker-icon.png";
import markerIcon2xUrl from "leaflet/dist/images/marker-icon-2x.png";
import markerShadowUrl from "leaflet/dist/images/marker-shadow.png";
import { Camera as CameraIcon, Car, MapPin } from "lucide-react";
import { fetchCameras } from "../api/cameras";
import {
  fetchSimulationStatus,
  fetchSimulationVehicles,
  type SimulationVehicle,
  type SimulationVehiclesResponse,
} from "../api/simulation";
import {
  SimulationState,
  type CameraResponse,
  type SimulationRunResponse,
} from "../types/domain";

const DEFAULT_MAP_CENTER: L.LatLngTuple = [33.5861, -7.6328];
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

function buildCameraPopupElement(camera: CameraResponse): HTMLElement {
  const container = document.createElement("div");
  container.className = "space-y-1 text-xs text-slate-700";

  const title = document.createElement("p");
  title.className = "font-semibold text-slate-900";
  title.textContent = camera.nom;
  container.appendChild(title);

  const idLine = document.createElement("p");
  idLine.textContent = `ID : ${camera.id}`;
  container.appendChild(idLine);

  const coordsLine = document.createElement("p");
  coordsLine.textContent = `Position : ${camera.latitude.toFixed(5)}, ${camera.longitude.toFixed(5)}`;
  container.appendChild(coordsLine);

  const opticsLine = document.createElement("p");
  opticsLine.textContent = `Hauteur ${camera.hauteur}m • Yaw ${camera.yaw}° • FOV ${camera.fov}°`;
  container.appendChild(opticsLine);

  const statusLine = document.createElement("p");
  statusLine.className = camera.active
    ? "font-medium text-emerald-700"
    : "font-medium text-slate-500";
  statusLine.textContent = camera.active ? "Statut : Active" : "Statut : Inactive";
  container.appendChild(statusLine);

  return container;
}

export function CameraMap() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const vehiclesLayerRef = useRef<L.LayerGroup | null>(null);

  const { data: cameras, isLoading, isError } = useQuery<CameraResponse[]>({
    queryKey: ["cameras"],
    queryFn: () => fetchCameras(true),
  });

  const simulationStatusQuery = useQuery<SimulationRunResponse>({
    queryKey: ["simulation-status"],
    queryFn: fetchSimulationStatus,
    refetchInterval: 5000,
    retry: false,
  });

  const isSimulationRunning =
    simulationStatusQuery.data?.etat === SimulationState.RUNNING;

  const vehiclesQuery = useQuery<SimulationVehiclesResponse>({
    queryKey: ["simulation-vehicles"],
    queryFn: fetchSimulationVehicles,
    enabled: isSimulationRunning,
    refetchInterval: isSimulationRunning ? 800 : false,
    retry: false,
  });

  const activeVehicles: SimulationVehicle[] = isSimulationRunning
    ? (vehiclesQuery.data?.vehicles ?? [])
    : [];

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const map = L.map(container, {
      center: DEFAULT_MAP_CENTER,
      zoom: DEFAULT_ZOOM,
    });

    L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    const vehiclesLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;
    vehiclesLayerRef.current = vehiclesLayer;

    return () => {
      vehiclesLayer.clearLayers();
      markersLayer.clearLayers();
      vehiclesLayerRef.current = null;
      markersLayerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const markersLayer = markersLayerRef.current;
    if (!markersLayer) {
      return;
    }

    markersLayer.clearLayers();
    if (!cameras || cameras.length === 0) {
      return;
    }

    for (const camera of cameras) {
      const marker = L.marker([camera.latitude, camera.longitude], {
        icon: CAMERA_MARKER_ICON,
        title: camera.nom,
      });
      marker.bindPopup(buildCameraPopupElement(camera));
      marker.addTo(markersLayer);
    }
  }, [cameras]);

  useEffect(() => {
    const vehiclesLayer = vehiclesLayerRef.current;
    if (!vehiclesLayer) {
      return;
    }

    vehiclesLayer.clearLayers();
    if (activeVehicles.length === 0) {
      return;
    }

    for (const vehicle of activeVehicles) {
      const tooltip = vehicle.plate ? `${vehicle.id} · ${vehicle.plate}` : vehicle.id;
      L.circleMarker([vehicle.latitude, vehicle.longitude], {
        radius: 6,
        color: "#dc2626",
        fillColor: "#ef4444",
        fillOpacity: 0.95,
      })
        .bindTooltip(tooltip)
        .addTo(vehiclesLayer);
    }
  }, [activeVehicles]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-rose-700" />
          <h2 className="text-sm font-semibold text-slate-800">
            Carte des caméras
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSimulationRunning && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
              <Car className="h-3.5 w-3.5" />
              {activeVehicles.length} véhicule(s) actif(s)
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
            <CameraIcon className="h-3.5 w-3.5" />
            {isLoading
              ? "Chargement..."
              : isError
                ? "Indisponible"
                : `${cameras?.length ?? 0} caméra(s) active(s)`}
          </span>
        </div>
      </div>

      {isError && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Impossible de charger les caméras depuis le backend (vérifier les
          droits et la disponibilité de <code>GET /api/v1/cameras</code>).
        </p>
      )}

      <div
        ref={containerRef}
        className="isolate relative z-0 h-80 w-full overflow-hidden rounded-lg border border-slate-200"
      />
    </section>
  );
}
