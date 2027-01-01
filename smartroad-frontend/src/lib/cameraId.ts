/** Generate a 128-bit random identifier accepted by the existing camera API. */
export function generateCameraId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `CAM-${hex}`;
}
