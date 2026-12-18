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
  onMapClick: (latitude: number, longitude: number) => void;
}

export function SimulationLocationMap({ latitude, longitude, radiusMeters, cameras, vehicles, onMapClick }: Props) {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const vehiclesLayerRef = useRef<L.LayerGroup | null>(null);
  const clickRef = useRef(onMapClick);

  useEffect(() => { clickRef.current = onMapClick; }, [onMapClick]);

  useEffect(() => {
    if (!elementRef.current) return;
    const map = L.map(elementRef.current, { center: [latitude, longitude], zoom: 15 });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors", maxZoom: 19,
    }).addTo(map);
    const layers = L.layerGroup().addTo(map);
    const vehiclesLayer = L.layerGroup().addTo(map);
    map.on("click", (event: L.LeafletMouseEvent) => clickRef.current(event.latlng.lat, event.latlng.lng));
    mapRef.current = map;
    layersRef.current = layers;
    vehiclesLayerRef.current = vehiclesLayer;
    return () => {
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
    L.circle(center, { radius: radiusMeters, color: "#be123c", fillOpacity: 0.08 }).addTo(layers);
    L.marker(center).bindTooltip("Centre du scénario").addTo(layers);
    for (const camera of cameras) {
      L.marker([camera.latitude, camera.longitude]).bindTooltip(`Caméra ${camera.id}`).addTo(layers);
    }
    map.panTo(center);
  }, [latitude, longitude, radiusMeters, cameras]);

  useEffect(() => {
    const vehiclesLayer = vehiclesLayerRef.current;
    if (!vehiclesLayer) return;
    vehiclesLayer.clearLayers();
    if (!vehicles || vehicles.length === 0) return;

    for (const vehicle of vehicles) {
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
  }, [vehicles]);

  return <div ref={elementRef} className="isolate relative z-0 h-80 w-full overflow-hidden rounded-lg border border-slate-200" aria-label="Carte OpenStreetMap; cliquer pour choisir un emplacement" />;
}
