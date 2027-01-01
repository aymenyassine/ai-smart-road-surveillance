export enum AlertType {
  VEHICLE_MATCH = "VEHICLE_MATCH",
  ATTRIBUTE_MISMATCH = "ATTRIBUTE_MISMATCH",
  LOW_CONFIDENCE = "LOW_CONFIDENCE",
}

export enum AlertStatus {
  NEW = "NEW",
  UNDER_REVIEW = "UNDER_REVIEW",
  CONFIRMED = "CONFIRMED",
  DISMISSED = "DISMISSED",
}

export enum AlertDecision {
  CONFIRMED = "CONFIRMED",
  DISMISSED = "DISMISSED",
}

export enum SignalementStatus {
  ACTIF = "ACTIF",
  CLOS = "CLOS",
}

export interface CameraResponse {
  id: string;
  nom: string;
  latitude: number;
  longitude: number;
  hauteur: number;
  yaw: number;
  pitch: number;
  fov: number;
  active: boolean;
  createdAt: string;
}

export interface AlertListItemResponse {
  id: number;
  typeAlerte: AlertType;
  statut: AlertStatus;
  createdAt: string;
  detectionId: number | null;
  matriculeLu: string | null;
  cameraId: string | null;
  cameraNom: string | null;
  confianceOcr: number | null;
  signalementId: number | null;
  decidedBy: number | null;
  decidedAt: string | null;
}

export interface DetectionSummaryResponse {
  id: number;
  eventId: string;
  cameraId: string;
  cameraNom: string;
  capturedAt: string;
  matriculeLu: string | null;
  categorieIa: string | null;
  couleurIa: string | null;
  marqueIa: string | null;
  modeleIa: string | null;
  confianceYolo: number | null;
  confianceOcr: number | null;
  confianceMarque: number | null;
  imageS3Key: string | null;
}

export interface SignalementSummaryResponse {
  id: number;
  matricule: string;
  marque: string | null;
  modele: string | null;
  couleur: string | null;
  categorie: string | null;
  motif: string;
  statut: SignalementStatus;
  photoRefKey: string | null;
}

export interface AlertDetailResponse {
  id: number;
  typeAlerte: AlertType;
  statut: AlertStatus;
  decisionMotif: string | null;
  decidedBy: number | null;
  decidedAt: string | null;
  createdAt: string;
  detection: DetectionSummaryResponse | null;
  signalement: SignalementSummaryResponse | null;
}

export interface PresignedUrlResponse {
  url: string;
  expiresAt: string;
  objectKey: string;
}

export interface UploadedMediaResponse {
  objectKey: string;
  contentType: string;
  size: number;
}

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface FieldValidationError {
  field: string;
  message: string;
}

export interface ApiErrorResponse {
  timestamp: string;
  status: number;
  error: string;
  message: string;
  path: string;
  fieldErrors: FieldValidationError[];
}

export interface AlertDecisionRequest {
  decision: AlertDecision;
  motif: string;
}

export interface SignalementResponse {
  id: number;
  matricule: string;
  marque: string | null;
  modele: string | null;
  couleur: string | null;
  categorie: string | null;
  motif: string;
  statut: SignalementStatus;
  photoRefKey: string | null;
  createdBy: number | null;
  createdAt: string;
  closedAt: string | null;
}

export interface SignalementCreateRequest {
  matricule: string;
  marque?: string | null;
  modele?: string | null;
  couleur?: string | null;
  categorie?: string | null;
  motif: string;
  photoRefKey?: string | null;
}

export interface SignalementUpdateRequest {
  matricule: string;
  marque?: string | null;
  modele?: string | null;
  couleur?: string | null;
  categorie?: string | null;
  motif: string;
  photoRefKey?: string | null;
}

export interface DetectionHistoryItemResponse {
  id: number;
  eventId: string;
  cameraId: string | null;
  cameraNom: string | null;
  capturedAt: string;
  matriculeLu: string | null;
  categorieIa: string | null;
  couleurIa: string | null;
  marqueIa: string | null;
  modeleIa: string | null;
  confianceYolo: number | null;
  confianceOcr: number | null;
  confianceMarque: number | null;
  imageS3Key: string | null;
  createdAt: string;
}

export interface AlertStatsByStatus {
  newAlerts: number;
  underReview: number;
  confirmed: number;
  dismissed: number;
}

export interface AlertStatsByType {
  vehicleMatch: number;
  attributeMismatch: number;
  lowConfidence: number;
}

export interface DashboardStatsResponse {
  totalDetections: number;
  totalAlertes: number;
  totalSignalements: number;
  activeSignalements: number;
  closedSignalements: number;
  alertesByStatus: AlertStatsByStatus;
  alertesByType: AlertStatsByType;
  generatedAt: string;
}

export enum SimulationState {
  RUNNING = "RUNNING",
  PAUSED = "PAUSED",
  STOPPED = "STOPPED",
}

export interface SimulationStartRequest {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  vehicleCount: number;
  cameras: SimulationCameraRequest[];
}

export const MAX_SIMULATION_VEHICLES = 50;

export interface SimulationCameraRequest {
  id: string;
  latitude: number;
  longitude: number;
  height: number;
  yaw: number;
  pitch: number;
  fov: number;
}

export interface SimulationRunResponse {
  id: number | null;
  scenario: string | null;
  etat: SimulationState;
  startedBy: number | null;
  startedAt: string | null;
  stoppedAt: string | null;
}

export interface AnalyzeCaptureResponse {
  event_id: string;
  camera_id: string;
  captured_at: string;
  image_s3_key: string;
  analysis: {
    categorie_ia: string | null;
    couleur_ia: string | null;
    confiance_yolo: number | null;
    matricule_lu: string | null;
    confiance_ocr: number | null;
    marque_ia: string | null;
    modele_ia: string | null;
    confiance_marque: number | null;
  };
  backend: {
    detection_id: number;
    event_id: string;
    camera_id: string;
    captured_at: string;
    matricule_lu: string | null;
    duplicate: boolean;
    alert: { alert_id: number; type_alerte: string; statut: string } | null;
  } | null;
}

