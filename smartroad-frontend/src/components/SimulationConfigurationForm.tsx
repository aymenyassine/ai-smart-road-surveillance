import { useState } from "react";
import type { SimulationVehicle } from "../api/simulation";
import { MAX_SIMULATION_VEHICLES, type SimulationCameraRequest } from "../types/domain";
import { SimulationLocationMap } from "./SimulationLocationMap";
import { LocationSearch } from "./LocationSearch";
import { Button } from "./ui/Button";
import { FormField, Input } from "./ui/FormField";

interface Props {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  vehicleCount: number;
  cameras: SimulationCameraRequest[];
  vehicles?: SimulationVehicle[];
  mapMode: "center" | "camera";
  disabled: boolean;
  backendCamerasInZoneCount?: number;
  onLatitudeChange: (value: number) => void;
  onLongitudeChange: (value: number) => void;
  onRadiusChange: (value: number) => void;
  onVehicleCountChange: (value: number) => void;
  onCamerasChange: (value: SimulationCameraRequest[]) => void;
  onMapModeChange: (value: "center" | "camera") => void;
  onLoadBackendCameras?: () => void;
}

export function SimulationConfigurationForm(props: Props) {
  const [searchFocus, setSearchFocus] = useState<{ latitude: number; longitude: number } | null>(null);
  const moveCenter = (nextLatitude: number, nextLongitude: number) => {
    props.onLatitudeChange(nextLatitude);
    props.onLongitudeChange(nextLongitude);
  };

  const handleMapClick = (latitude: number, longitude: number) => {
    if (props.disabled) return;
    if (props.mapMode === "center") {
      moveCenter(latitude, longitude);
    } else if (props.cameras.length < 8) {
      props.onCamerasChange([
        ...props.cameras,
        {
          id: `camera-${crypto.randomUUID()}`,
          latitude,
          longitude,
          height: 1.75,
          yaw: 0,
          pitch: -15,
          fov: 44,
        },
      ]);
    }
  };

  const updateCamera = (
    index: number,
    field: keyof SimulationCameraRequest,
    value: number,
  ) => {
    props.onCamerasChange(
      props.cameras.map((camera, itemIndex) =>
        itemIndex === index ? { ...camera, [field]: value } : camera,
      ),
    );
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="simulation-editor">
        <section className="simulation-zone min-w-0" aria-labelledby="simulation-zone-title">
          <h3 id="simulation-zone-title" className="text-base font-semibold">Zone de circulation</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={props.mapMode === "center" ? "primary" : "secondary"}
              disabled={props.disabled}
              onClick={() => props.onMapModeChange("center")}
            >
              Choisir le centre
            </Button>
            <Button
              type="button"
              size="sm"
              variant={props.mapMode === "camera" ? "primary" : "secondary"}
              disabled={props.disabled || props.cameras.length >= 8}
              onClick={() => props.onMapModeChange("camera")}
              className="tabular-nums"
            >
              Ajouter caméra ({props.cameras.length}/8)
            </Button>
            {props.onLoadBackendCameras && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={props.disabled}
                onClick={props.onLoadBackendCameras}
                className="tabular-nums"
              >
                Charger caméras de la zone ({props.backendCamerasInZoneCount ?? 0})
              </Button>
            )}
          </div>

          <LocationSearch
            disabled={props.disabled}
            onSelect={(latitude, longitude) => {
              if (props.disabled) return;
              props.onMapModeChange("center");
              setSearchFocus({ latitude, longitude });
              moveCenter(latitude, longitude);
            }}
          />
          <SimulationLocationMap
            latitude={props.latitude}
            longitude={props.longitude}
            radiusMeters={props.radiusMeters}
            cameras={props.cameras}
            vehicles={props.vehicles}
            searchFocus={searchFocus}
            onMapClick={props.disabled ? undefined : handleMapClick}
          />
          <p className="text-sm text-muted-foreground" role="status">
            {props.disabled
              ? "Configuration verrouillée pendant la simulation."
              : props.mapMode === "center"
                ? "Mode centre · Cliquez sur la carte pour déplacer le centre."
                : "Mode caméra · Cliquez sur la carte pour ajouter une caméra."}
          </p>
        </section>
        <section className="simulation-settings min-w-0 space-y-4" aria-labelledby="simulation-settings-title">
          <h3 id="simulation-settings-title" className="text-base font-semibold">Paramètres du scénario</h3>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
            <FormField label="Latitude">
              <Input
                type="number"
                min={-85}
                max={85}
                step="any"
                disabled={props.disabled}
                value={props.latitude}
                onChange={(event) => props.onLatitudeChange(Number(event.target.value))}
                className="tabular-nums"
              />
            </FormField>
            <FormField label="Longitude">
              <Input
                type="number"
                min={-180}
                max={180}
                step="any"
                disabled={props.disabled}
                value={props.longitude}
                onChange={(event) => props.onLongitudeChange(Number(event.target.value))}
                className="tabular-nums"
              />
            </FormField>
            <FormField label="Rayon (250–1500 m)">
              <Input
                type="number"
                min={250}
                max={1500}
                step={50}
                disabled={props.disabled}
                value={props.radiusMeters}
                onChange={(event) => props.onRadiusChange(Number(event.target.value))}
                className="tabular-nums"
              />
            </FormField>
            <FormField label={`Véhicules (1–${MAX_SIMULATION_VEHICLES})`}>
              <Input
                type="number"
                min={1}
                max={MAX_SIMULATION_VEHICLES}
                step={1}
                disabled={props.disabled}
                value={props.vehicleCount}
                onChange={(event) => props.onVehicleCountChange(Number(event.target.value))}
                className="tabular-nums"
              />
            </FormField>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground text-pretty">
            Les départs et destinations restent aléatoires. Chaque trajet passe par le segment routier d’une caméra configurée; l’affectation tourne entre les caméras, et chacune reçoit au moins un trajet si leur nombre ne dépasse pas celui des véhicules.
          </p>
          <h3 className="border-t border-border pt-4 text-base font-semibold">
          Caméras configurées <span className="text-sm font-normal text-muted-foreground">· {props.cameras.length}</span>
        </h3>
        {props.cameras.length === 0 && (
          <p
            role="status"
            className="rounded-lg border border-warning/35 bg-warning-surface px-3.5 py-2.5 text-xs text-warning-foreground text-pretty"
          >
            Aucune caméra sélectionnée. Cliquez sur « Ajouter caméra » puis sur la carte pour en placer dans votre zone, ou utilisez « Charger caméras de la zone » s&apos;il en existe.
          </p>
        )}

        {props.cameras.length > 0 && (
          <div className="space-y-2.5">
            {props.cameras.map((camera, index) => (
              <div
                key={camera.id}
                className="simulation-camera-details"
              >
                <details>
                  <summary>Caméra {index + 1}</summary>
                  <div className="simulation-camera-fields">
                      <FormField label="Latitude">
                        <Input
                          type="number"
                          step="any"
                          disabled={props.disabled}
                          value={camera.latitude}
                          onChange={(event) =>
                            updateCamera(index, "latitude", Number(event.target.value))
                          }
                          className="min-h-8 px-2 py-1 text-xs tabular-nums"
                        />
                      </FormField>
                      <FormField label="Longitude">
                        <Input
                          type="number"
                          step="any"
                          disabled={props.disabled}
                          value={camera.longitude}
                          onChange={(event) =>
                            updateCamera(index, "longitude", Number(event.target.value))
                          }
                          className="min-h-8 px-2 py-1 text-xs tabular-nums"
                        />
                      </FormField>
                      <FormField label="Hauteur (m)">
                        <Input
                          type="number"
                          min={0.1}
                          max={100}
                          step="any"
                          disabled={props.disabled}
                          value={camera.height}
                          onChange={(event) =>
                            updateCamera(index, "height", Number(event.target.value))
                          }
                          className="min-h-8 px-2 py-1 text-xs tabular-nums"
                        />
                      </FormField>
                      <FormField label="Orientation (°)">
                        <Input
                          type="number"
                          min={-360}
                          max={360}
                          disabled={props.disabled}
                          value={camera.yaw}
                          onChange={(event) =>
                            updateCamera(index, "yaw", Number(event.target.value))
                          }
                          className="min-h-8 px-2 py-1 text-xs tabular-nums"
                        />
                      </FormField>
                      <FormField label="Inclinaison (°)">
                        <Input
                          type="number"
                          min={-90}
                          max={90}
                          disabled={props.disabled}
                          value={camera.pitch}
                          onChange={(event) =>
                            updateCamera(index, "pitch", Number(event.target.value))
                          }
                          className="min-h-8 px-2 py-1 text-xs tabular-nums"
                        />
                      </FormField>
                      <FormField label="Champ de vision (°)">
                        <Input
                          type="number"
                          min={10}
                          max={179}
                          disabled={props.disabled}
                          value={camera.fov}
                          onChange={(event) =>
                            updateCamera(index, "fov", Number(event.target.value))
                          }
                          className="min-h-8 px-2 py-1 text-xs tabular-nums"
                        />
                      </FormField>
                      <div className="col-span-full flex justify-end">
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={props.disabled}
                          onClick={() =>
                            props.onCamerasChange(
                              props.cameras.filter((_, itemIndex) => itemIndex !== index),
                            )
                          }
                        >
                          Retirer
                        </Button>
                      </div>
                  </div>
                </details>
              </div>
            ))}
          </div>
        )}
        </section>
      </div>
    </div>
  );
}
