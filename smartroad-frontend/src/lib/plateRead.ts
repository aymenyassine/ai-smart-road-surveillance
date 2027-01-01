// Mirrors the complete Moroccan plate shape accepted by the existing OCR normalizer.
const COMPLETE_MOROCCAN_PLATE = /^\d{1,6}\|[أبتثجحخدذرزسشصضطظعغفقكلمنهوي]\|\d{1,2}$/;

export function isPartialPlateRead(value: string | null): boolean {
  return Boolean(value && !COMPLETE_MOROCCAN_PLATE.test(value.trim()));
}
