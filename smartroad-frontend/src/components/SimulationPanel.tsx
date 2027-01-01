import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  History,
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
import { SIMULATION_STATE_LABELS } from "../lib/labels";
import {
  MAX_SIMULATION_VEHICLES,
  SimulationState,
  type CameraResponse,
  type PageResponse,
  type SimulationCameraRequest,
  type SimulationRunResponse,
} from "../types/domain";
import { SimulationConfigurationForm } from "./SimulationConfigurationForm";
import { Button } from "./ui/Button";
import { EmptyState, ErrorAlert, TableSkeleton } from "./ui/FeedbackStates";
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "./ui/Panel";
import { StatusBadge, type StatusBadgeTone } from "./ui/StatusBadge";

const RUNS_PAGE_SIZE = 10;
const MAX_SIMULATION_CAMERAS = 8;
const DEFAULT_LATITUDE = 33.585956;
const DEFAULT_LONGITUDE = -7.6356758;

const SIMULATION_STATE_TONES: Record<SimulationState, StatusBadgeTone> = {
  [SimulationState.RUNNING]: "success",
  [SimulationState.PAUSED]: "warning",
  [SimulationState.STOPPED]: "neutral",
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
  const [cameras, setCameras] = useState<SimulationCameraRequest[]>([]);
  const [mapMode, setMapMode] = useState<"center" | "camera">("center");
  const [page, setPage] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  const statusQuery = useQuery<SimulationRunResponse>({
    queryKey: ["simulation-status"],
    queryFn: fetchSimulationStatus,
    refetchOnMount: "always",
    refetchInterval: 5_000,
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
    setCameras((previous) => {
      const inZone = previous.filter((camera) =>
        isInsideRadius(
          camera.latitude,
          camera.longitude,
          latitude,
          longitude,
          radiusMeters,
        ),
      );
      return inZone.length === previous.length ? previous : inZone;
    });
  }, [latitude, longitude, radiusMeters]);

  const loadBackendCamerasInZone = () => {
    setActionError(null);
    setCameras(backendCamerasInZone);
    if (backendCamerasInZone.length === 0) {
      setActionError(
        "Aucune caméra active enregistrée dans le backend pour cette zone.",
      );
    }
  };

  const statusReady = statusQuery.isSuccess && statusQuery.isFetchedAfterMount;
  const isRunning = statusReady && statusQuery.data?.etat === SimulationState.RUNNING;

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
    void queryClient.invalidateQueries({ queryKey: ["simulation-runs"] });
    void queryClient.invalidateQueries({ queryKey: ["simulation-vehicles"] });
    void queryClient.invalidateQueries({
      queryKey: ["simulation-backend-cameras"],
    });
    void queryClient.invalidateQueries({ queryKey: ["cameras"] });
    // Keep the mutation pending until the authoritative status is refreshed.
    return queryClient.invalidateQueries({ queryKey: ["simulation-status"] });
  };

  const handleMutationError = (err: unknown, fallback: string) => {
    setActionError(extractApiErrorMessage(err, fallback));
    // Another client may have changed the active run since the last status fetch.
    return queryClient.invalidateQueries({ queryKey: ["simulation-status"] });
  };

  const startMutation = useMutation({
    mutationFn: () =>
      startSimulation({ latitude, longitude, radiusMeters, vehicleCount, cameras }),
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
      void queryClient.invalidateQueries({ queryKey: ["simulation-runs"] });
      return handleMutationError(err, "Impossible de relancer la simulation.");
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

  const validConfiguration =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -85 &&
    latitude <= 85 &&
    longitude >= -180 &&
    longitude <= 180 &&
    radiusMeters >= 250 &&
    radiusMeters <= 1500 &&
    Number.isInteger(vehicleCount) &&
    vehicleCount >= 1 &&
    vehicleCount <= MAX_SIMULATION_VEHICLES &&
    cameras.length >= 1 &&
    cameras.length <= 8 &&
    new Set(cameras.map((camera) => camera.id)).size === cameras.length &&
    cameras.every(
      (camera) =>
        /^[A-Za-z0-9_-]{1,64}$/.test(camera.id) &&
        cameraInsideRadius(camera) &&
        camera.latitude >= -85 &&
        camera.latitude <= 85 &&
        camera.longitude >= -180 &&
        camera.longitude <= 180 &&
        camera.height >= 0.1 &&
        camera.height <= 100 &&
        camera.yaw >= -360 &&
        camera.yaw <= 360 &&
        camera.pitch >= -90 &&
        camera.pitch <= 90 &&
        camera.fov >= 10 &&
        camera.fov <= 179,
    );

  const canStart = statusReady && currentState === SimulationState.STOPPED && validConfiguration;
  const canPause = statusReady && currentState === SimulationState.RUNNING;
  const canStop =
    statusReady &&
    (currentState === SimulationState.RUNNING || currentState === SimulationState.PAUSED);
  const canRestart = canStop && validConfiguration;
  const isSumoFinished = isRunning && Boolean(vehiclesQuery.data?.finished);

  const runsPage = runsQuery.data;
  const runs = runsPage?.content ?? [];

  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader>
          <div className="flex items-center gap-2">
            <Activity
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <PanelTitle>Pilotage du scénario</PanelTitle>
          </div>
          <PanelAction className="flex-wrap">
            {isRunning && (
              <StatusBadge
                tone={isSumoFinished ? "warning" : "info"}
                dot
              >
                {isSumoFinished
                  ? "Trajets SUMO terminés"
                  : `${activeVehicles.length} véhicule(s) actif(s)`}
              </StatusBadge>
            )}
            <StatusBadge tone={statusReady ? SIMULATION_STATE_TONES[currentState] : "neutral"} dot>
              {statusReady
                ? SIMULATION_STATE_LABELS[currentState]
                : statusQuery.isError ? "État indisponible" : "Chargement…"}
            </StatusBadge>
          </PanelAction>
        </PanelHeader>

        <PanelBody className="space-y-4">
          {statusQuery.isError && (
            <ErrorAlert
              title="État indisponible"
              message="Impossible de récupérer l’état de la simulation. Réessayez dans un instant."
            />
          )}

          {actionError && <ErrorAlert message={actionError} />}

          {statusReady && cameras.length > 0 && !validConfiguration && currentState === SimulationState.STOPPED && (
            <p
              role="status"
              className="rounded-lg border border-warning/35 bg-warning-surface px-3.5 py-2.5 text-xs text-warning-foreground text-pretty"
            >
              Vérifie les limites du rayon, du nombre de véhicules et des caméras. Chaque caméra doit rester dans le cercle de simulation.
            </p>
          )}

          <div className="border-b border-border pb-3">
            <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={startMutation.isPending}
              disabled={!canStart || isBusy}
              onClick={() => startMutation.mutate()}
            >
              <Play className="size-3.5" aria-hidden="true" />
              Démarrer
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={pauseMutation.isPending}
              disabled={!canPause || isBusy}
              onClick={() => pauseMutation.mutate()}
            >
              <Pause className="size-3.5" aria-hidden="true" />
              Mettre en pause
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={restartMutation.isPending}
              disabled={!canRestart || isBusy}
              onClick={() => restartMutation.mutate()}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Relancer
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={stopMutation.isPending}
              disabled={!canStop || isBusy}
              onClick={() => stopMutation.mutate()}
            >
              <Square className="size-3.5" aria-hidden="true" />
              Arrêter
            </Button>
          </div>
        </div>

          <SimulationConfigurationForm
            latitude={latitude}
            longitude={longitude}
            radiusMeters={radiusMeters}
            vehicleCount={vehicleCount}
            cameras={cameras}
            vehicles={activeVehicles}
            mapMode={mapMode}
            disabled={!statusReady || currentState !== SimulationState.STOPPED || isBusy}
            backendCamerasInZoneCount={backendCamerasInZone.length}
            onLatitudeChange={setLatitude}
            onLongitudeChange={setLongitude}
            onRadiusChange={setRadiusMeters}
            onVehicleCountChange={setVehicleCount}
            onCamerasChange={setCameras}
            onMapModeChange={setMapMode}
            onLoadBackendCameras={loadBackendCamerasInZone}
          />

          <details className="simulation-run-details">
            <summary>Scénario et horaires</summary>
          <div className="grid gap-4 text-sm sm:grid-cols-[2fr_1fr_1fr]">
            <div>
              <p className="text-muted-foreground">
                {currentState === SimulationState.RUNNING ||
                currentState === SimulationState.PAUSED
                  ? "Scénario actif"
                  : "Dernier scénario enregistré"}
              </p>
              <p className="mt-0.5 font-semibold text-foreground">
                {currentRun?.scenario ?? "Aucun"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Démarré le</p>
              <p className="mt-0.5 font-medium text-foreground tabular-nums">
                {formatDateTime(currentRun?.startedAt ?? null)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Arrêté le</p>
              <p className="mt-0.5 font-medium text-foreground tabular-nums">
                {formatDateTime(currentRun?.stoppedAt ?? null)}
              </p>
            </div>
          </div>
          </details>
        </PanelBody>


      </Panel>

      <Panel>
        <PanelHeader>
          <PanelTitle className="tabular-nums">
            Historique des simulations{runsPage ? ` (${runsPage.totalElements})` : ""}
          </PanelTitle>
        </PanelHeader>

        <PanelBody className="space-y-4">
          {runsQuery.isError && (
            <ErrorAlert
              title="Chargement impossible"
              message="Impossible de charger l’historique des simulations. Réessayez dans un instant."
            />
          )}

          {runsQuery.isLoading ? (
            <TableSkeleton rows={5} columns={5} />
          ) : runsQuery.isError && runs.length === 0 ? null : runs.length === 0 ? (
            <EmptyState
              icon={<History className="size-5" />}
              title="Aucun run de simulation enregistré"
              description="Démarrez un scénario pour enregistrer un premier run dans l'historique."
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Historique des runs de simulation"
              className="overflow-x-auto rounded-lg border border-border focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                    <th className="px-3 py-2.5 font-medium">ID</th>
                    <th className="px-3 py-2.5 font-medium">Scénario</th>
                    <th className="px-3 py-2.5 font-medium">État</th>
                    <th className="px-3 py-2.5 font-medium">Démarré le</th>
                    <th className="px-3 py-2.5 font-medium">Arrêté le</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {runs.map((run) => (
                    <tr
                      key={run.id ?? `${run.scenario}-${run.startedAt}`}
                      className="text-foreground transition-colors hover:bg-muted/25 motion-reduce:transition-none"
                    >
                      <td className="px-3 py-2.5 font-mono text-muted-foreground tabular-nums">
                        #{run.id ?? "—"}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-foreground">
                        {run.scenario ?? "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          tone={SIMULATION_STATE_TONES[run.etat]}
                          dot
                        >
                          {SIMULATION_STATE_LABELS[run.etat]}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">
                        {formatDateTime(run.startedAt)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">
                        {formatDateTime(run.stoppedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PanelBody>

        {runsPage && runsPage.totalPages > 1 && (
          <PanelFooter className="text-xs text-muted-foreground">
            <span className="tabular-nums">
              Page {runsPage.page + 1} sur {runsPage.totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={runsPage.first}
                onClick={() =>
                  setPage((current) => Math.max(0, current - 1))
                }
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
                Précédent
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={runsPage.last}
                onClick={() => setPage((current) => current + 1)}
              >
                Suivant
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          </PanelFooter>
        )}
      </Panel>
    </div>
  );
}
