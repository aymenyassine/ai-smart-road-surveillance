import { apiClient } from "../lib/api";
import type {
  DetectionHistoryItemResponse,
  PageResponse,
} from "../types/domain";

export interface FetchDetectionsParams {
  matricule?: string;
  cameraId?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}

export async function fetchDetections(
  params?: FetchDetectionsParams
): Promise<PageResponse<DetectionHistoryItemResponse>> {
  const response = await apiClient.get<
    PageResponse<DetectionHistoryItemResponse>
  >("/detections", { params });
  return response.data;
}
