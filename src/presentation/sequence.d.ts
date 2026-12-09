export type DemoModule = "inicio"|"tramite"|"transferencias"|"concentracion"|"prestamos"|"inventarios"|"bajas"|"control-area"|"administracion";
export type DemoRole = "Personal de área"|"Encargado de área"|"Encargado de préstamos / Control archivístico"|"Administrador / Coordinador";
export type DemoField = {label:string;value:string;at:number;kind:string};
export type DemoScene = {id:string;module:DemoModule;view:string;duration:number;visualDuration:number;title:string;caption:string;role:DemoRole;fields:DemoField[];focus:string};
export const simulatedDate:string, subject:string, recordCode:string, series:string, area:string;
export const scenes:DemoScene[], totalDuration:number, offsets:number[];
export function frameAt(elapsed:number):{index:number;scene:DemoScene;local:number;actualLocal:number;finished:boolean};
export function fieldValue(field:DemoField,local:number):string;
export function fieldIsTyping(field:DemoField,local:number):boolean;

export function advanceElapsed(elapsed:number,delta:number,allowAdvance:boolean):number;
