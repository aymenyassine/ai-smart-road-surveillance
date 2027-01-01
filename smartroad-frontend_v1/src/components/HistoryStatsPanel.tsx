import { useState } from "react";
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  History,
  Image as ImageIcon,
  Search,
} from "lucide-react";
import { PlateDisplay } from "./PlateDisplay";
import { fetchCameras } from "../api/cameras";
import { fetchDetections } from "../api/detections";
import { fetchDashboardStats } from "../api/stats";
import { useAuth } from "../auth/AuthContext";
import { useAlertStream } from "../hooks/useAlertStream";
import { SmartRoadRole } from "../auth/roles";
import { formatDateTime, formatPercent } from "../lib/formatters";
import { ALERT_STATUS_LABELS, ALERT_TYPE_LABELS } from "../lib/labels";
import {
  AlertStatus,
  AlertType,
  type CameraResponse,
  type DashboardStatsResponse,
  type DetectionHistoryItemResponse,
  type PageResponse,
} from "../types/domain";
import { CaptureModal } from "./CaptureModal";

const PAGE_SIZE = 10;

function formatVehicleMakeModel(
  marque: string | null,
  modele: string | null
): string {
  const parts = [marque, modele]
    .map((value) => value?.trim() ?? "")
    .filter((value) => value.length > 0);
  return parts.length > 0 ? parts.join(" ") : "—";
}

