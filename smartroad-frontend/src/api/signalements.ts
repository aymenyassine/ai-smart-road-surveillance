import { apiClient } from "../lib/api";
import type {
  PageResponse,
  SignalementCreateRequest,
  SignalementResponse,
  SignalementStatus,
  SignalementUpdateRequest,
} from "../types/domain";

export interface FetchSignalementsParams {
  statut?: SignalementStatus;
  matricule?: string;
  page?: number;
  size?: number;
}

export async function fetchSignalements(
  params?: FetchSignalementsParams
): Promise<PageResponse<SignalementResponse>> {
  const response = await apiClient.get<PageResponse<SignalementResponse>>(
    "/signalements",
    { params }
  );
  return response.data;
}

export async function createSignalement(
  request: SignalementCreateRequest
): Promise<SignalementResponse> {
  const response = await apiClient.post<SignalementResponse>(
    "/signalements",
    request
  );
  return response.data;
}

export async function updateSignalement(
  id: number,
  request: SignalementUpdateRequest
): Promise<SignalementResponse> {
  const response = await apiClient.put<SignalementResponse>(
    `/signalements/${id}`,
    request
  );
  return response.data;
}

export async function closeSignalement(
  id: number
): Promise<SignalementResponse> {
  const response = await apiClient.post<SignalementResponse>(
    `/signalements/${id}/close`
  );
  return response.data;
}
