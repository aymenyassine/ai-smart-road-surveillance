import { apiClient } from "../lib/api";
import type { CameraResponse } from "../types/domain";

export interface CameraWriteRequest {
  nom: string;
  latitude: number;
  longitude: number;
  hauteur: number;
  yaw: number;
  pitch: number;
  fov: number;
  active: boolean;
}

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

export async function createCamera(
  request: CameraWriteRequest & { id: string },
): Promise<CameraResponse> {
  const response = await apiClient.post<CameraResponse>("/cameras", request);
  return response.data;
}

export async function updateCamera(
  id: string,
  request: CameraWriteRequest,
): Promise<CameraResponse> {
  const response = await apiClient.put<CameraResponse>(
    `/cameras/${encodeURIComponent(id)}`,
    request,
  );
  return response.data;
}
