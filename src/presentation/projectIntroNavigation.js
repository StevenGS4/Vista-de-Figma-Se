// Contenido editorial y navegación de la introducción. No utiliza datos operativos.
export const slideLabels = [
  "Presentación del proyecto",
  "Problemática y objetivo",
  "Desarrollo del proyecto",
  "Producto entregado",
  "Beneficios y demostración"
];
export function slideIndex(index,change){
  return Math.max(0,Math.min(slideLabels.length-1,index+change));
}
export function keyboardIndex(index,key){
  if(key==="ArrowRight"||key==="PageDown")return slideIndex(index,1);
  if(key==="ArrowLeft"||key==="PageUp")return slideIndex(index,-1);
  if(key==="Home")return 0;
  if(key==="End")return slideLabels.length-1;
  return index;
}
