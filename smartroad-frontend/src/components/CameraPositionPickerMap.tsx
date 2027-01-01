import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIconUrl from "leaflet/dist/images/marker-icon.png";
import markerIcon2xUrl from "leaflet/dist/images/marker-icon-2x.png";
import markerShadowUrl from "leaflet/dist/images/marker-shadow.png";
import { LocationSearch } from "./LocationSearch";

const PICKER_ICON = L.icon({
  iconUrl: markerIconUrl,
  iconRetinaUrl: markerIcon2xUrl,
  shadowUrl: markerShadowUrl,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

interface Props {
  latitude: number;
  longitude: number;
  onSelect: (latitude: number, longitude: number) => void;
}

/** Interactive Leaflet map used inside the camera form to pick or adjust coordinates. */
export function CameraPositionPickerMap({ latitude, longitude, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  const [searchFocus, setSearchFocus] = useState<{ latitude: number; longitude: number } | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const valid = Number.isFinite(latitude) && Number.isFinite(longitude);
    const initial: L.LatLngTuple = valid ? [latitude, longitude] : [33.5861, -7.6328];
    const map = L.map(container, { center: initial, zoom: 16 });
    map.attributionControl.setPrefix(false);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker(initial, { icon: PICKER_ICON }).addTo(map);
    map.on("click", (event: L.LeafletMouseEvent) => {
      onSelectRef.current(event.latlng.lat, event.latlng.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      markerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

    const position: L.LatLngTuple = [latitude, longitude];
    marker.setLatLng(position);
    if (searchFocus?.latitude === latitude && searchFocus.longitude === longitude) {
      map.flyTo(position, 16, { animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches });
    } else {
      map.panTo(position);
    }
  }, [latitude, longitude, searchFocus]);

  return (
    <div className="space-y-3">
      <LocationSearch onSelect={(lat, lng) => {
        // The camera form stores coordinates to six decimal places.
        setSearchFocus({ latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) });
        onSelectRef.current(lat, lng);
      }} />
      <div
        ref={containerRef}
        className="isolate relative z-0 h-48 w-full cursor-crosshair overflow-hidden rounded-lg border border-border bg-surface-subtle"
        aria-label="Carte de sélection de la position de la caméra"
      />
    </div>
  );
}
