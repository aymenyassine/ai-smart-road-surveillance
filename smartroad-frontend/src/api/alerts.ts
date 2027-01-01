import { apiClient } from "../lib/api";
import type {
  AlertDecisionRequest,
  AlertDetailResponse,
  AlertListItemResponse,
  AlertStatus,
  AlertType,
  PageResponse,
} from "../types/domain";

export interface FetchAlertsParams {
  statut?: AlertStatus;
  typeAlerte?: AlertType;
  page?: number;
  size?: number;
}

export async function fetchAlerts(
  params?: FetchAlertsParams
): Promise<PageResponse<AlertListItemResponse>> {
  const response = await apiClient.get<PageResponse<AlertListItemResponse>>(
    "/alerts",
    { params }
  );
  return response.data;
}

export async function fetchAlertDetail(
  id: number
): Promise<AlertDetailResponse> {
  const response = await apiClient.get<AlertDetailResponse>(`/alerts/${id}`);
  return response.data;
}

export async function startAlertReview(
  id: number
): Promise<AlertDetailResponse> {
  const response = await apiClient.post<AlertDetailResponse>(
    `/alerts/${id}/review`
  );
  return response.data;
}

export async function decideAlert(
  id: number,
  request: AlertDecisionRequest
): Promise<AlertDetailResponse> {
  const response = await apiClient.post<AlertDetailResponse>(
    `/alerts/${id}/decision`,
    request
  );
  return response.data;
}

