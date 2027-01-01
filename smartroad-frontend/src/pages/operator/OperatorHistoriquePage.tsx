import { HistoryStatsPanel } from "../../components/HistoryStatsPanel";

export function OperatorHistoriquePage() {
  return (
    <div className="passages-page">
      <header className="console-heading"><h1>Passages et statistiques</h1></header>
      <HistoryStatsPanel />
    </div>
  );
}
