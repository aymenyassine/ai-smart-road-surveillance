import { useState } from "react";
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
import {
  fetchSimulationRuns,
  fetchSimulationStatus,
  pauseSimulation,
  resumeSimulation,
  startSimulation,
  stopSimulation,
} from "../api/simulation";
import { extractApiErrorMessage, formatDateTime } from "../lib/formatters";
import {
  SIMULATION_STATE_LABELS,
  SIMULATION_STATE_STYLES,
} from "../lib/labels";
import {
  SimulationState,
  type PageResponse,
  type SimulationRunResponse,
} from "../types/domain";

const RUNS_PAGE_SIZE = 10;
const DEFAULT_SCENARIO = "maarif-casablanca";

export function SimulationPanel() {
  const queryClient = useQueryClient();
  const [scenario, setScenario] = useState(DEFAULT_SCENARIO);
  const [page, setPage] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  const statusQuery = useQuery<SimulationRunResponse>({
    queryKey: ["simulation-status"],
    queryFn: fetchSimulationStatus,
  });

  const runsQuery = useQuery<PageResponse<SimulationRunResponse>>({
    queryKey: ["simulation-runs", page],
    queryFn: () => fetchSimulationRuns({ page, size: RUNS_PAGE_SIZE }),
  });

  const invalidateSimulation = () => {
    setActionError(null);
    void queryClient.invalidateQueries({ queryKey: ["simulation-status"] });
    void queryClient.invalidateQueries({ queryKey: ["simulation-runs"] });
  };

  const handleMutationError = (err: unknown, fallback: string) => {
    setActionError(extractApiErrorMessage(err, fallback));
  };

  const startMutation = useMutation({
    mutationFn: () => startSimulation({ scenario: scenario.trim() }),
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

  const resumeMutation = useMutation({
    mutationFn: resumeSimulation,
    onSuccess: invalidateSimulation,
    onError: (err: unknown) =>
      handleMutationError(err, "Impossible de reprendre la simulation."),
  });

  const stopMutation = useMutation({
    mutationFn: stopSimulation,
    onSuccess: invalidateSimulation,
    onError: (err: unknown) =>
      handleMutationError(err, "Impossible d'arrêter la simulation."),
  });

  const currentRun = statusQuery.data;
  const currentState = currentRun?.etat ?? SimulationState.STOPPED;
  const isBusy =
    startMutation.isPending ||
    pauseMutation.isPending ||
    resumeMutation.isPending ||
    stopMutation.isPending;

  const canStart =
    currentState === SimulationState.STOPPED && scenario.trim().length > 0;
  const canPause = currentState === SimulationState.RUNNING;
  const canResume = currentState === SimulationState.PAUSED;
  const canStop =
    currentState === SimulationState.RUNNING ||
    currentState === SimulationState.PAUSED;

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

          <span
            className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${SIMULATION_STATE_STYLES[currentState]}`}
          >
            {SIMULATION_STATE_LABELS[currentState]}
          </span>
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

        <div className="mb-4 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
          <div>
            <p className="text-slate-500">Scénario actif</p>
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

        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div className="min-w-[220px] flex-1">
            <label
              htmlFor="simulation-scenario"
              className="block font-semibold text-slate-700"
            >
              Nom du scénario
            </label>
            <input
              id="simulation-scenario"
              type="text"
              maxLength={100}
              disabled={currentState !== SimulationState.STOPPED || isBusy}
              value={scenario}
              onChange={(event) => setScenario(event.target.value)}
              placeholder="Ex. maarif-casablanca"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
            />
          </div>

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
              disabled={!canResume || isBusy}
              onClick={() => resumeMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reprendre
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
