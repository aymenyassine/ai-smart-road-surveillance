import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Camera as CameraIcon, Car, LocateFixed, MapPin } from "lucide-react";
import { fetchCameras } from "../api/cameras";
import {
  fetchSimulationStatus,
  fetchSimulationVehicles,
  type SimulationVehicle,
  type SimulationVehiclesResponse,
} from "../api/simulation";
import { cn } from "../lib/cn";
import { formatCameraName } from "../lib/cameraName";
import { SimulationState, type CameraResponse, type SimulationRunResponse } from "../types/domain";
import { ErrorAlert } from "./ui/FeedbackStates";
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelDescription,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "./ui/Panel";
import { StatusBadge } from "./ui/StatusBadge";

const DEFAULT_MAP_CENTER: L.LatLngTuple = [33.5861, -7.6328];
const DEFAULT_ZOOM = 16;
const OSM_TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = "&copy; OpenStreetMap contributors";

const CAMERA_MARKER_ICON = L.divIcon({
  className: "sr-camera-marker",
  html: '<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="13" height="10" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></svg></span>',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
  popupAnchor: [0, -17],
});

function resolveDestructiveColor(): string {
  if (typeof window === "undefined") {
    return "oklch(0.68 0.185 25)";
  }
  const value = getComputedStyle(document.documentElement).getPropertyValue("--destructive").trim();
  return value || "oklch(0.68 0.185 25)";
}

function buildCameraPopupElement(camera: CameraResponse, expanded: boolean): HTMLElement {
  const container = document.createElement("div");
  container.className = "space-y-1 text-xs text-muted-foreground";

  const title = document.createElement("p");
  title.className = "font-semibold text-foreground";
  title.textContent = formatCameraName(camera.nom);
  container.appendChild(title);

  if (!expanded || !camera.nom.endsWith(camera.id)) {
    const idLine = document.createElement("p");
    idLine.className = "tabular-nums";
    idLine.textContent = `ID : ${camera.id}`;
    container.appendChild(idLine);
  }

  const coordsLine = document.createElement("p");
  coordsLine.className = "tabular-nums";
  coordsLine.textContent = `Position : ${camera.latitude.toFixed(5)}, ${camera.longitude.toFixed(5)}`;
  container.appendChild(coordsLine);

  const opticsLine = document.createElement("p");
  opticsLine.className = "tabular-nums";
  opticsLine.textContent = expanded
    ? `Hauteur ${camera.hauteur} m, orientation ${camera.yaw}°, champ ${camera.fov}°`
    : `Hauteur ${camera.hauteur}m • Yaw ${camera.yaw}° • FOV ${camera.fov}°`;
  container.appendChild(opticsLine);

  const statusLine = document.createElement("p");
  statusLine.className = camera.active
    ? "font-medium text-success"
    : "font-medium text-muted-foreground";
  statusLine.textContent = camera.active ? "Statut : Active" : "Statut : Inactive";
  container.appendChild(statusLine);

  return container;
}

interface CameraMapProps {
  expanded?: boolean;
  highlightedCamera?: string | null;
  onMapClick?: (latitude: number, longitude: number) => void;
  hint?: string;
}

