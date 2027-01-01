import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Image as ImageIcon } from "lucide-react";
import { fetchDetectionCaptureUrl } from "../api/media";

interface CaptureThumbnailProps {
  detectionId: number | null;
  hasImage?: boolean;
  label: string;
  onOpen: () => void;
  className: string;
}

export function CaptureThumbnail({ detectionId, hasImage = true, label, onOpen, className }: CaptureThumbnailProps) {
  const [imageError, setImageError] = useState(false);
  const available = detectionId !== null && hasImage;
  const capture = useQuery({
    queryKey: ["detection-capture-url", detectionId],
    queryFn: () => fetchDetectionCaptureUrl(detectionId!),
    enabled: available,
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => setImageError(false), [capture.data?.url]);

  return <button type="button" className={className} disabled={!available} onClick={onOpen} aria-label={label}>
    {available && capture.data && !imageError
      ? <img src={capture.data.url} alt="" loading="lazy" onError={() => setImageError(true)} />
      : <span><ImageIcon size={18} aria-hidden="true" />{available && capture.isLoading ? "Chargement…" : "Sans capture"}</span>}
  </button>;
}
