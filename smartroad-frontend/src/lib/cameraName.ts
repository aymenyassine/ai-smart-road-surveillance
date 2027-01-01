export function formatCameraName(value: string | null | undefined): string {
  if (!value) return "Caméra non nommée";
  return value.replace(/^Simulation CAM-([a-f0-9]{4})[a-f0-9]+$/i, "Caméra simulée · $1");
}
