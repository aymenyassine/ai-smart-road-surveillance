import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";
import { fetchCameras } from "../api/cameras";
import {
  fetchSimulationRuns,
  fetchSimulationStatus,
  fetchSimulationVehicles,
  pauseSimulation,
  startSimulation,
  stopSimulation,
  type SimulationVehiclesResponse,
} from "../api/simulation";
import { extractApiErrorMessage, formatDateTime } from "../lib/formatters";
import {
  SIMULATION_STATE_LABELS,
  SIMULATION_STATE_STYLES,
} from "../lib/labels";
import {
  MAX_SIMULATION_VEHICLES,
  SimulationState,
  type CameraResponse,
  type PageResponse,
  type SimulationCameraRequest,
  type SimulationRunResponse,
} from "../types/domain";
import { SimulationConfigurationForm } from "./SimulationConfigurationForm";

const RUNS_PAGE_SIZE = 10;
const MAX_SIMULATION_CAMERAS = 8;
const DEFAULT_LATITUDE = 33.585956;
const DEFAULT_LONGITUDE = -7.6356758;
const DEFAULT_FALLBACK_CAMERA: SimulationCameraRequest = {
  id: "cam-1",
  latitude: 33.5861,
  longitude: -7.6328,
  height: 1.75,
  yaw: 0,
  pitch: -15,
  fov: 44,
};

function isInsideRadius(
  latA: number,
  lonA: number,
  latB: number,
  lonB: number,
  radiusMeters: number,
): boolean {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const latitudeDelta = toRadians(latA - latB);
  const longitudeDelta = toRadians(lonA - lonB);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(latB)) *
      Math.cos(toRadians(latA)) *
      Math.sin(longitudeDelta / 2) ** 2;
  const distanceMeters =
    6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  return distanceMeters <= radiusMeters;
}

function toSimulationCamera(camera: CameraResponse): SimulationCameraRequest {
  return {
    id: camera.id,
    latitude: camera.latitude,
    longitude: camera.longitude,
    height: camera.hauteur,
    yaw: camera.yaw,
    pitch: camera.pitch,
    fov: camera.fov,
  };
}

