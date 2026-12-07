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
  confianceYolo: number | null;
  confianceOcr: number | null;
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
