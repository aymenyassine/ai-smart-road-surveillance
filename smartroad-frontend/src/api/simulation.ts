import { apiClient } from "../lib/api";
import type {
  PageResponse,
  SimulationRunResponse,
  SimulationStartRequest,
} from "../types/domain";

export interface FetchSimulationRunsParams {
  page?: number;
  size?: number;
}

export interface SimulationVehicle {
  id: string;
  plate?: string | null;
  latitude: number;
  longitude: number;
  speed?: number | null;
  angle?: number | null;
}

export interface SimulationVehiclesResponse {
  time?: number;
  finished?: boolean;
  vehicles: SimulationVehicle[];
  count?: number;
  running?: boolean;
}

export async function fetchSimulationStatus(): Promise<SimulationRunResponse> {
  const response = await apiClient.get<SimulationRunResponse>(
    "/simulation/status"
  );
  return response.data;
}

export async function fetchSimulationVehicles(): Promise<SimulationVehiclesResponse> {
  const response = await apiClient.get<SimulationVehiclesResponse>(
    "/simulation/vehicles"
  );
  return response.data;
}

export async function fetchSimulationRuns(
  params?: FetchSimulationRunsParams
): Promise<PageResponse<SimulationRunResponse>> {
  const response = await apiClient.get<PageResponse<SimulationRunResponse>>(
    "/simulation/runs",
    { params }
  );
  return response.data;
}

export async function startSimulation(
  request: SimulationStartRequest
): Promise<SimulationRunResponse> {
  const response = await apiClient.post<SimulationRunResponse>(
    "/simulation/start",
    request
  );
  return response.data;
}

export async function pauseSimulation(): Promise<SimulationRunResponse> {
  const response = await apiClient.post<SimulationRunResponse>(
    "/simulation/pause"
  );
  return response.data;
}

export async function resumeSimulation(): Promise<SimulationRunResponse> {
  const response = await apiClient.post<SimulationRunResponse>(
    "/simulation/resume"
  );
  return response.data;
}

export async function stopSimulation(): Promise<SimulationRunResponse> {
  const response = await apiClient.post<SimulationRunResponse>(
    "/simulation/stop"
  );
  return response.data;
}
