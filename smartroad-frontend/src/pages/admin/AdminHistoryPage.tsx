import { HistoryStatsPanel } from "../../components/HistoryStatsPanel";
import "../operator/passages.css";

export function AdminHistoryPage() {
  return (
    <div className="passages-page"><header className="console-heading"><h1>Passages et statistiques</h1></header><HistoryStatsPanel /></div>
  );
}