export function SimulationPanel() {
  const queryClient = useQueryClient();
  const [latitude, setLatitude] = useState(DEFAULT_LATITUDE);
  const [longitude, setLongitude] = useState(DEFAULT_LONGITUDE);
  const [radiusMeters, setRadiusMeters] = useState(500);
  const [vehicleCount, setVehicleCount] = useState(5);
  const [cameras, setCameras] = useState<SimulationCameraRequest[]>([
    DEFAULT_FALLBACK_CAMERA,
  ]);
  const [hasInitializedCameras, setHasInitializedCameras] = useState(false);
  const [mapMode, setMapMode] = useState<"center" | "camera">("center");
  const [page, setPage] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  const statusQuery = useQuery<SimulationRunResponse>({
    queryKey: ["simulation-status"],
    queryFn: fetchSimulationStatus,
  });

  const backendCamerasQuery = useQuery<CameraResponse[]>({
    queryKey: ["simulation-backend-cameras"],
    queryFn: () => fetchCameras(true),
  });

  const backendCamerasInZone = (backendCamerasQuery.data ?? [])
    .filter((camera) =>
      isInsideRadius(
        camera.latitude,
        camera.longitude,
        latitude,
        longitude,
        radiusMeters,
      ),
    )
    .slice(0, MAX_SIMULATION_CAMERAS)
    .map(toSimulationCamera);

  useEffect(() => {
    if (hasInitializedCameras || !backendCamerasQuery.data) {
      return;
    }
    setHasInitializedCameras(true);
    if (backendCamerasInZone.length > 0) {
      setCameras(backendCamerasInZone);
    }
  }, [hasInitializedCameras, backendCamerasQuery.data, backendCamerasInZone]);

  const loadBackendCamerasInZone = () => {
    setActionError(null);
    if (backendCamerasInZone.length === 0) {
      setActionError(
        "Aucune caméra active enregistrée dans le backend pour cette zone.",
      );
      return;
    }
    setCameras(backendCamerasInZone);
  };

  const isRunning = statusQuery.data?.etat === SimulationState.RUNNING;

  const vehiclesQuery = useQuery<SimulationVehiclesResponse>({
    queryKey: ["simulation-vehicles"],
    queryFn: fetchSimulationVehicles,
    enabled: isRunning,
    refetchInterval: isRunning ? 800 : false,
    retry: false,
  });

  const activeVehicles = isRunning ? (vehiclesQuery.data?.vehicles ?? []) : [];

  const runsQuery = useQuery<PageResponse<SimulationRunResponse>>({
    queryKey: ["simulation-runs", page],
    queryFn: () => fetchSimulationRuns({ page, size: RUNS_PAGE_SIZE }),
  });

  const invalidateSimulation = () => {
    setActionError(null);
    void queryClient.invalidateQueries({ queryKey: ["simulation-status"] });
    void queryClient.invalidateQueries({ queryKey: ["simulation-runs"] });
    void queryClient.invalidateQueries({ queryKey: ["simulation-vehicles"] });
    void queryClient.invalidateQueries({
      queryKey: ["simulation-backend-cameras"],
    });
    void queryClient.invalidateQueries({ queryKey: ["cameras"] });
  };

  const handleMutationError = (err: unknown, fallback: string) => {
    setActionError(extractApiErrorMessage(err, fallback));
  };

  const startMutation = useMutation({
    mutationFn: () => startSimulation({ latitude, longitude, radiusMeters, vehicleCount, cameras }),
    onSuccess: invalidateSimulation,
    onError: (err: unknown) =>
      handleMutationError(err, "Impossible de démarrer la simulation."),
  });

  const pauseMutation = useMutation({
    mutationFn: pauseSimulation,
    onSuccess: invalidateSimulation,
    onError: (err: unknown) =>
      handleMutationError(err, "Impossible de mettre la simulation en pause."),
  });

  const stopMutation = useMutation({
    mutationFn: stopSimulation,
    onSuccess: invalidateSimulation,
    onError: (err: unknown) =>
      handleMutationError(err, "Impossible d'arrêter la simulation."),
  });

  const restartMutation = useMutation({
    mutationFn: async () => {
      await stopSimulation();
      return startSimulation({
        latitude,
        longitude,
        radiusMeters,
        vehicleCount,
        cameras,
      });
    },
    onSuccess: invalidateSimulation,
    onError: (err: unknown) => {
      void queryClient.invalidateQueries({ queryKey: ["simulation-status"] });
      void queryClient.invalidateQueries({ queryKey: ["simulation-runs"] });
      handleMutationError(err, "Impossible de relancer la simulation.");
    },
  });

  const currentRun = statusQuery.data;
  const currentState = currentRun?.etat ?? SimulationState.STOPPED;
  const isBusy =
    startMutation.isPending ||
    pauseMutation.isPending ||
    stopMutation.isPending ||
    restartMutation.isPending;

  const cameraInsideRadius = (camera: SimulationCameraRequest): boolean =>
    isInsideRadius(
      camera.latitude,
      camera.longitude,
      latitude,
      longitude,
      radiusMeters,
    );
  const validConfiguration = Number.isFinite(latitude) && Number.isFinite(longitude) &&
    latitude >= -85 && latitude <= 85 && longitude >= -180 && longitude <= 180 &&
    radiusMeters >= 250 && radiusMeters <= 1500 && Number.isInteger(vehicleCount) &&
    vehicleCount >= 1 && vehicleCount <= MAX_SIMULATION_VEHICLES && cameras.length >= 1 && cameras.length <= 8 &&
    new Set(cameras.map((camera) => camera.id)).size === cameras.length &&
    cameras.every((camera) => /^[A-Za-z0-9_-]{1,64}$/.test(camera.id) && cameraInsideRadius(camera) &&
      camera.latitude >= -85 && camera.latitude <= 85 && camera.longitude >= -180 && camera.longitude <= 180 &&
      camera.height >= 0.1 && camera.height <= 100 && camera.yaw >= -360 && camera.yaw <= 360 &&
      camera.pitch >= -90 && camera.pitch <= 90 && camera.fov >= 10 && camera.fov <= 179);
  const canStart = currentState === SimulationState.STOPPED && validConfiguration;
  const canPause = currentState === SimulationState.RUNNING;
  const canStop =
    currentState === SimulationState.RUNNING ||
    currentState === SimulationState.PAUSED;
  const canRestart = canStop && validConfiguration;
  const isSumoFinished = isRunning && Boolean(vehiclesQuery.data?.finished);

  const runsPage = runsQuery.data;
  const runs = runsPage?.content ?? [];

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-rose-700" />
            <h2 className="text-sm font-semibold text-slate-800">
              Pilotage de la simulation
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isRunning && (
              <span
                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  isSumoFinished
                    ? "bg-amber-50 text-amber-800"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {isSumoFinished
                  ? "Trajets SUMO terminés"
                  : `${activeVehicles.length} véhicule(s) actif(s)`}
              </span>
            )}
            <span
              className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${SIMULATION_STATE_STYLES[currentState]}`}
            >
              {SIMULATION_STATE_LABELS[currentState]}
            </span>
          </div>
        </div>

        {statusQuery.isError && (
          <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            Impossible de récupérer l&apos;état de la simulation (
            <code>GET /api/v1/simulation/status</code>).
          </p>
        )}

        {actionError && (
          <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {actionError}
          </p>
        )}
        {!validConfiguration && currentState === SimulationState.STOPPED && (
          <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Vérifie les limites du rayon, du nombre de véhicules et des caméras. Chaque caméra doit rester dans le cercle de simulation.
          </p>
        )}

        <div className="mb-4 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
          <div>
            <p className="text-slate-500">
              {currentState === SimulationState.RUNNING || currentState === SimulationState.PAUSED
                ? "Scénario actif"
                : "Dernier scénario enregistré"}
            </p>
            <p className="mt-0.5 font-semibold text-slate-900">
              {currentRun?.scenario ?? "Aucun"}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Démarré le</p>
            <p className="mt-0.5 font-medium text-slate-900">
              {formatDateTime(currentRun?.startedAt ?? null)}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Arrêté le</p>
            <p className="mt-0.5 font-medium text-slate-900">
              {formatDateTime(currentRun?.stoppedAt ?? null)}
            </p>
          </div>
        </div>

        <SimulationConfigurationForm latitude={latitude} longitude={longitude} radiusMeters={radiusMeters}
          vehicleCount={vehicleCount} cameras={cameras} vehicles={activeVehicles} mapMode={mapMode}
          disabled={currentState !== SimulationState.STOPPED || isBusy}
          backendCamerasInZoneCount={backendCamerasInZone.length}
          onLatitudeChange={setLatitude} onLongitudeChange={setLongitude} onRadiusChange={setRadiusMeters}
          onVehicleCountChange={setVehicleCount} onCamerasChange={setCameras} onMapModeChange={setMapMode}
          onLoadBackendCameras={loadBackendCamerasInZone} />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canStart || isBusy}
              onClick={() => startMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              Démarrer
            </button>
            <button
              type="button"
              disabled={!canPause || isBusy}
              onClick={() => pauseMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-40"
            >
              <Pause className="h-3.5 w-3.5" />
              Mettre en pause
            </button>
            <button
              type="button"
              disabled={!canRestart || isBusy}
              onClick={() => restartMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 font-medium text-sky-900 hover:bg-sky-100 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Relancer
            </button>
            <button
              type="button"
              disabled={!canStop || isBusy}
              onClick={() => stopMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 font-medium text-white hover:bg-rose-800 disabled:opacity-40"
            >
              <Square className="h-3.5 w-3.5" />
              Arrêter
            </button>
          </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-semibold text-slate-800">
          Historique des runs ({runsPage?.totalElements ?? 0})
        </h3>

        {runsQuery.isError && (
          <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            Impossible de charger les runs de simulation (
            <code>GET /api/v1/simulation/runs</code>).
          </p>
        )}

        {runsQuery.isLoading ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Chargement des runs...
          </p>
        ) : runs.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Aucun run de simulation enregistré.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">ID</th>
                    <th className="py-2 pr-3 font-medium">Scénario</th>
                    <th className="py-2 pr-3 font-medium">État</th>
                    <th className="py-2 pr-3 font-medium">Démarré le</th>
                    <th className="py-2 font-medium">Arrêté le</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {runs.map((run) => (
                    <tr
                      key={run.id ?? `${run.scenario}-${run.startedAt}`}
                      className="text-slate-700"
                    >
                      <td className="py-2.5 pr-3 font-mono text-slate-500">
                        #{run.id ?? "—"}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {run.scenario ?? "—"}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${SIMULATION_STATE_STYLES[run.etat]}`}
                        >
                          {SIMULATION_STATE_LABELS[run.etat]}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-slate-500">
                        {formatDateTime(run.startedAt)}
                      </td>
                      <td className="py-2.5 whitespace-nowrap text-slate-500">
                        {formatDateTime(run.stoppedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {runsPage && runsPage.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                <span>
                  Page {runsPage.page + 1} sur {runsPage.totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={runsPage.first}
                    onClick={() =>
                      setPage((current) => Math.max(0, current - 1))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Précédent
                  </button>
                  <button
                    type="button"
                    disabled={runsPage.last}
                    onClick={() => setPage((current) => current + 1)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Suivant
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
