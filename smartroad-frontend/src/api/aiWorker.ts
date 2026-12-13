import axios from "axios";
import type { AnalyzeCaptureResponse } from "../types/domain";

const AI_BASE_URL = import.meta.env.VITE_AI_WORKER_BASE_URL ?? "/ai";

export async function analyzeCapture(file: File, cameraId: string, sendToBackend = true): Promise<AnalyzeCaptureResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("camera_id", cameraId);
  form.append("send_to_backend", String(sendToBackend));
  const response = await axios.post<AnalyzeCaptureResponse>(`${AI_BASE_URL}/api/v1/analyze`, form);
  return response.data;
}
