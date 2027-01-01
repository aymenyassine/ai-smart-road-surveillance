import { SimulationPanel } from "../../components/SimulationPanel";

export function AdminSimulationPage() {
  return (
    <div className="space-y-6">
      <header className="workspace-heading flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Simulation
          </h1>
          <p className="text-sm text-muted-foreground text-pretty">
            Configurez une zone de circulation, placez vos caméras et pilotez le scénario.
          </p>
        </div>
      </header>
      <SimulationPanel />
    </div>
  );
}
