import axios from "axios";
import type { AnalyzeCaptureResponse } from "../types/domain";

const AI_BASE_URL = import.meta.env.VITE_AI_WORKER_BASE_URL ?? "/ai";

export interface ActiveStreamInfo {
  camera_id: string;
  has_frame?: boolean;
  last_frame_at?: number | null;
}

export interface ActiveStreamsResponse {
  streams?: ActiveStreamInfo[];
  cameras?: string[];
  camera_ids?: string[];
}

export async function fetchActiveStreams(): Promise<ActiveStreamInfo[]> {
  const response = await axios.get<ActiveStreamsResponse | string[]>(
    `${AI_BASE_URL}/api/v1/stream`
  );
  const data = response.data;
  if (Array.isArray(data)) {
    return data.map((cameraId) => ({ camera_id: cameraId, has_frame: true }));
  }
  if (Array.isArray(data.streams)) {
    return data.streams;
  }
  const ids = data.camera_ids ?? data.cameras ?? [];
  return ids.map((cameraId) => ({ camera_id: cameraId, has_frame: true }));
}

export async function analyzeCapture(file: File, cameraId: string, sendToBackend = true): Promise<AnalyzeCaptureResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("camera_id", cameraId);
  form.append("send_to_backend", String(sendToBackend));
  const response = await axios.post<AnalyzeCaptureResponse>(`${AI_BASE_URL}/api/v1/analyze`, form);
  return response.data;
}
