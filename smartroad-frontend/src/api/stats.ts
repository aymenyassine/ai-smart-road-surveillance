import { apiClient } from "../lib/api";
import type { DashboardStatsResponse } from "../types/domain";

export async function fetchDashboardStats(): Promise<DashboardStatsResponse> {
  const response = await apiClient.get<DashboardStatsResponse>(
    "/stats/overview"
  );
  return response.data;
}
