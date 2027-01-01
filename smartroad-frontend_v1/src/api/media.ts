import { apiClient } from "../lib/api";
import type {
  PresignedUrlResponse,
  UploadedMediaResponse,
} from "../types/domain";

export async function fetchDetectionCaptureUrl(
  detectionId: number
): Promise<PresignedUrlResponse> {
  const response = await apiClient.get<PresignedUrlResponse>(
    `/detections/${detectionId}/capture-url`
  );
  return response.data;
}

export async function fetchSignalementPhotoUrl(
  signalementId: number
): Promise<PresignedUrlResponse> {
  const response = await apiClient.get<PresignedUrlResponse>(
    `/signalements/${signalementId}/photo-url`
  );
  return response.data;
}

export async function uploadSignalementPhoto(
  file: File
): Promise<UploadedMediaResponse> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await apiClient.post<UploadedMediaResponse>(
    "/signalements/photo",
    formData
  );
  return response.data;
}
