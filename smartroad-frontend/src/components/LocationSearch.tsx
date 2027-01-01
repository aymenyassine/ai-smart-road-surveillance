import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { searchLocations, type LocationSearchResult } from "../api/locations";
import { Button } from "./ui/Button";
import { FormField, Input } from "./ui/FormField";

interface LocationSearchProps {
  onSelect: (latitude: number, longitude: number) => void;
  disabled?: boolean;
}

/** Search only on explicit submission, never while typing. */
export function LocationSearch({ onSelect, disabled = false }: LocationSearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocationSearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selection, setSelection] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  const statusId = useId();

  useEffect(() => () => requestRef.current?.abort(), []);

  async function search() {
    const term = query.trim();
    if (disabled || loading || term.length < 3 || term.length > 200) return;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setResults(null);
    setError("");
    setSelection("");
    try {
      const matches = await searchLocations(term, controller.signal);
      if (!controller.signal.aborted) setResults(matches);
    } catch {
      if (!controller.signal.aborted) {
        setError("Recherche indisponible. Réessayez dans quelques instants.");
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setLoading(false);
      }
    }
  }

  function changeQuery(value: string) {
    requestRef.current?.abort();
    requestRef.current = null;
    setQuery(value);
    setLoading(false);
    setResults(null);
    setError("");
    setSelection("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    void search();
  }

  function selectLocation(location: LocationSearchResult) {
    if (disabled) return;
    onSelect(location.latitude, location.longitude);
    setSelection(location.label);
    setResults(null);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <FormField label="Rechercher un lieu" className="min-w-0 flex-1 basis-48">
          <Input
            type="search"
            placeholder="Ex. Mosquée Hassan II, Casablanca"
            autoComplete="off"
            maxLength={200}
            value={query}
            disabled={disabled}
            aria-describedby={statusId}
            onChange={(event) => changeQuery(event.target.value)}
            onKeyDown={handleKeyDown}
          />
        </FormField>
        <Button
          type="button"
          variant="secondary"
          disabled={disabled || loading || query.trim().length < 3}
          onClick={() => void search()}
          className="min-h-10"
        >
          <Search className="size-4" aria-hidden="true" />
          Rechercher
        </Button>
      </div>
      <div id={statusId} aria-live="polite" className="text-xs text-muted-foreground">
        {loading ? "Recherche en cours…" : error || (selection
          ? `Lieu sélectionné : ${selection}`
          : results?.length === 0
            ? "Aucun lieu trouvé. Essayez un nom plus précis."
            : "Saisissez au moins 3 caractères, puis lancez la recherche.")}
      </div>
      {results && results.length > 0 && (
        <ul aria-label="Lieux trouvés" className="max-h-52 overflow-y-auto rounded-md border border-border bg-card">
          {results.map((location) => (
            <li key={`${location.latitude},${location.longitude},${location.label}`} className="border-b border-border last:border-0">
              <button
                type="button"
                disabled={disabled}
                onClick={() => selectLocation(location)}
                className="w-full px-3 py-2 text-left text-sm text-foreground hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50"
              >
                {location.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Recherche © <a className="underline underline-offset-2" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>
      </p>
    </div>
  );
}
