import axios from "axios";
import type { SmartRoadRole } from "../auth/roles";
import { apiClient } from "../lib/api";

export interface HealthResponse {
  status: string;
  service: string;
  timestamp?: string;
  onnxruntime_version?: string;
}

export interface MeResponse {
  username: string;
  sub?: string;
  email?: string;
  roles: SmartRoadRole[];
  issuer?: string;
  audience?: string[];
  clientId?: string;
}

export async function fetchBackendHealth(): Promise<HealthResponse> {
  const response = await axios.get<HealthResponse>("/api/v1/health");
  return response.data;
}

export async function fetchAiWorkerHealth(): Promise<HealthResponse> {
  const response = await axios.get<HealthResponse>("/ai/health");
  return response.data;
}

export async function fetchCurrentUser(): Promise<MeResponse> {
  const response = await apiClient.get<MeResponse>("/me");
  return response.data;
}
