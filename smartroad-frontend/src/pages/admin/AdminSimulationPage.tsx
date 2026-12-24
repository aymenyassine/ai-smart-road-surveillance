import { SimulationPanel } from "../../components/SimulationPanel";

export function AdminSimulationPage() {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <span className="type-eyebrow text-muted-foreground">
            ADMINISTRATEUR · GODOT
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Simulation
          </h1>
          <p className="text-sm text-muted-foreground text-pretty">
            Contrôlez le scénario de circulation et consultez les runs enregistrés.
          </p>
        </div>
      </header>
      <SimulationPanel />
    </div>
  );
}