export function CameraMap({
  onMapClick,
  hint,
  expanded = false,
  highlightedCamera,
}: CameraMapProps = {}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const cameraMarkers = useRef(new Map<string, L.Marker>());
  const vehiclesLayerRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  const {
    data: cameras,
    isLoading,
    isError,
  } = useQuery<CameraResponse[]>({
    queryKey: ["cameras"],
    queryFn: () => fetchCameras(true),
  });

  const simulationStatusQuery = useQuery<SimulationRunResponse>({
    queryKey: ["simulation-status"],
    queryFn: fetchSimulationStatus,
    refetchInterval: 5000,
    retry: false,
  });

  const isSimulationRunning = simulationStatusQuery.data?.etat === SimulationState.RUNNING;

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
      zoomControl: !expanded,
    });
    map.attributionControl.setPrefix(false);
    if (expanded) {
      L.control
        .zoom({
          position: "bottomleft",
          zoomInTitle: "Zoom avant",
          zoomOutTitle: "Zoom arrière",
        })
        .addTo(map);
      map.on("popupopen", ({ popup }) => {
        popup
          .getElement()
          ?.querySelector(".leaflet-popup-close-button")
          ?.setAttribute("aria-label", "Fermer la fiche de la caméra");
        // Recalculate the anchor when the sidebar or viewport changes width.
        map.on("resize", popup.update, popup);
      });
      map.on("popupclose", ({ popup }) => {
        map.off("resize", popup.update, popup);
      });
    }

    L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    const vehiclesLayer = L.layerGroup().addTo(map);
    map.on("click", (event: L.LeafletMouseEvent) => {
      onMapClickRef.current?.(event.latlng.lat, event.latlng.lng);
    });
    const resizeObserver = new ResizeObserver(() => map.invalidateSize());
    resizeObserver.observe(container);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;
    vehiclesLayerRef.current = vehiclesLayer;

    return () => {
      resizeObserver.disconnect();
      vehiclesLayer.clearLayers();
      markersLayer.clearLayers();
      vehiclesLayerRef.current = null;
      markersLayerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, [expanded]);

  useEffect(() => {
    const markersLayer = markersLayerRef.current;
    if (!markersLayer) {
      return;
    }

    markersLayer.clearLayers();
    cameraMarkers.current.clear();
    if (!cameras || cameras.length === 0) {
      return;
    }

    for (const camera of cameras) {
      const marker = L.marker([camera.latitude, camera.longitude], {
        icon: CAMERA_MARKER_ICON,
        title: formatCameraName(camera.nom),
      });
      marker.bindPopup(
        buildCameraPopupElement(camera, expanded),
        expanded
          ? {
              autoPanPaddingTopLeft: L.point(12, 12),
              // Leave the lower edge free for the zoom controls and attribution.
              autoPanPaddingBottomRight: L.point(12, 92),
              maxHeight: 168,
            }
          : undefined,
      );
      marker.addTo(markersLayer);
      if (expanded) cameraMarkers.current.set(camera.id, marker);
    }
  }, [cameras, expanded]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cameras?.length) return;
    const bounds = L.latLngBounds(
      cameras.map((camera) => L.latLng(camera.latitude, camera.longitude)),
    );
    map.invalidateSize();
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: DEFAULT_ZOOM });
  }, [cameras]);

  // Connect an alert to its location without panning or resetting the user's zoom.
  useEffect(() => {
    if (!expanded || !highlightedCamera) return;
    const marker = cameraMarkers.current.get(highlightedCamera);
    if (!marker) return;
    const icon = marker.getElement();
    marker.setZIndexOffset(1000);
    icon?.classList.add("is-highlighted");
    return () => {
      icon?.classList.remove("is-highlighted");
      marker.setZIndexOffset(0);
    };
  }, [cameras, expanded, highlightedCamera]);

  useEffect(() => {
    const vehiclesLayer = vehiclesLayerRef.current;
    if (!vehiclesLayer) {
      return;
    }

    vehiclesLayer.clearLayers();
    if (activeVehicles.length === 0) {
      return;
    }

    const vehicleColor = resolveDestructiveColor();

    for (const vehicle of activeVehicles) {
      const tooltip = vehicle.plate ? `${vehicle.id} · ${vehicle.plate}` : vehicle.id;
      L.circleMarker([vehicle.latitude, vehicle.longitude], {
        radius: 6,
        color: vehicleColor,
        fillColor: vehicleColor,
        fillOpacity: 0.9,
      })
        .bindTooltip(tooltip)
        .addTo(vehiclesLayer);
    }
  }, [activeVehicles, expanded]);

  function fitNetwork() {
    const map = mapRef.current;
    if (!map) return;
    if (cameras?.length) {
      const bounds = L.latLngBounds(
        cameras.map((camera) => L.latLng(camera.latitude, camera.longitude)),
      );
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: DEFAULT_ZOOM });
    } else {
      map.setView(DEFAULT_MAP_CENTER, DEFAULT_ZOOM);
    }
  }

  return (
    <Panel density="compact">
      {expanded ? (
        <PanelHeader className="network-map-header">
          <PanelTitle>Carte des caméras</PanelTitle>
          {!isError && !isLoading && (
            <span className="network-camera-count">
              <span className="sr-only">Nombre de caméras actives </span>
              {cameras?.length ?? 0}
            </span>
          )}
          <button
            type="button"
            className="map-fit-button"
            onClick={fitNetwork}
            aria-label="Recentrer la carte sur les caméras"
            title="Recentrer sur les caméras"
          >
            <LocateFixed size={17} aria-hidden="true" />
            <span>Recentrer</span>
          </button>
        </PanelHeader>
      ) : (
        <PanelHeader>
          <div className="flex items-center gap-2">
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <PanelTitle>Carte des caméras</PanelTitle>
          </div>
          <PanelDescription>Emplacements actifs et télémétrie véhicules simulés.</PanelDescription>
          <PanelAction className="flex-wrap">
            <button
              type="button"
              onClick={fitNetwork}
              className="map-fit-button"
              aria-label="Centrer la carte sur les caméras"
              title="Centrer sur les caméras"
            >
              <LocateFixed size={16} aria-hidden="true" />
            </button>
            {isSimulationRunning && (
              <StatusBadge tone="danger" dot>
                <Car className="size-3" aria-hidden="true" />
                {activeVehicles.length} véhicule(s)
              </StatusBadge>
            )}
            <StatusBadge tone={isError ? "warning" : "neutral"} dot>
              <CameraIcon className="size-3" aria-hidden="true" />
              {isLoading
                ? "Chargement..."
                : isError
                  ? "Indisponible"
                  : `${cameras?.length ?? 0} caméra(s)`}
            </StatusBadge>
          </PanelAction>
        </PanelHeader>
      )}

      <PanelBody className={expanded ? "p-0" : "space-y-3"}>
        {expanded && isLoading && (
          <p className="sr-only" role="status">
            Chargement des caméras…
          </p>
        )}
        {isError && (
          <ErrorAlert
            title="Caméras indisponibles"
            className={expanded ? "m-4" : undefined}
            message={
              expanded
                ? "Impossible de charger les caméras. Vérifiez votre connexion et réessayez."
                : "Impossible de charger les caméras. Vérifiez vos droits et réessayez."
            }
          />
        )}

        <div
          ref={containerRef}
          aria-label="Carte interactive des caméras de surveillance"
          className={cn(
            "isolate relative z-0 w-full overflow-hidden bg-surface-subtle",
            expanded ? "sr-expanded-map" : "h-80 rounded-lg border border-border lg:h-96",
            onMapClick && "cursor-crosshair",
          )}
        />
      </PanelBody>

      <PanelFooter className="text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
            Caméra active
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-destructive" aria-hidden="true" />
            Véhicule simulé
          </span>
        </div>
        {expanded && isSimulationRunning && (
          <span className="tabular-nums">
            {activeVehicles.length}{" "}
            {activeVehicles.length > 1 ? "véhicules simulés" : "véhicule simulé"}
          </span>
        )}
        {hint && <p className="text-pretty">{hint}</p>}
      </PanelFooter>
    </Panel>
  );
}
