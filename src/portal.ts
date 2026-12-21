const PANTALLAS = ["nuevo-ingreso", "empleados", "estructura"];
const primero = window.location.pathname.split("/")[1] ?? "";

export const PREFIJO_PORTAL = primero && !PANTALLAS.includes(primero) && !primero.includes(".") ? `/${primero}` : "";
export const DESDE_PORTAL = PREFIJO_PORTAL !== "";

export const recurso = (archivo: string) => `${PREFIJO_PORTAL}/${archivo.replace(/^\//, "")}`;

export function volverAlPortal() {
  window.location.href = "/sistemas";
}