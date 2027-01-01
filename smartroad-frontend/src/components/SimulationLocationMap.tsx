import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { SimulationVehicle } from "../api/simulation";
import type { SimulationCameraRequest } from "../types/domain";

interface Props {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  cameras: SimulationCameraRequest[];
  vehicles?: SimulationVehicle[];
  searchFocus?: { latitude: number; longitude: number } | null;
  onMapClick?: (latitude: number, longitude: number) => void;
}

function resolveCssToken(tokenName: string, fallback: string): string {
  if (typeof window === "undefined") {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(tokenName)
    .trim();
  return value || fallback;
}

export function SimulationLocationMap({ latitude, longitude, radiusMeters, cameras, vehicles, searchFocus, onMapClick }: Props) {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const vehiclesLayerRef = useRef<L.LayerGroup | null>(null);
  const clickRef = useRef(onMapClick);

  useEffect(() => { clickRef.current = onMapClick; }, [onMapClick]);

  useEffect(() => {
    if (!elementRef.current) return;
    const map = L.map(elementRef.current, { center: [latitude, longitude], zoom: 15 });
    map.attributionControl.setPrefix(false);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors", maxZoom: 19,
    }).addTo(map);
    const layers = L.layerGroup().addTo(map);
    const vehiclesLayer = L.layerGroup().addTo(map);
    map.on("click", (event: L.LeafletMouseEvent) => clickRef.current?.(event.latlng.lat, event.latlng.lng));
    mapRef.current = map;
    layersRef.current = layers;
    vehiclesLayerRef.current = vehiclesLayer;
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(elementRef.current);
    return () => {
      observer.disconnect();
      vehiclesLayer.clearLayers();
      layers.clearLayers();
      vehiclesLayerRef.current = null;
      layersRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;
    layers.clearLayers();
    const center: L.LatLngTuple = [latitude, longitude];
    const zoneColor = resolveCssToken("--primary", "oklch(0.811 0.166 85)");
    L.circle(center, { radius: radiusMeters, color: zoneColor, fillOpacity: 0.08 }).addTo(layers);
    const centerIcon = L.divIcon({ className: "simulation-center-marker", html: "<span></span>", iconSize: [28, 28], iconAnchor: [14, 14] });
    L.marker(center, { icon: centerIcon, title: "Centre du scénario", bubblingMouseEvents: true }).bindTooltip("Centre du scénario").addTo(layers);
    cameras.forEach((camera, index) => {
      const label = `Caméra ${index + 1}`;
      const icon = L.divIcon({
        className: "simulation-camera-marker",
        html: `<span>${index + 1}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      L.marker([camera.latitude, camera.longitude], { icon, title: label, bubblingMouseEvents: true }).bindTooltip(label).addTo(layers);
    });
  }, [latitude, longitude, radiusMeters, cameras]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const center: L.LatLngTuple = [latitude, longitude];
    if (searchFocus?.latitude === latitude && searchFocus.longitude === longitude) {
      map.flyTo(center, 15, { animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches });
    } else {
      map.panTo(center);
    }
  }, [latitude, longitude, searchFocus]);

  useEffect(() => {
    const vehiclesLayer = vehiclesLayerRef.current;
    if (!vehiclesLayer) return;
    vehiclesLayer.clearLayers();
    if (!vehicles || vehicles.length === 0) return;

    const vehicleColor = resolveCssToken("--destructive", "oklch(0.68 0.185 25)");

    for (const vehicle of vehicles) {
      const tooltip = vehicle.plate ? `${vehicle.id} · ${vehicle.plate}` : vehicle.id;
      L.circleMarker([vehicle.latitude, vehicle.longitude], {
        radius: 6,
        color: vehicleColor,
        fillColor: vehicleColor,
        fillOpacity: 0.95,
      })
        .bindTooltip(tooltip)
        .addTo(vehiclesLayer);
    }
  }, [vehicles]);

  return (
    <div
      ref={elementRef}
      className="simulation-map-canvas isolate relative z-0 w-full overflow-hidden border border-border bg-surface-subtle"
      aria-label={onMapClick ? "Carte de la zone, choisir un emplacement" : "Carte de la zone, configuration verrouillée"}
    />
  );
}
