import { Component, Suspense, lazy, type ReactNode } from "react";

const Intro = lazy(() => import("./ProjectIntro"));
export type ProjectIntroProps = { onExit:()=>void; onDemo:()=>void };

class IntroBoundary extends Component<{onExit:()=>void;children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    if(this.state.failed)return <main style={{padding:"2rem"}} role="alert"><h2>No se pudo abrir la presentación del proyecto.</h2><button type="button" className="button button--primary" onClick={this.props.onExit}>Volver al sistema</button></main>;
    return this.props.children;
  }
}
export default function ProjectIntroHost(props:ProjectIntroProps){
 return <IntroBoundary onExit={props.onExit}><Suspense fallback={<main style={{padding:"2rem"}} role="status">Preparando presentación del proyecto… <button type="button" className="button button--secondary" onClick={props.onExit}>Cancelar</button></main>}><Intro {...props}/></Suspense></IntroBoundary>;
}
