import { apiClient } from "../lib/api";

export interface LocationSearchResult {
  label: string;
  latitude: number;
  longitude: number;
}

export async function searchLocations(
  query: string,
  signal: AbortSignal,
): Promise<LocationSearchResult[]> {
  const response = await apiClient.get<LocationSearchResult[]>("/locations/search", {
    params: { q: query },
    signal,
  });
  return response.data;
}
