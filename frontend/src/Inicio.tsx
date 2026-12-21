import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Clock, Loader2, Lock, RefreshCw } from "lucide-react";
import { PAISES, usePais } from "./PaisContext";
import Bandera from "./Bandera";
import { DESDE_PORTAL, recurso, volverAlPortal } from "./portal";

const VERSION = "1.0";

const PARTICULAS = [
  { x: 8, y: 20, s: 10, c: "bg-loto-naranja", d: 0 },
  { x: 15, y: 65, s: 6, c: "bg-loto-azul", d: 1.5 },
  { x: 25, y: 35, s: 4, c: "bg-loto-naranja", d: 3 },
  { x: 32, y: 80, s: 8, c: "bg-loto-azul", d: 2 },
  { x: 70, y: 15, s: 6, c: "bg-loto-azul", d: 0.5 },
  { x: 78, y: 55, s: 10, c: "bg-loto-naranja", d: 2.5 },
  { x: 88, y: 30, s: 5, c: "bg-loto-azul", d: 1 },
  { x: 92, y: 75, s: 7, c: "bg-loto-naranja", d: 3.5 },
  { x: 50, y: 8, s: 5, c: "bg-loto-naranja", d: 4 },
  { x: 60, y: 88, s: 4, c: "bg-loto-azul", d: 1.2 },
];

function useReloj() {
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => {
    const actualizar = () => setAhora(new Date());
    actualizar();
    const id = setInterval(actualizar, 1000);
    return () => clearInterval(id);
  }, []);
  return ahora;
}

