import { HistoryStatsPanel } from "../../components/HistoryStatsPanel";

export function OperatorHistoriquePage() {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="min-w-0 space-y-1">
          <p className="type-eyebrow text-muted-foreground">
            OPÉRATEUR · HISTORIQUE
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Historique &amp; statistiques
          </h1>
          <p className="text-sm text-muted-foreground text-pretty">
            Consultez l&apos;archive complète des passages analysés par l&apos;IA et
            les indicateurs de performance de la surveillance.
          </p>
        </div>
      </header>
      <HistoryStatsPanel />
    </div>
  );
}
