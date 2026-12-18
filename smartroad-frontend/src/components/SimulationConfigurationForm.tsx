import { SimulationLocationMap } from "./SimulationLocationMap";
import type { SimulationVehicle } from "../api/simulation";
import { MAX_SIMULATION_VEHICLES, type SimulationCameraRequest } from "../types/domain";

interface Props {
  latitude: number; longitude: number; radiusMeters: number; vehicleCount: number;
  cameras: SimulationCameraRequest[]; vehicles?: SimulationVehicle[]; mapMode: "center" | "camera"; disabled: boolean;
  backendCamerasInZoneCount?: number;
  onLatitudeChange: (value: number) => void; onLongitudeChange: (value: number) => void;
  onRadiusChange: (value: number) => void; onVehicleCountChange: (value: number) => void;
  onCamerasChange: (value: SimulationCameraRequest[]) => void;
  onMapModeChange: (value: "center" | "camera") => void;
  onLoadBackendCameras?: () => void;
}

export function SimulationConfigurationForm(props: Props) {
  const moveCenter = (nextLatitude: number, nextLongitude: number) => {
    const latitudeDelta = nextLatitude - props.latitude;
    const longitudeDelta = nextLongitude - props.longitude;
    props.onLatitudeChange(nextLatitude);
    props.onLongitudeChange(nextLongitude);
    props.onCamerasChange(props.cameras.map((camera) => ({ ...camera,
      latitude: camera.latitude + latitudeDelta, longitude: camera.longitude + longitudeDelta })));
  };
  const handleMapClick = (latitude: number, longitude: number) => {
    if (props.mapMode === "center") moveCenter(latitude, longitude);
    else if (props.cameras.length < 8) props.onCamerasChange([...props.cameras, {
      id: `camera-${crypto.randomUUID()}`, latitude, longitude, height: 1.75, yaw: 0, pitch: -15, fov: 44,
    }]);
  };
  const updateCamera = (index: number, field: keyof SimulationCameraRequest, value: number) => {
    props.onCamerasChange(props.cameras.map((camera, itemIndex) =>
      itemIndex === index ? { ...camera, [field]: value } : camera));
  };

  return <div className="space-y-4 text-xs">
    <SimulationLocationMap latitude={props.latitude} longitude={props.longitude}
      radiusMeters={props.radiusMeters} cameras={props.cameras} vehicles={props.vehicles} onMapClick={handleMapClick} />
    <p className="text-slate-500">Carte © OpenStreetMap contributors. Clique pour choisir le centre ou ajouter une caméra.</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label>Latitude<input type="number" min={-85} max={85} step="any" disabled={props.disabled} value={props.latitude} onChange={(event) => props.onLatitudeChange(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
      <label>Longitude<input type="number" min={-180} max={180} step="any" disabled={props.disabled} value={props.longitude} onChange={(event) => props.onLongitudeChange(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
      <label>Rayon (250–1500 m)<input type="number" min={250} max={1500} step={50} disabled={props.disabled} value={props.radiusMeters} onChange={(event) => props.onRadiusChange(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
      <label>Véhicules (1–{MAX_SIMULATION_VEHICLES})<input type="number" min={1} max={MAX_SIMULATION_VEHICLES} step={1} disabled={props.disabled} value={props.vehicleCount} onChange={(event) => props.onVehicleCountChange(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
    </div>
    <p className="text-sm text-slate-600">Les départs et destinations restent aléatoires. Chaque trajet passe par le segment routier d’une caméra configurée; l’affectation tourne entre les caméras, et chacune reçoit au moins un trajet si leur nombre ne dépasse pas celui des véhicules.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={props.disabled} onClick={() => props.onMapModeChange("center")} className={`rounded px-3 py-2 ${props.mapMode === "center" ? "bg-rose-800 text-white" : "border"}`}>Choisir le centre</button>
      <button type="button" disabled={props.disabled || props.cameras.length >= 8} onClick={() => props.onMapModeChange("camera")} className={`rounded px-3 py-2 ${props.mapMode === "camera" ? "bg-rose-800 text-white" : "border"}`}>Ajouter caméra ({props.cameras.length}/8)</button>
      {props.onLoadBackendCameras && (
        <button
          type="button"
          disabled={props.disabled}
          onClick={props.onLoadBackendCameras}
          className="rounded border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          Charger caméras de la zone ({props.backendCamerasInZoneCount ?? 0})
        </button>
      )}
    </div>
    {props.cameras.map((camera, index) => <div key={camera.id} className="grid grid-cols-2 gap-2 rounded border p-2 sm:grid-cols-8">
      <strong>{camera.id}</strong>
      <label>Lat. <input type="number" step="any" disabled={props.disabled} value={camera.latitude} onChange={(event) => updateCamera(index, "latitude", Number(event.target.value))} className="w-full border p-1" /></label>
      <label>Lon. <input type="number" step="any" disabled={props.disabled} value={camera.longitude} onChange={(event) => updateCamera(index, "longitude", Number(event.target.value))} className="w-full border p-1" /></label>
      <label>H. <input type="number" min={0.1} max={100} step="any" disabled={props.disabled} value={camera.height} onChange={(event) => updateCamera(index, "height", Number(event.target.value))} className="w-full border p-1" /></label>
      <label>Yaw <input type="number" min={-360} max={360} disabled={props.disabled} value={camera.yaw} onChange={(event) => updateCamera(index, "yaw", Number(event.target.value))} className="w-full border p-1" /></label>
      <label>Pitch <input type="number" min={-90} max={90} disabled={props.disabled} value={camera.pitch} onChange={(event) => updateCamera(index, "pitch", Number(event.target.value))} className="w-full border p-1" /></label>
      <label>FOV <input type="number" min={10} max={179} disabled={props.disabled} value={camera.fov} onChange={(event) => updateCamera(index, "fov", Number(event.target.value))} className="w-full border p-1" /></label>
      <button type="button" disabled={props.disabled || props.cameras.length <= 1} onClick={() => props.onCamerasChange(props.cameras.filter((_, itemIndex) => itemIndex !== index))} className="text-rose-700">Retirer</button>
    </div>)}
  </div>;
}
