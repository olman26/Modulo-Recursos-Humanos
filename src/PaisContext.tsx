import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

export type PaisCode = "HN" | "SV" | "NI" | "LV";

export const PAISES: Record<PaisCode, { nombre: string; bandera: string }> = {
  HN: { nombre: "Honduras", bandera: "🇭🇳" },
  SV: { nombre: "El Salvador", bandera: "🇸🇻" },
  NI: { nombre: "Nicaragua", bandera: "🇳🇮" },
  LV: { nombre: "Loveo", bandera: "" },
};

/* =====================================================================
   ACCESOS con el portal Lotoclik (module_id 4)
   El servidor identifica al usuario con la credencial del portal y lee
   sus roles: Administrador -> todos · AdminHN -> HN y Loveo ·
   AdminSV -> SV · AdminNI -> NI
   ===================================================================== */
const API_URL = import.meta.env.DEV ? "http://localhost:3002/api" : "/api";
const GUARDADO = "rrhh_pais";

export type EstadoAcceso = "cargando" | "listo" | "sin-acceso" | "sin-portal" | "error";

interface PaisContextType {
  pais: PaisCode;
  setPais: (p: PaisCode) => void;
  permitidos: PaisCode[];
  opciones: string[];
  estado: EstadoAcceso;
  mensaje: string;
  correo: string;
  nombre: string;
  reintentar: () => void;
}

const PaisContext = createContext<PaisContextType | null>(null);

type RespuestaAccesos = { correo?: string; nombre?: string; paises?: string[]; opciones?: string[]; codigo?: string; mensaje?: string };

const leerGuardado = (): PaisCode | null => {
  const v = sessionStorage.getItem(GUARDADO);
  return v && v in PAISES ? (v as PaisCode) : null;
};

export function PaisProvider({ children }: { children: ReactNode }) {
  const [pais, setPaisInterno] = useState<PaisCode>(() => leerGuardado() ?? "HN");
  const [permitidos, setPermitidos] = useState<PaisCode[]>([]);
  const [opciones, setOpciones] = useState<string[]>([]);
  const [estado, setEstado] = useState<EstadoAcceso>("cargando");
  const [mensaje, setMensaje] = useState("");
  const [correo, setCorreo] = useState("");
  const [nombre, setNombre] = useState("");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setEstado("cargando");
      setMensaje("");
      try {
        const r = await fetch(`${API_URL}/accesos`, { headers: { Accept: "application/json" } });
        const datos = (await r.json().catch(() => ({}))) as RespuestaAccesos;
        if (!vivo) return;
        if (datos.correo) setCorreo(datos.correo);
        if (r.status === 401) {
          setEstado("sin-portal");
          setMensaje(datos.mensaje || "Entre al Módulo de Recursos Humanos desde el portal Lotoclik.");
          return;
        }
        if (r.status === 403) {
          setEstado("sin-acceso");
          setMensaje(datos.mensaje || "Su usuario no tiene acceso a este módulo. Solicítelo al administrador del portal.");
          return;
        }
        if (!r.ok) throw new Error(datos.mensaje || `Error ${r.status}`);

        const lista = (datos.paises ?? []).filter((p): p is PaisCode => p in PAISES);
        setNombre(datos.nombre ?? "");
        setPermitidos(lista);
        setOpciones(datos.opciones ?? []);
        if (!lista.length) {
          setEstado("sin-acceso");
          setMensaje("Su usuario no tiene un rol en este módulo. Solicítelo al administrador del portal.");
          return;
        }
        setPaisInterno((actual) => (lista.includes(actual) ? actual : lista[0]));
        setEstado("listo");
      } catch (e) {
        if (!vivo) return;
        setEstado("error");
        setMensaje(`No se pudieron validar los accesos: ${e instanceof Error ? e.message : String(e)}`);
      }
    })();
    return () => { vivo = false; };
  }, [intento]);

  useEffect(() => { sessionStorage.setItem(GUARDADO, pais); }, [pais]);

  // Solo deja cambiar a un país permitido
  const setPais = useCallback((p: PaisCode) => {
    if (permitidos.includes(p)) setPaisInterno(p);
  }, [permitidos]);

  const reintentar = useCallback(() => setIntento((n) => n + 1), []);

  return (
    <PaisContext.Provider value={{ pais, setPais, permitidos, opciones, estado, mensaje, correo, nombre, reintentar }}>
      {children}
    </PaisContext.Provider>
  );
}

export function usePais() {
  const ctx = useContext(PaisContext);
  if (!ctx) throw new Error("usePais debe usarse dentro de PaisProvider");
  return ctx;
}
