import { apiClient } from "../lib/api";
import type { CameraResponse } from "../types/domain";

export async function fetchCameras(activeOnly = true): Promise<CameraResponse[]> {
  const response = await apiClient.get<CameraResponse[]>("/cameras", {
    params: { activeOnly },
  });
  return response.data;
}

export async function fetchCameraById(id: string): Promise<CameraResponse> {
  const response = await apiClient.get<CameraResponse>(
    `/cameras/${encodeURIComponent(id)}`
  );
  return response.data;
}
