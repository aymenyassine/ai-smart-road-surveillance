import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  History,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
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
import { Button } from "./ui/Button";
import {
  EmptyState,
  ErrorAlert,
  Skeleton,
  TableSkeleton,
} from "./ui/FeedbackStates";
import { FormField, Input, Select } from "./ui/FormField";
import { MetricCard } from "./ui/MetricCard";
import {
  Panel,
  PanelAction,
  PanelBody,
  PanelDescription,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "./ui/Panel";
import { StatusBadge, type StatusBadgeTone } from "./ui/StatusBadge";

const PAGE_SIZE = 10;

function formatVehicleMakeModel(
  marque: string | null,
  modele: string | null,
): string {
  const parts = [marque, modele]
    .map((value) => value?.trim() ?? "")
    .filter((value) => value.length > 0);
  return parts.length > 0 ? parts.join(" ") : "—";
}

function getOcrConfidenceTone(confidence: number | null): StatusBadgeTone {
  if (confidence === null) return "neutral";
  if (confidence >= 0.8) return "success";
  if (confidence >= 0.6) return "warning";
  return "danger";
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
  const hasActiveFilters =
    trimmedMatricule.length > 0 || cameraIdFilter.length > 0;

  const handleResetFilters = useCallback(() => {
    setMatriculeFilter("");
    setCameraIdFilter("");
    setPage(0);
  }, []);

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
  const isRefreshing = detectionsQuery.isFetching || statsQuery.isFetching;

  return (
    <div className="space-y-6">
      <a
        href="#history-detections"
        className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        Accéder aux détections
      </a>
      <section aria-labelledby="history-kpi-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <h2
              id="history-kpi-heading"
              className="text-sm font-semibold text-foreground"
            >
              Indicateurs globaux (KPI)
            </h2>
          </div>
          {stats && (
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              Mis à jour : {formatDateTime(stats.generatedAt)}
            </span>
          )}
        </div>

        {statsQuery.isLoading && (
          <div
            aria-busy="true"
            aria-label="Chargement des indicateurs"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={`kpi-skeleton-${index}`}
                className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4"
              >
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-3 w-32" />
              </div>
            ))}
          </div>
        )}

        {statsQuery.isError && (
          <ErrorAlert
            title="Statistiques indisponibles"
            message="Impossible de charger les indicateurs (GET /api/v1/stats/overview)."
            retryAction={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void statsQuery.refetch()}
              >
                Réessayer
              </Button>
            }
          />
        )}

        {stats && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label="Total détections"
                value={String(stats.totalDetections)}
                detail="Passages enregistrés"
                tone="default"
              />
              <MetricCard
                label="Total alertes"
                value={String(stats.totalAlertes)}
                detail={`${stats.alertesByStatus.confirmed} confirmées · ${stats.alertesByStatus.dismissed} classées`}
                tone="info"
              />
              <MetricCard
                label="Nouvelles alertes"
                value={String(stats.alertesByStatus.newAlerts)}
                detail={`${stats.alertesByStatus.underReview} en cours d'examen`}
                tone={stats.alertesByStatus.newAlerts > 0 ? "warning" : "default"}
              />
              <MetricCard
                label="Signalements actifs"
                value={String(stats.activeSignalements)}
                detail={`${stats.closedSignalements} clos / ${stats.totalSignalements} total`}
                tone={stats.activeSignalements > 0 ? "danger" : "default"}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Panel density="compact">
                <PanelHeader>
                  <PanelTitle>Ventilation des alertes par statut</PanelTitle>
                  <PanelDescription>
                    Répartition opérationnelle du cycle de traitement
                  </PanelDescription>
                </PanelHeader>
                <PanelBody>
                  <dl className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                      <dt>
                        <StatusBadge tone="danger" dot>
                          {ALERT_STATUS_LABELS[AlertStatus.NEW]}
                        </StatusBadge>
                      </dt>
                      <dd className="font-mono text-sm font-semibold text-foreground tabular-nums">
                        {stats.alertesByStatus.newAlerts}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                      <dt>
                        <StatusBadge tone="warning" dot>
                          {ALERT_STATUS_LABELS[AlertStatus.UNDER_REVIEW]}
                        </StatusBadge>
                      </dt>
                      <dd className="font-mono text-sm font-semibold text-foreground tabular-nums">
                        {stats.alertesByStatus.underReview}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                      <dt>
                        <StatusBadge tone="success" dot>
                          {ALERT_STATUS_LABELS[AlertStatus.CONFIRMED]}
                        </StatusBadge>
                      </dt>
                      <dd className="font-mono text-sm font-semibold text-foreground tabular-nums">
                        {stats.alertesByStatus.confirmed}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                      <dt>
                        <StatusBadge tone="neutral" dot>
                          {ALERT_STATUS_LABELS[AlertStatus.DISMISSED]}
                        </StatusBadge>
                      </dt>
                      <dd className="font-mono text-sm font-semibold text-foreground tabular-nums">
                        {stats.alertesByStatus.dismissed}
                      </dd>
                    </div>
                  </dl>
                </PanelBody>
              </Panel>

              <Panel density="compact">
                <PanelHeader>
                  <PanelTitle>Ventilation des alertes par type</PanelTitle>
                  <PanelDescription>
                    Origine des déclenchements du moteur de règles
                  </PanelDescription>
                </PanelHeader>
                <PanelBody>
                  <dl className="space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2">
                      <dt className="font-medium text-foreground">
                        {ALERT_TYPE_LABELS[AlertType.VEHICLE_MATCH]}
                      </dt>
                      <dd className="font-mono text-sm font-semibold text-foreground tabular-nums">
                        {stats.alertesByType.vehicleMatch}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2">
                      <dt className="font-medium text-foreground">
                        {ALERT_TYPE_LABELS[AlertType.ATTRIBUTE_MISMATCH]}
                      </dt>
                      <dd className="font-mono text-sm font-semibold text-foreground tabular-nums">
                        {stats.alertesByType.attributeMismatch}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2">
                      <dt className="font-medium text-foreground">
                        {ALERT_TYPE_LABELS[AlertType.LOW_CONFIDENCE]}
                      </dt>
                      <dd className="font-mono text-sm font-semibold text-foreground tabular-nums">
                        {stats.alertesByType.lowConfidence}
                      </dd>
                    </div>
                  </dl>
                </PanelBody>
              </Panel>
            </div>
          </div>
        )}
      </section>

      <Panel id="history-detections" className="scroll-mt-4">
        <PanelHeader>
          <PanelTitle className="flex items-center gap-2">
            <History
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>
              Historique des détections (
              <span className="tabular-nums">
                {detectionsPage?.totalElements ?? 0}
              </span>
              )
            </span>
          </PanelTitle>
          <PanelDescription>
            Filtrage multi-critères par plaque d&apos;immatriculation et caméra
          </PanelDescription>
          <PanelAction>
            <Button
              variant="secondary"
              size="sm"
              onClick={refreshHistory}
              disabled={isRefreshing}
            >
              <RefreshCw
                className={`size-3.5 ${isRefreshing ? "animate-spin motion-reduce:animate-none" : ""}`}
                aria-hidden="true"
              />
              Actualiser
            </Button>
          </PanelAction>
        </PanelHeader>

        <PanelBody className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,260px)_auto] lg:items-end">
            <FormField label="Matricule">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="text"
                  value={matriculeFilter}
                  onChange={(event) => {
                    setMatriculeFilter(event.target.value);
                    setPage(0);
                  }}
                  placeholder="Filtrer par matricule..."
                  className="ps-9"
                />
              </div>
            </FormField>

            <FormField label="Caméra">
              <Select
                aria-label="Filtrer par caméra"
                value={cameraIdFilter}
                onChange={(event) => {
                  setCameraIdFilter(event.target.value);
                  setPage(0);
                }}
              >
                <option value="">Toutes les caméras</option>
                {(camerasQuery.data ?? []).map((camera) => (
                  <option key={camera.id} value={camera.id}>
                    {camera.nom} ({camera.id})
                  </option>
                ))}
              </Select>
            </FormField>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="md"
                onClick={handleResetFilters}
                className="justify-self-start lg:justify-self-end"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Réinitialiser
              </Button>
            )}
          </div>

          {detectionsQuery.isError && (
            <ErrorAlert
              title="Historique indisponible"
              message="Impossible de charger l'historique (GET /api/v1/detections)."
              retryAction={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void detectionsQuery.refetch()}
                >
                  Réessayer
                </Button>
              }
            />
          )}

          {detectionsQuery.isLoading ? (
            <TableSkeleton rows={6} columns={canViewCapture ? 7 : 6} />
          ) : detections.length === 0 ? (
            <EmptyState
              icon={<History className="size-5" />}
              title="Aucune détection trouvée"
              description={
                hasActiveFilters
                  ? "Aucune détection ne correspond aux filtres sélectionnés."
                  : "Les passages analysés par le worker IA apparaîtront ici."
              }
              action={
                hasActiveFilters ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleResetFilters}
                  >
                    Réinitialiser les filtres
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tableau de l'historique des détections"
              className="responsive-records overflow-x-auto rounded-lg border border-border focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <table className="w-full border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                    <th className="px-3 py-2.5 text-start font-semibold">
                      Plaque lue
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      Caméra
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      Marque / Modèle IA
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      Catégorie / Couleur
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      YOLO / OCR
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      Capturée le
                    </th>
                    {canViewCapture && (
                      <th className="px-3 py-2.5 text-end font-semibold">
                        Capture
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-card">
                  {detections.map((item) => (
                    <tr
                      key={item.id}
                      className="text-foreground transition-colors hover:bg-muted/30"
                    >
                      <td data-label="Plaque lue" className="px-3 py-2.5 whitespace-nowrap">
                        <PlateDisplay value={item.matriculeLu} />
                      </td>
                      <td data-label="Caméra" className="px-3 py-2.5 whitespace-nowrap">
                        {item.cameraNom ?? item.cameraId ?? "—"}
                      </td>
                      <td data-label="Marque / Modèle IA" className="px-3 py-2.5">
                        <span>
                          {formatVehicleMakeModel(item.marqueIa, item.modeleIa)}
                        </span>
                        {item.confianceMarque !== null && (
                          <span className="ms-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                            ({formatPercent(item.confianceMarque)})
                          </span>
                        )}
                      </td>
                      <td data-label="Catégorie / Couleur" className="px-3 py-2.5 text-muted-foreground">
                        {[item.categorieIa, item.couleurIa]
                          .filter(Boolean)
                          .join(" / ") || "—"}
                      </td>
                      <td data-label="YOLO / OCR" className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-mono tabular-nums">
                          <span className="text-muted-foreground">
                            {formatPercent(item.confianceYolo)}
                          </span>
                          <span
                            aria-hidden="true"
                            className="text-muted-foreground/60"
                          >
                            /
                          </span>
                          <StatusBadge
                            tone={getOcrConfidenceTone(item.confianceOcr)}
                          >
                            {formatPercent(item.confianceOcr)}
                          </StatusBadge>
                        </div>
                      </td>
                      <td data-label="Capturée le" className="px-3 py-2.5 font-mono whitespace-nowrap text-muted-foreground tabular-nums">
                        {formatDateTime(item.capturedAt)}
                      </td>
                      {canViewCapture && (
                        <td data-label="Capture" className="px-3 py-2.5 text-end whitespace-nowrap">
                          {item.imageS3Key ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setSelectedCapture({
                                  detectionId: item.id,
                                  plateLabel: item.matriculeLu ?? "Inconnue",
                                })
                              }
                            >
                              <ImageIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              Voir cliché
                            </Button>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PanelBody>

        {detectionsPage && detectionsPage.totalPages > 1 && (
          <PanelFooter className="text-xs text-muted-foreground">
            <span className="font-mono tabular-nums">
              Page {detectionsPage.page + 1} sur {detectionsPage.totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={detectionsPage.first}
                onClick={() =>
                  setPage((current) => Math.max(0, current - 1))
                }
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
                Précédent
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={detectionsPage.last}
                onClick={() => setPage((current) => current + 1)}
              >
                Suivant
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          </PanelFooter>
        )}
      </Panel>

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
