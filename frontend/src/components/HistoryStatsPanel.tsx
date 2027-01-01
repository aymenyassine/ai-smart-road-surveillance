import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  History,
  Image as ImageIcon,
  Search,
} from "lucide-react";
import { fetchCameras } from "../api/cameras";
import { fetchDetections } from "../api/detections";
import { fetchDashboardStats } from "../api/stats";
import { useAuth } from "../auth/AuthContext";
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

function fmtVehicle(marque: string | null, modele: string | null): string {
  const parts = [marque, modele].map((v) => v?.trim() ?? "").filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : "—";
}

export function HistoryStatsPanel() {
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
    <div className="space-y">
      {/* KPIs */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <BarChart3 size={15} />
            Indicateurs globaux
          </div>
          {stats && (
            <span style={{ fontSize: 11, color: "var(--color-text-muted)" }}>
              Mis à jour : {formatDateTime(stats.generatedAt)}
            </span>
          )}
        </div>

        <div className="card-body">
          {statsQuery.isLoading && (
            <div style={{ textAlign: "center", padding: "24px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              Chargement…
            </div>
          )}
          {statsQuery.isError && (
            <div className="msg msg-error">
              Impossible de charger les indicateurs (<code>GET /api/v1/stats/overview</code>).
            </div>
          )}

          {stats && (
            <div className="space-y">
              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-card-top">
                    <span className="kpi-label">Total détections</span>
                    <div className="kpi-icon" style={{ background: "#eff6ff" }}>
                      <History size={15} style={{ color: "var(--color-accent)" }} />
                    </div>
                  </div>
                  <div className="kpi-value">{stats.totalDetections}</div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-card-top">
                    <span className="kpi-label">Total alertes</span>
                    <div className="kpi-icon" style={{ background: "#fef3c7" }}>
                      <BarChart3 size={15} style={{ color: "#d97706" }} />
                    </div>
                  </div>
                  <div className="kpi-value">{stats.totalAlertes}</div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-card-top">
                    <span className="kpi-label">Signalements actifs</span>
                    <div className="kpi-icon" style={{ background: "#fef2f2" }}>
                      <History size={15} style={{ color: "#dc2626" }} />
                    </div>
                  </div>
                  <div className="kpi-value alert">{stats.activeSignalements}</div>
                  <div className="kpi-sub">
                    {stats.closedSignalements} clos · {stats.totalSignalements} total
                  </div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-card-top">
                    <span className="kpi-label">Alertes nouvelles</span>
                    <div className="kpi-icon" style={{ background: "#fef2f2" }}>
                      <BarChart3 size={15} style={{ color: "#dc2626" }} />
                    </div>
                  </div>
                  <div className="kpi-value alert">{stats.alertesByStatus.newAlerts}</div>
                </div>
              </div>

              {/* Breakdown */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: "var(--color-text)" }}>
                    Alertes par statut
                  </div>
                  {[
                    { label: ALERT_STATUS_LABELS[AlertStatus.NEW], value: stats.alertesByStatus.newAlerts },
                    { label: ALERT_STATUS_LABELS[AlertStatus.UNDER_REVIEW], value: stats.alertesByStatus.underReview },
                    { label: ALERT_STATUS_LABELS[AlertStatus.CONFIRMED], value: stats.alertesByStatus.confirmed },
                    { label: ALERT_STATUS_LABELS[AlertStatus.DISMISSED], value: stats.alertesByStatus.dismissed },
                  ].map((row) => (
                    <div className="stat-row" key={row.label}>
                      <span className="label">{row.label}</span>
                      <span className="value">{row.value}</span>
                    </div>
                  ))}
                </div>

                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: "var(--color-text)" }}>
                    Alertes par type
                  </div>
                  {[
                    { label: ALERT_TYPE_LABELS[AlertType.VEHICLE_MATCH], value: stats.alertesByType.vehicleMatch },
                    { label: ALERT_TYPE_LABELS[AlertType.ATTRIBUTE_MISMATCH], value: stats.alertesByType.attributeMismatch },
                    { label: ALERT_TYPE_LABELS[AlertType.LOW_CONFIDENCE], value: stats.alertesByType.lowConfidence },
                  ].map((row) => (
                    <div className="stat-row" key={row.label}>
                      <span className="label">{row.label}</span>
                      <span className="value">{row.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Detections history */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <History size={15} />
            Historique des détections
            <span style={{ fontSize: 11, fontWeight: 500, color: "var(--color-text-secondary)" }}>
              ({detectionsPage?.totalElements ?? 0})
            </span>
          </div>
        </div>

        <div className="card-body">
          <div className="filters-bar">
            <div className="input-with-icon" style={{ flex: 1, minWidth: 200 }}>
              <span className="icon"><Search size={13} /></span>
              <input
                type="text"
                className="input"
                style={{ width: "100%" }}
                value={matriculeFilter}
                onChange={(e) => { setMatriculeFilter(e.target.value); setPage(0); }}
                placeholder="Filtrer par matricule…"
              />
            </div>

            <select
              className="select"
              aria-label="Filtrer par caméra"
              value={cameraIdFilter}
              onChange={(e) => { setCameraIdFilter(e.target.value); setPage(0); }}
            >
              <option value="">Toutes les caméras</option>
              {(camerasQuery.data ?? []).map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.nom} ({cam.id})
                </option>
              ))}
            </select>
          </div>

          {detectionsQuery.isError && (
            <div className="msg msg-error">
              Impossible de charger l'historique (<code>GET /api/v1/detections</code>).
            </div>
          )}

          {detectionsQuery.isLoading ? (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              Chargement…
            </div>
          ) : detections.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--color-text-secondary)", fontSize: 13 }}>
              Aucune détection pour ces filtres.
            </div>
          ) : (
            <>
              <div className="overflow-x">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Plaque lue</th>
                      <th>Caméra</th>
                      <th>Marque / Modèle IA</th>
                      <th>Catégorie / Couleur</th>
                      <th>YOLO / OCR</th>
                      <th>Capturée le</th>
                      {canViewCapture && <th style={{ textAlign: "right" }}>Capture</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {detections.map((item) => (
                      <tr key={item.id}>
                        <td>
                          {item.matriculeLu ? (
                            <span className="plate-text">{item.matriculeLu}</span>
                          ) : "—"}
                        </td>
                        <td style={{ color: "var(--color-text-secondary)" }}>
                          {item.cameraNom ?? item.cameraId ?? "—"}
                        </td>
                        <td>
                          {fmtVehicle(item.marqueIa, item.modeleIa)}
                          {item.confianceMarque !== null && (
                            <span style={{ marginLeft: 6, fontSize: 11, color: "var(--color-text-muted)" }}>
                              ({formatPercent(item.confianceMarque)})
                            </span>
                          )}
                        </td>
                        <td style={{ color: "var(--color-text-secondary)" }}>
                          {[item.categorieIa, item.couleurIa].filter(Boolean).join(" / ") || "—"}
                        </td>
                        <td style={{ whiteSpace: "nowrap", color: "var(--color-text-secondary)" }}>
                          {formatPercent(item.confianceYolo)} / {formatPercent(item.confianceOcr)}
                        </td>
                        <td style={{ whiteSpace: "nowrap", color: "var(--color-text-secondary)" }}>
                          {formatDateTime(item.capturedAt)}
                        </td>
                        {canViewCapture && (
                          <td style={{ textAlign: "right" }}>
                            {item.imageS3Key ? (
                              <button
                                type="button"
                                className="btn btn-default btn-sm"
                                onClick={() =>
                                  setSelectedCapture({
                                    detectionId: item.id,
                                    plateLabel: item.matriculeLu ?? "Inconnue",
                                  })
                                }
                              >
                                <ImageIcon size={12} />
                                Voir
                              </button>
                            ) : (
                              <span style={{ color: "var(--color-text-muted)" }}>—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {detectionsPage && detectionsPage.totalPages > 1 && (
                <div className="pagination">
                  <span>
                    Page {detectionsPage.page + 1} / {detectionsPage.totalPages}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-default btn-sm"
                      disabled={detectionsPage.first}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                    >
                      <ChevronLeft size={12} />
                      Précédent
                    </button>
                    <button
                      type="button"
                      className="btn btn-default btn-sm"
                      disabled={detectionsPage.last}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Suivant
                      <ChevronRight size={12} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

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
