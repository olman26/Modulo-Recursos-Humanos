import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { DESDE_PORTAL, volverAlPortal } from "./portal";

/* =====================================================================
   Cierre por inactividad
   - 20 minutos sin mover el mouse, teclear, hacer clic o desplazarse
     -> regresa al portal Lotoclik (página Sistemas).
   - 1 minuto antes muestra un aviso con cuenta regresiva.
   - Si tiene la app abierta en varias pestañas, la actividad en una
     cuenta para todas.
   Para cambiar el tiempo, modifique MINUTOS.
   ===================================================================== */
const MINUTOS = 60;
const AVISO_SEG = 60;
const LIMITE_MS = MINUTOS * 60 * 1000;
const CLAVE = "rrhh_ultima_actividad";
const EVENTOS = ["mousemove", "mousedown", "keydown", "wheel", "touchstart", "scroll"] as const;

const ahora = () => Date.now();
const ultima = () => Number(localStorage.getItem(CLAVE)) || ahora();

function salir() {
  localStorage.removeItem(CLAVE);
  sessionStorage.clear();
  if (DESDE_PORTAL) volverAlPortal();
  else window.location.href = "/"; // abierto fuera del portal (PC): vuelve a la portada
}

export default function Inactividad() {
  const [restante, setRestante] = useState<number | null>(null); // segundos del aviso
  const ultimaEscritura = useRef(0);

  useEffect(() => {
    localStorage.setItem(CLAVE, String(ahora()));

    const marcar = () => {
      // Guarda como máximo una vez por segundo
      if (ahora() - ultimaEscritura.current < 1000) return;
      ultimaEscritura.current = ahora();
      localStorage.setItem(CLAVE, String(ahora()));
    };
    EVENTOS.forEach((e) => window.addEventListener(e, marcar, { passive: true }));

    const revisar = () => {
      const quedan = Math.ceil((LIMITE_MS - (ahora() - ultima())) / 1000);
      if (quedan <= 0) return salir();
      setRestante(quedan <= AVISO_SEG ? quedan : null);
    };
    const reloj = window.setInterval(revisar, 1000);
    document.addEventListener("visibilitychange", revisar);

    return () => {
      EVENTOS.forEach((e) => window.removeEventListener(e, marcar));
      window.clearInterval(reloj);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, []);

  if (restante === null) return null;

  const seguir = () => {
    localStorage.setItem(CLAVE, String(ahora()));
    setRestante(null);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-labelledby="inact-titulo">
      <div className="w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 bg-gradient-to-r from-loto-azul-oscuro to-loto-azul px-6 py-4 text-white">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-loto-naranja"><Clock size={20} /></span>
          <p id="inact-titulo" className="text-lg font-bold">¿Sigue ahí?</p>
        </div>
        <div className="px-6 py-5 text-center">
          <p className="text-sm text-slate-600">Por seguridad, su sesión se cerrará por inactividad en</p>
          <p className="my-3 font-mono text-5xl font-bold tabular-nums text-loto-naranja" aria-live="polite">{restante}s</p>
          <p className="text-xs text-slate-500">{DESDE_PORTAL ? "Regresará al portal Lotoclik." : "Regresará a la portada."}</p>
        </div>
        <div className="flex gap-2 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button type="button" onClick={salir} className="flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100">
            Salir ahora
          </button>
          <button type="button" onClick={seguir} autoFocus className="flex-1 rounded-xl bg-gradient-to-r from-loto-naranja to-loto-naranja-oscuro px-4 py-2.5 text-sm font-bold text-white shadow-md hover:brightness-105">
            Seguir trabajando
          </button>
        </div>
      </div>
    </div>
  );
}
