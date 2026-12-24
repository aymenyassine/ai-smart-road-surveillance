import { isAxiosError } from "axios";
import { apiClient } from "../lib/api";
import type { CameraResponse, PageResponse } from "../types/domain";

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

export async function fetchCamerasPage(params?: {
  activeOnly?: boolean;
  page?: number;
  size?: number;
}): Promise<PageResponse<CameraResponse>> {
  const activeOnly = params?.activeOnly ?? false;
  const page = Math.max(0, params?.page ?? 0);
  const size = Math.max(1, params?.size ?? 10);
  try {
    const response = await apiClient.get<PageResponse<CameraResponse>>(
      "/cameras/page",
      { params: { activeOnly, page, size } },
    );
    return response.data;
  } catch (error: unknown) {
    if (!isAxiosError(error) || error.response?.status !== 404) {
      throw error;
    }
    const all = await fetchCameras(activeOnly);
    const totalElements = all.length;
    const totalPages = Math.max(1, Math.ceil(totalElements / size));
    const start = page * size;
    return {
      content: all.slice(start, start + size),
      page,
      size,
      totalElements,
      totalPages,
      first: page === 0,
      last: page + 1 >= totalPages,
    };
  }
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
