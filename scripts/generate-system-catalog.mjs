import {readdirSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {execFileSync} from 'node:child_process';
let revision=process.env.RENDER_GIT_COMMIT||'';
if(!revision){try{revision=execFileSync('git',['rev-parse','HEAD'],{cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8'}).trim();}catch{}}
if(!/^[a-f0-9]{40}$/i.test(revision))revision='main';
const root=fileURLToPath(new URL('../',import.meta.url));
const known=new Map([["src/HomeDashboard.tsx","Inicio","Indicadores, pendientes operativos y seguimiento"],["src/App.tsx","Navegación y drawer","Barra lateral, navegación móvil, acceso por rol y selección de módulos"],["src/HomeHeaderTools.tsx","Notificaciones y encabezado","Herramientas del encabezado y acceso a notificaciones"],["src/UserManualPanel.tsx","Manual","Consulta de instrucciones de uso"],["src/GuidedTour.tsx","Recorrido guiado","Orientación interactiva por módulo"],["src/RecordsPanel.tsx","Archivo de trámite","Inventarios, expedientes, captura y consulta"],["src/TransfersPanel.tsx","Transferencias","Solicitudes, dictámenes y recepción"],["src/ConcentrationPanel.tsx","Concentración","Consulta, ubicación y disponibilidad"],["src/LoansPanel.tsx","Préstamos","Registro, devolución, historial y reportes"],["src/InventoriesPanel.tsx","Inventarios Excel","Selección y exportación de inventarios"],["src/DisposalsPanel.tsx","Bajas","Propuestas, dictámenes y seguimiento"],["src/AdminPanel.tsx","Administración","Usuarios, permisos, áreas y pruebas"],["src/AreaControlPanel.tsx","Control de área","Seguimiento operativo por área"],["src/api.ts","Comunicación API","Solicitudes al servidor"],["src/liveEvents.ts","Actualizaciones en vivo","Sincronización de cambios y configuración"],["src/WorkspacePreferences.tsx","Preferencias","Preferencias de interfaz"],["Backend/src/server.js","Servidor","Rutas API, middleware y publicación del frontend"],["Backend/src/auth.js","Autenticación","Inicio de sesión y control de acceso"],["Backend/src/home.js","Inicio y notificaciones","Datos de inicio y seguimiento"],["Backend/src/users.js","Usuarios","Gestión de cuentas y permisos"],["Backend/src/tramite.js","Trámite","Validaciones y persistencia de inventarios y expedientes"],["Backend/src/transfers.js","Transferencias","Flujo de solicitudes, dictámenes y modo pruebas"],["Backend/src/concentration.js","Concentración","Consulta y gestión de expedientes"],["Backend/src/loans.js","Préstamos","Registro, devolución y validaciones"],["Backend/src/loan-timing.js","Horario de préstamos","Horario local y vencimientos"],["Backend/src/exports.js","Inventarios Excel","Exportación de inventarios"],["Backend/src/disposals.js","Bajas","Propuestas y dictámenes"],["Backend/src/disposal-availability.js","Reserva por baja","Disponibilidad de expedientes con propuesta pendiente"],["Backend/src/catalogs.js","Catálogos","Consulta de catálogos"],["Backend/src/admin-catalog.js","Administración de catálogos","Configuración administrativa"],["Backend/src/physical-layout.js","Ubicación física","Reglas de ubicación"],["Backend/src/area-control.js","Control de área","Seguimiento por área"],["Backend/src/live-events.js","Actualizaciones","Eventos de cambios"],["Backend/src/trash-retention.js","Papelera","Retención de registros eliminados"],["Backend/src/config/database.js","Conexión MySQL","Conexión del servidor a la base de datos"]].map(([path,name,description])=>[path,{name,description}]));
export function generate(){
 const result=[];
 function walk(dir,layer){
 for(const entry of readdirSync(join(root,dir),{withFileTypes:true})){
 const path=dir+'/'+entry.name;
 if(entry.isDirectory()){walk(path,layer);continue;}
 if(!/\.(tsx?|js|jsx)$/.test(path)||/\.d\.ts$/.test(path)||path==='src/systemCatalog.generated.ts')continue;
 const source=ts.createSourceFile(path,readFileSync(join(root,path),'utf8'),ts.ScriptTarget.Latest,true);
 const functions=[];
 function add(node,name,kind){const line=source.getLineAndCharacterOfPosition(node.getStart(source)).line+1;const endLine=source.getLineAndCharacterOfPosition(Math.max(node.getStart(source),node.getEnd()-1)).line+1;functions.push({name,kind,line,endLine});}
 function visit(node){
 if(ts.isFunctionDeclaration(node)&&node.name)add(node,node.name.text,'Función');
 if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&node.initializer&&(ts.isArrowFunction(node.initializer)||ts.isFunctionExpression(node.initializer)))add(node,node.name.text,'Función');
 if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&/^(get|post|put|patch|delete)$/.test(node.expression.name.text)&&node.arguments[0]&&ts.isStringLiteral(node.arguments[0])&&/Router$|^app$/.test(node.expression.expression.getText(source)))add(node,node.expression.name.text.toUpperCase()+' '+node.arguments[0].text,'Ruta HTTP');
 if((ts.isMethodDeclaration(node)||ts.isGetAccessorDeclaration(node)||ts.isSetAccessorDeclaration(node))&&node.name&&node.body)add(node,node.name.getText(source),'Método');
 if(ts.isPropertyAssignment(node)&& (ts.isArrowFunction(node.initializer)||ts.isFunctionExpression(node.initializer)))add(node,node.name.getText(source),'Función');
 ts.forEachChild(node,visit);
 }
 visit(source);
 const info=known.get(path)||{name:entry.name,description:'Archivo de '+(layer==='frontend'?'interfaz':'servicios')+' del sistema.'};
 result.push({path,layer,...info,functions});
 }}
 walk('src','frontend');walk('Backend/src','backend');
 return result.sort((a,b)=>a.path.localeCompare(b.path));
}
const result=generate();
writeFileSync(join(root,'src/systemCatalog.generated.ts'),'export const systemCatalog: {path:string;layer:string;name:string;description:string;functions:{name:string;kind:string;line:number;endLine:number}[]}[] = '+JSON.stringify(result,null,2)+';\nexport const systemRevision = '+JSON.stringify(revision)+';\n');
console.log('Catálogo generado:',result.length,'archivos');