export default function Inicio() {
  const { pais, setPais, permitidos, estado, mensaje, nombre, correo, reintentar } = usePais();
  const ahora = useReloj();
  const hora = ahora?.getHours() ?? 12;
  const saludo = hora < 12 ? "Buenos días" : hora < 18 ? "Buenas tardes" : "Buenas noches";
  const fecha = ahora?.toLocaleDateString("es-HN", { weekday: "long", day: "numeric", month: "long" }) ?? "";
  const reloj = ahora?.toLocaleTimeString("es-HN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) ?? "--:--:--";
  const anio = ahora?.getFullYear();
  const listo = estado === "listo";
  const bloqueado = estado === "sin-acceso" || estado === "sin-portal" || estado === "error";
  const tituloBloqueo = estado === "sin-portal" ? "Entre desde el portal" : estado === "sin-acceso" ? "Sin acceso al módulo" : "No se pudo validar el acceso";

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-white">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[30rem] w-[30rem] rounded-full bg-loto-azul/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 top-10 h-[26rem] w-[26rem] rounded-full bg-loto-naranja/15 blur-3xl" />
      {PARTICULAS.map((p, i) => (
        <span
          key={i}
          className={`animate-particula pointer-events-none absolute rounded-full ${p.c}`}
          style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.s, height: p.s, animationDelay: `${p.d}s` }}
        />
      ))}

      <div className="relative h-1.5 bg-gradient-to-r from-loto-azul via-loto-naranja to-loto-azul" />

      <div className="relative flex justify-end px-6 pt-5 lg:px-12">
        <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white/80 px-4 py-1.5 text-sm text-slate-600 shadow-sm backdrop-blur">
          <Clock size={14} className="text-loto-naranja" />
          <span className="capitalize">{fecha}</span>
          <span className="text-slate-300">|</span>
          <span className="font-mono font-semibold tabular-nums text-loto-azul">{reloj}</span>
        </div>
      </div>

      <main className="relative flex flex-1 flex-col items-center justify-center px-6 pb-10 text-center">
        <div className="relative flex flex-col items-center">
          <img src={recurso("logo-loto.svg")} alt="LOTO ¡Te cambia la vida!" className="animate-flotar relative h-40 w-auto drop-shadow-xl md:h-48" />
          <div className="animate-sombra mt-2 h-3 w-28 rounded-full bg-slate-900/15 blur-md" />
        </div>

        <h1 className="animate-aparecer mt-6 text-4xl font-light tracking-tight text-slate-700 md:text-6xl" style={{ animationDelay: "100ms" }}>
          Módulo de <span className="font-bold text-loto-azul">Recursos</span>{" "}
          <span className="font-bold text-loto-naranja">Humanos</span>
        </h1>

        <div className="animate-aparecer mt-5" style={{ animationDelay: "250ms" }}>
          <p className="text-2xl font-semibold text-slate-600 md:text-3xl">{saludo}</p>
          <p className="mt-1 text-lg text-slate-500">{nombre || "\u00A0"}</p>
        </div>

        {estado === "cargando" && (
          <div className="animate-aparecer mt-8 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white/90 px-5 py-3 text-sm font-semibold text-slate-500 shadow-md" role="status">
            <Loader2 size={18} className="animate-spin text-loto-azul" /> Iniciando sesión...
          </div>
        )}

        {bloqueado && (
          <div className="animate-aparecer mt-8 max-w-md rounded-2xl border border-red-200 bg-red-50 px-6 py-5 text-left shadow-md" role="alert">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-100 text-red-600"><Lock size={20} /></span>
              <p className="font-bold text-red-700">{tituloBloqueo}</p>
            </div>
            <p className="mt-3 text-sm text-red-700">{mensaje}</p>
            {correo && <p className="mt-1 text-xs text-red-500">Usuario: {correo}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {estado === "error" && (
                <button type="button" onClick={reintentar} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100">
                  <RefreshCw size={15} /> Reintentar
                </button>
              )}
              {DESDE_PORTAL && (
                <button type="button" onClick={volverAlPortal} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100">
                  <ArrowLeft size={15} /> Volver al portal
                </button>
              )}
            </div>
          </div>
        )}

        {listo && (
          <>
            <div className="animate-aparecer mt-8 inline-flex flex-wrap justify-center gap-1 rounded-2xl border border-slate-200 bg-white/90 p-1.5 shadow-md backdrop-blur" style={{ animationDelay: "400ms" }}>
              {permitidos.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setPais(code)}
                  aria-pressed={pais === code}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold outline-none transition-all focus-visible:ring-2 focus-visible:ring-loto-naranja ${
                    pais === code ? "bg-loto-azul text-white shadow-md shadow-loto-azul/30" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  }`}
                >
                  <Bandera pais={code} />
                  {PAISES[code].nombre}
                </button>
              ))}
            </div>

            {/* Botón único */}
            <Link
              to="/nuevo-ingreso"
              className="animate-aparecer group relative mt-10 inline-flex items-center gap-4 overflow-hidden rounded-full bg-gradient-to-r from-loto-naranja to-loto-naranja-oscuro py-3 pl-10 pr-3 text-xl font-bold text-white shadow-2xl shadow-loto-naranja/40 transition duration-300 hover:-translate-y-1 hover:shadow-loto-naranja/60 md:text-2xl"
              style={{ animationDelay: "550ms" }}
            >
              <span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-white/30 blur-sm transition-all duration-700 group-hover:left-[120%]" />
              <span className="relative">Ingresar</span>
              <span className="relative grid h-12 w-12 place-items-center rounded-full bg-white text-loto-naranja-oscuro shadow-md transition duration-300 group-hover:translate-x-1 md:h-14 md:w-14">
                <ArrowRight size={26} strokeWidth={2.5} />
              </span>
            </Link>
          </>
        )}

        <span className="animate-aparecer mt-8 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-500" style={{ animationDelay: "650ms" }}>
          Versión {VERSION}
        </span>
      </main>

      <footer className="relative pb-5 text-center text-xs text-slate-400">
        © {anio || ""} Loterías Electrónicas de Honduras · Honduras · El Salvador · Nicaragua · Loveo
      </footer>
    </div>
  );
}