export function HistoryStatsPanel() {
  const queryClient = useQueryClient();
  const refreshHistory = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["detections"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
  }, [queryClient]);
  useAlertStream({ enabled: true, onAlert: refreshHistory });

  const { hasRole } = useAuth();
  const canViewCapture =
    hasRole(SmartRoadRole.OPERATOR) || hasRole(SmartRoadRole.ADMIN);

  const [matriculeFilter, setMatriculeFilter] = useState("");
  const [cameraIdFilter, setCameraIdFilter] = useState("");
  const [page, setPage] = useState(0);
  const [selectedCapture, setSelectedCapture] = useState<{
    detectionId: number;
    plateLabel: string;
  } | null>(null);

  const trimmedMatricule = matriculeFilter.trim();

  const statsQuery = useQuery<DashboardStatsResponse>({
    queryKey: ["dashboard-stats"],
    queryFn: fetchDashboardStats,
  });

  const camerasQuery = useQuery<CameraResponse[]>({
    queryKey: ["cameras", false],
    queryFn: () => fetchCameras(false),
  });

  const detectionsQuery = useQuery<PageResponse<DetectionHistoryItemResponse>>({
    queryKey: ["detections", trimmedMatricule, cameraIdFilter, page],
    queryFn: () =>
      fetchDetections({
        matricule: trimmedMatricule.length > 0 ? trimmedMatricule : undefined,
        cameraId: cameraIdFilter.length > 0 ? cameraIdFilter : undefined,
        page,
        size: PAGE_SIZE,
      }),
  });

  const stats = statsQuery.data;
  const detectionsPage = detectionsQuery.data;
  const detections = detectionsPage?.content ?? [];

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-rose-700" />
            <h2 className="text-sm font-semibold text-slate-800">
              Indicateurs globaux (KPI)
            </h2>
          </div>
          {stats && (
            <span className="text-xs text-slate-500">
              Mis à jour : {formatDateTime(stats.generatedAt)}
            </span>
          )}
        </div>

        {statsQuery.isLoading && (
          <p className="py-4 text-center text-sm text-slate-500">
            Chargement des statistiques...
          </p>
        )}

        {statsQuery.isError && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            Impossible de charger les indicateurs (
            <code>GET /api/v1/stats/overview</code>).
          </p>
        )}

        {stats && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-medium text-slate-500">
                  Total détections
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {stats.totalDetections}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-medium text-slate-500">
                  Total alertes
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {stats.totalAlertes}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-medium text-slate-500">
                  Signalements actifs
                </p>
                <p className="mt-1 text-2xl font-bold text-rose-800">
                  {stats.activeSignalements}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {stats.closedSignalements} clos / {stats.totalSignalements}{" "}
                  total
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-4 text-xs">
                <h3 className="mb-2.5 font-semibold text-slate-800">
                  Ventilation des alertes par statut
                </h3>
                <dl className="grid grid-cols-2 gap-2">
                  <div className="rounded-md bg-rose-50 px-3 py-2">
                    <dt className="text-rose-700">
                      {ALERT_STATUS_LABELS[AlertStatus.NEW]}
                    </dt>
                    <dd className="mt-0.5 text-base font-bold text-rose-900">
                      {stats.alertesByStatus.newAlerts}
                    </dd>
                  </div>
                  <div className="rounded-md bg-amber-50 px-3 py-2">
                    <dt className="text-amber-700">
                      {ALERT_STATUS_LABELS[AlertStatus.UNDER_REVIEW]}
                    </dt>
                    <dd className="mt-0.5 text-base font-bold text-amber-900">
                      {stats.alertesByStatus.underReview}
                    </dd>
                  </div>
                  <div className="rounded-md bg-emerald-50 px-3 py-2">
                    <dt className="text-emerald-700">
                      {ALERT_STATUS_LABELS[AlertStatus.CONFIRMED]}
                    </dt>
                    <dd className="mt-0.5 text-base font-bold text-emerald-900">
                      {stats.alertesByStatus.confirmed}
                    </dd>
                  </div>
                  <div className="rounded-md bg-slate-100 px-3 py-2">
                    <dt className="text-slate-600">
                      {ALERT_STATUS_LABELS[AlertStatus.DISMISSED]}
                    </dt>
                    <dd className="mt-0.5 text-base font-bold text-slate-800">
                      {stats.alertesByStatus.dismissed}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-lg border border-slate-200 p-4 text-xs">
                <h3 className="mb-2.5 font-semibold text-slate-800">
                  Ventilation des alertes par type
                </h3>
                <dl className="space-y-2">
                  <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2">
                    <dt className="text-slate-700">
                      {ALERT_TYPE_LABELS[AlertType.VEHICLE_MATCH]}
                    </dt>
                    <dd className="font-bold text-slate-900">
                      {stats.alertesByType.vehicleMatch}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2">
                    <dt className="text-slate-700">
                      {ALERT_TYPE_LABELS[AlertType.ATTRIBUTE_MISMATCH]}
                    </dt>
                    <dd className="font-bold text-slate-900">
                      {stats.alertesByType.attributeMismatch}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2">
                    <dt className="text-slate-700">
                      {ALERT_TYPE_LABELS[AlertType.LOW_CONFIDENCE]}
                    </dt>
                    <dd className="font-bold text-slate-900">
                      {stats.alertesByType.lowConfidence}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <History className="h-4 w-4 text-rose-700" />
          <h2 className="text-sm font-semibold text-slate-800">
            Historique des détections ({detectionsPage?.totalElements ?? 0})
          </h2>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3 text-xs">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={matriculeFilter}
              onChange={(event) => {
                setMatriculeFilter(event.target.value);
                setPage(0);
              }}
              placeholder="Filtrer par matricule..."
              className="w-full rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-slate-900 focus:border-slate-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrer par caméra"
            value={cameraIdFilter}
            onChange={(event) => {
              setCameraIdFilter(event.target.value);
              setPage(0);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700 focus:border-slate-500 focus:outline-none"
          >
            <option value="">Toutes les caméras</option>
            {(camerasQuery.data ?? []).map((camera) => (
              <option key={camera.id} value={camera.id}>
                {camera.nom} ({camera.id})
              </option>
            ))}
          </select>
        </div>

        {detectionsQuery.isError && (
          <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            Impossible de charger l&apos;historique (
            <code>GET /api/v1/detections</code>).
          </p>
        )}

        {detectionsQuery.isLoading ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Chargement de l&apos;historique...
          </p>
        ) : detections.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Aucune détection trouvée pour ces filtres.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Plaque lue</th>
                    <th className="py-2 pr-3 font-medium">Caméra</th>
                    <th className="py-2 pr-3 font-medium">Marque / modèle détecté</th>
                    <th className="py-2 pr-3 font-medium">Catégorie / Couleur</th>
                    <th className="py-2 pr-3 font-medium">YOLO / OCR</th>
                    <th className="py-2 pr-3 font-medium">Capturée le</th>
                    {canViewCapture && (
                      <th className="py-2 text-right font-medium">Capture</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detections.map((item) => (
                    <tr key={item.id} className="text-slate-700">
                      <td className="py-2.5 pr-3">
                        <PlateDisplay value={item.matriculeLu} />
                      </td>
                      <td className="py-2.5 pr-3">
                        {item.cameraNom ?? item.cameraId ?? "—"}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span>
                          {formatVehicleMakeModel(item.marqueIa, item.modeleIa)}
                        </span>
                        {item.confianceMarque !== null && (
                          <span className="ml-1.5 text-[11px] text-slate-500">
                            ({formatPercent(item.confianceMarque)})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        {[item.categorieIa, item.couleurIa]
                          .filter(Boolean)
                          .join(" / ") || "—"}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        {formatPercent(item.confianceYolo)} /{" "}
                        {formatPercent(item.confianceOcr)}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-slate-500">
                        {formatDateTime(item.capturedAt)}
                      </td>
                      {canViewCapture && (
                        <td className="py-2.5 text-right">
                          {item.imageS3Key ? (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedCapture({
                                  detectionId: item.id,
                                  plateLabel: item.matriculeLu ?? "Inconnue",
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <ImageIcon className="h-3.5 w-3.5" />
                              Voir capture
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {detectionsPage && detectionsPage.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                <span>
                  Page {detectionsPage.page + 1} sur {detectionsPage.totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={detectionsPage.first}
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
                    disabled={detectionsPage.last}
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

      {selectedCapture && (
        <CaptureModal
          detectionId={selectedCapture.detectionId}
          plateLabel={selectedCapture.plateLabel}
          onClose={() => setSelectedCapture(null)}
        />
      )}
    </div>
  );
}
