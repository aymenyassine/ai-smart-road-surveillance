import { apiClient } from "../lib/api";
import type {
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
