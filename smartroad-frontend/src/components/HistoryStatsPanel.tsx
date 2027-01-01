import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, History, RefreshCw, RotateCcw } from "lucide-react";
import { fetchCameras } from "../api/cameras";
import { fetchDetections } from "../api/detections";
import { fetchDashboardStats } from "../api/stats";
import { useAuth } from "../auth/AuthContext";
import { SmartRoadRole } from "../auth/roles";
import { useAlertStream } from "../hooks/useAlertStream";
import { formatCameraName } from "../lib/cameraName";
import { formatDateTime, formatPercent } from "../lib/formatters";
import { isPartialPlateRead } from "../lib/plateRead";
import type { CameraResponse, DashboardStatsResponse, DetectionHistoryItemResponse, PageResponse } from "../types/domain";
import { CaptureModal } from "./CaptureModal";
import { CaptureThumbnail } from "./CaptureThumbnail";
import { PlateDisplay } from "./PlateDisplay";
import { Button } from "./ui/Button";
import { EmptyState, ErrorAlert, TableSkeleton } from "./ui/FeedbackStates";
import { Input, Select } from "./ui/FormField";
import { ModalBody, ModalDialog, ModalFooter, ModalHeader, ModalTitle } from "./ui/ModalDialog";
import { StatusBadge, type StatusBadgeTone } from "./ui/StatusBadge";

const PAGE_SIZE = 10;
const vehicleLabel = (item: DetectionHistoryItemResponse) => [item.marqueIa, item.modeleIa].filter(Boolean).join(" ") || "Détails non disponibles";
const ocrTone = (value: number | null): StatusBadgeTone => value === null ? "neutral" : value >= .8 ? "success" : value >= .6 ? "warning" : "danger";

