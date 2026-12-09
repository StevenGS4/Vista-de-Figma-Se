import { Component, Suspense, lazy, type ReactNode } from "react";
import type { DemoModule } from "./sequence.js";

const Player = lazy(() => import("./Presentation"));
export type PresentationProps = {
  onExit: () => void;
  renderSidebar: (active: DemoModule, allowed: DemoModule[], collapsed: boolean) => ReactNode;
};

class PresentationBoundary extends Component<{onExit:()=>void;children:ReactNode},{failed:boolean}> {
  state = {failed:false};
  static getDerivedStateFromError() { return {failed:true}; }
  render() {
    if (this.state.failed) return <main style={{padding:"2rem"}} role="alert">
      <h2>No se pudo reproducir la demostración.</h2><p>La interfaz operativa no se ha modificado.</p>
      <button className="button button--primary" type="button" onClick={this.props.onExit}>Volver al sistema</button>
    </main>;
    return this.props.children;
  }
}
export default function PresentationHost(props:PresentationProps) {
  return <PresentationBoundary onExit={props.onExit}>
    <Suspense fallback={<main style={{padding:"2rem"}} role="status">Preparando presentación… <button type="button" className="button button--secondary" onClick={props.onExit}>Cancelar</button></main>}>
      <Player {...props}/>
    </Suspense>
  </PresentationBoundary>;
}
