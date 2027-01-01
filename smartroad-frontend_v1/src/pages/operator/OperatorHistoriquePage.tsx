import { HistoryStatsPanel } from "../../components/HistoryStatsPanel";

export function OperatorHistoriquePage() {
  return (
    <>
      <header className="page-heading">
        <div>
          <span className="eyebrow">OPÉRATEUR · HISTORIQUE</span>
          <h1>Historique & statistiques</h1>
          <p>
            Consultez l'archive complète des passages analysés par l'IA et les
            indicateurs de performance de la surveillance.
          </p>
        </div>
      </header>
      <HistoryStatsPanel />
    </>
  );
}
