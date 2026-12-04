import { useLocalizedLabels } from "./interfaceLabels";
import { areas, areaName } from "./data";
import { todayInTepic } from "./tepicTime";
import { loanTiming } from "../Backend/src/loan-timing.js";
import { effectiveLoanStatus, type ArchivalLoan, type LoanItem } from "./loans";

export const emptyLoanFilters = { area:"", title:"", requester:"", folio:"", folios:"", recordYear:"", loanYear:"", month:"", from:"", to:"" };
export type LoanFilters = typeof emptyLoanFilters;
export const loanStates = ["Todos", "Activos", "Próximos a vencer", "Vencidos", "Ocultos no entregados", "Devueltos"] as const;
export type LoanView = typeof loanStates[number];

export function matchesLoanState(loan: ArchivalLoan, state: LoanView, now: Date) {
  if (state === "Todos") return true;
  const status = effectiveLoanStatus(loan, now);
  if (status === "Devuelto") return state === "Devueltos";
  if (status === "No entregado") return state === "Ocultos no entregados";
  const { overdue, upcoming } = loanTiming(loan.loanDate, loan.expectedReturnDate, now);
  if (state === "Vencidos") return overdue;
  if (state === "Próximos a vencer") return upcoming;
  return state === "Activos" && !overdue;
}

const includes = (value: string | null | undefined, query: string) => (value ?? "").toLocaleLowerCase("es-MX").includes(query.trim().toLocaleLowerCase("es-MX"));
export function matchLoanItem(item:LoanItem,f:LoanFilters){
  return includes(item.title, f.title) && (!f.recordYear || item.recordYear === f.recordYear) &&
    (!f.folios || (item.foliosCount !== undefined && item.foliosCount !== null && item.foliosCount !== "" && Number(item.foliosCount) === Number(f.folios)));
}
type LoanFilterSource = Pick<ArchivalLoan, "requestingAreaId" | "requesterName" | "folio" | "loanDate" | "items">;

export function matchLoanFilters(loan: LoanFilterSource, f: LoanFilters) {
  const items = loan.items ?? [];
  return (!f.area || f.area === loan.requestingAreaId) &&
    includes(loan.requesterName, f.requester) && includes(loan.folio, f.folio) &&
    (!f.loanYear || loan.loanDate.slice(0, 4) === f.loanYear) &&
    (!f.month || loan.loanDate.slice(5, 7) === f.month) &&
    (!f.from || loan.loanDate >= f.from) && (!f.to || loan.loanDate <= f.to) &&
    (!(f.title.trim() || f.recordYear || f.folios) || items.some(item=>matchLoanItem(item,f)));
}

export function LoanFilterFields({filters, loans, onChange, actions, hidePeople = false}: {filters:LoanFilters;loans:LoanFilterSource[];onChange:(value:LoanFilters)=>void;actions?:React.ReactNode;hidePeople?:boolean}) {
  const label = useLocalizedLabels();
  const bind = (key: keyof LoanFilters) => ({
    value:filters[key],onChange:(event:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>onChange({...filters,[key]:event.target.value}),
  });
  const years=(values:(string|undefined)[])=>[...new Set(values.filter(Boolean))].sort().reverse();
  const areaOptions=[...new Set([...areas.map(area=>area.id), ...loans.map(loan=>loan.requestingAreaId)])];
  return <div className="loan-advanced-filters">
    {!hidePeople && <label className="form-field"><span>{label("Área solicitante")}</span><select {...bind("area")}><option value="">{label("Todas")}</option>{areaOptions.map(area=><option key={area} value={area}>{areaName(area)}</option>)}</select></label>}
    <label className="form-field"><span>{label("Nombre del expediente")}</span><input type="search" {...bind("title")}/></label>
    {!hidePeople && <label className="form-field"><span>{label("Solicitante")}</span><input type="search" {...bind("requester")}/></label>}
    <label className="form-field"><span>{label("Folio de préstamo")}</span><input type="search" {...bind("folio")}/></label>
    <label className="form-field"><span>{label("Cantidad de folios")}</span><input type="number" min="0" step="1" {...bind("folios")}/></label>
    <label className="form-field"><span>{label("Año del expediente")}</span><select {...bind("recordYear")}><option value="">{label("Todos")}</option>{years(loans.flatMap(loan=>loan.items?.map(item=>item.recordYear)??[])).map(year=><option key={year}>{year}</option>)}</select></label>
    <label className="form-field"><span>{label("Año del préstamo")}</span><select {...bind("loanYear")}><option value="">{label("Todos")}</option>{years(loans.map(loan=>loan.loanDate.slice(0,4))).map(year=><option key={year}>{year}</option>)}</select></label>
    <label className="form-field"><span>{label("Mes del préstamo")}</span><select {...bind("month")}><option value="">{label("Todos")}</option>{Array.from({length:12},(_,i)=><option key={i} value={String(i+1).padStart(2,"0")}>{new Intl.DateTimeFormat("es-MX",{month:"long",timeZone:"UTC"}).format(new Date(Date.UTC(2025,i,1)))}</option>)}</select></label>
    <label className="form-field"><span>{label("Préstamo desde")}</span><input type="date" max={filters.to || todayInTepic()} {...bind("from")}/></label>
    <label className="form-field"><span>{label("Préstamo hasta")}</span><input type="date" min={filters.from || undefined} max={todayInTepic()} {...bind("to")}/></label>
    {actions}
  </div>;
}
