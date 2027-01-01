import { HistoryStatsPanel } from "../../components/HistoryStatsPanel";

export function AdminHistoryPage() {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="min-w-0 space-y-1">
          <p className="type-eyebrow text-muted-foreground">
            ADMINISTRATEUR · ANALYSE
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Historique et statistiques
          </h1>
          <p className="text-sm text-muted-foreground text-pretty">
            Indicateurs, détections et captures conservées.
          </p>
        </div>
      </header>
      <HistoryStatsPanel />
    </div>
  );
}