export function HistoryStatsPanel() {
  const queryClient = useQueryClient();
  const { hasRole } = useAuth();
  const canViewCapture = hasRole(SmartRoadRole.OPERATOR) || hasRole(SmartRoadRole.ADMIN);
  const [plateFilter, setPlateFilter] = useState("");
  const [cameraFilter, setCameraFilter] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<DetectionHistoryItemResponse | null>(null);
  const [capture, setCapture] = useState<{ detectionId: number; plateLabel: string } | null>(null);
  const trimmedPlate = plateFilter.trim();
  const hasFilters = Boolean(trimmedPlate || cameraFilter);
  const refresh = useCallback(() => { void queryClient.invalidateQueries({ queryKey: ["detections"] }); void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] }); }, [queryClient]);
  useAlertStream({ enabled: true, onAlert: refresh });
  const stats = useQuery<DashboardStatsResponse>({ queryKey: ["dashboard-stats"], queryFn: fetchDashboardStats });
  const cameras = useQuery<CameraResponse[]>({ queryKey: ["cameras", false], queryFn: () => fetchCameras(false) });
  const detections = useQuery<PageResponse<DetectionHistoryItemResponse>>({ queryKey: ["detections", trimmedPlate, cameraFilter, page], queryFn: () => fetchDetections({ matricule: trimmedPlate || undefined, cameraId: cameraFilter || undefined, page, size: PAGE_SIZE }) });
  const rows = detections.data?.content ?? [];
  const reset = () => { setPlateFilter(""); setCameraFilter(""); setPage(0); };

  return <div className="passages-panel">
    <section className="passages-summary" aria-label="Résumé des passages">
      <div><span>Passages</span><strong>{stats.data?.totalDetections.toLocaleString("fr-FR") ?? "—"}</strong></div>
      <div><span>Alertes</span><strong>{stats.data?.totalAlertes.toLocaleString("fr-FR") ?? "—"}</strong></div>
      <div><span>À traiter</span><strong className="passages-alert-count">{stats.data ? (stats.data.alertesByStatus.newAlerts + stats.data.alertesByStatus.underReview).toLocaleString("fr-FR") : "—"}</strong></div>
    </section>
    <section className="passages-results" aria-labelledby="passages-results-title">
      <header className="passages-results-header"><div><span className="control-section-index">LECTURES CAMÉRAS</span><h2 id="passages-results-title">Passages récents</h2></div><Button variant="secondary" size="sm" onClick={refresh} disabled={detections.isFetching}><RefreshCw className={detections.isFetching ? "animate-spin" : ""} size={14} aria-hidden="true" /> Actualiser</Button></header>
      <div className="passages-filters"><label>Matricule<Input value={plateFilter} onChange={(event) => { setPlateFilter(event.target.value); setPage(0); }} placeholder="Rechercher une plaque…" /></label><label>Caméra<Select aria-label="Filtrer par caméra" value={cameraFilter} onChange={(event) => { setCameraFilter(event.target.value); setPage(0); }}><option value="">Toutes les caméras</option>{(cameras.data ?? []).map((camera) => <option key={camera.id} value={camera.id}>{formatCameraName(camera.nom)}</option>)}</Select></label>{hasFilters && <Button variant="ghost" size="sm" onClick={reset}><RotateCcw size={14} aria-hidden="true" /> Réinitialiser</Button>}</div>
      {detections.isError && <ErrorAlert title="Passages indisponibles" message="Impossible de charger les passages." retryAction={<Button variant="secondary" size="sm" onClick={() => void detections.refetch()}>Réessayer</Button>} />}
      {detections.isLoading ? <TableSkeleton rows={6} columns={canViewCapture ? 5 : 4} /> : rows.length === 0 ? <EmptyState icon={<History size={20} />} title="Aucun passage trouvé" description={hasFilters ? "Aucun passage ne correspond aux filtres." : "Les passages capturés apparaîtront ici."} action={hasFilters ? <Button variant="secondary" size="sm" onClick={reset}>Réinitialiser les filtres</Button> : undefined} /> : <div className="passages-list" role="list" aria-label="Liste des passages">{rows.map((item) => <article className="passage-row" key={item.id} role="listitem">
        {canViewCapture && <CaptureThumbnail className="passage-thumbnail" detectionId={item.id} hasImage={Boolean(item.imageS3Key)} label={`Ouvrir la capture du passage ${item.id}`} onOpen={() => setCapture({ detectionId: item.id, plateLabel: item.matriculeLu ?? "Inconnue" })} />}
        <div className="passage-main"><div className="passage-plate"><PlateDisplay value={item.matriculeLu} />{isPartialPlateRead(item.matriculeLu) && <span>Format non reconnu</span>}{!item.matriculeLu && <span>Lecture indisponible</span>}</div><strong>{vehicleLabel(item)}</strong><span>{[item.categorieIa, item.couleurIa].filter(Boolean).join(" / ") || "Caractéristiques non disponibles"}</span></div>
        <div className="passage-camera"><span>{formatCameraName(item.cameraNom ?? item.cameraId)}</span><time dateTime={item.capturedAt}>{formatDateTime(item.capturedAt)}</time></div><div className="passage-confidence"><span>OCR</span><StatusBadge tone={ocrTone(item.confianceOcr)}>{formatPercent(item.confianceOcr)}</StatusBadge><button type="button" onClick={() => setSelected(item)}>Détails</button></div>
      </article>)}</div>}
      {detections.data && detections.data.totalPages > 1 && <footer className="passages-pagination"><span>Page {detections.data.page + 1} sur {detections.data.totalPages}</span><div><Button variant="secondary" size="icon" disabled={detections.data.first} onClick={() => setPage((value) => Math.max(0, value - 1))}><ChevronLeft size={16} aria-hidden="true" /></Button><Button variant="secondary" size="icon" disabled={detections.data.last} onClick={() => setPage((value) => value + 1)}><ChevronRight size={16} aria-hidden="true" /></Button></div></footer>}
    </section>
    {selected && <ModalDialog open onOpenChange={(open) => { if (!open) setSelected(null); }} dialogClassName="passage-detail-dialog" className="passage-detail-surface" closeLabel="Fermer le détail du passage"><ModalHeader><ModalTitle>Détail du passage</ModalTitle></ModalHeader><ModalBody className="passage-detail-body"><div className="passage-detail-plate"><PlateDisplay value={selected.matriculeLu} />{isPartialPlateRead(selected.matriculeLu) && <span>Format non reconnu</span>}</div><dl><div><dt>Caméra</dt><dd>{formatCameraName(selected.cameraNom ?? selected.cameraId)}</dd></div><div><dt>Capturée le</dt><dd>{formatDateTime(selected.capturedAt)}</dd></div><div><dt>Confiance OCR</dt><dd>{formatPercent(selected.confianceOcr)}</dd></div><div><dt>Confiance détection</dt><dd>{formatPercent(selected.confianceYolo)}</dd></div><div><dt>Confiance marque</dt><dd>{formatPercent(selected.confianceMarque)}</dd></div><div><dt>Véhicule</dt><dd>{vehicleLabel(selected)}</dd></div><div><dt>Catégorie / couleur</dt><dd>{[selected.categorieIa, selected.couleurIa].filter(Boolean).join(" / ") || "—"}</dd></div></dl></ModalBody><ModalFooter><Button variant="secondary" onClick={() => setSelected(null)}>Fermer</Button></ModalFooter></ModalDialog>}
    {capture && <CaptureModal detectionId={capture.detectionId} plateLabel={capture.plateLabel} onClose={() => setCapture(null)} />}
  </div>;
}
