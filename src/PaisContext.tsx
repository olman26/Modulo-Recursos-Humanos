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
   ACCESOS (module_id = 4 en [user].options)
   Administrador -> todos · AdminHN -> HN y Loveo · AdminSV -> SV · AdminNI -> NI
   El usuario se toma del inicio de sesión de Microsoft (Azure).
   En la PC (npm run dev) se usa CORREO_DEV.
   ===================================================================== */
const API_URL = import.meta.env.DEV ? "http://localhost:3002/api" : "/api";
const CORREO_DEV = "omartinez@loto.hn";
const NOMBRE_DEV = "Olman Martinez";
const GUARDADO = "rrhh_pais";

export type EstadoAcceso = "cargando" | "listo" | "sin-acceso" | "error";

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

type Reclamo = { typ: string; val: string };
type AuthMe = { user_id?: string; user_claims?: Reclamo[] }[];

async function obtenerUsuario(): Promise<{ correo: string; nombre: string } | null> {
  try {
    const r = await fetch("/.auth/me", { credentials: "include" });
    if (r.ok) {
      const datos = (await r.json()) as AuthMe;
      const u = datos?.[0];
      const reclamo = (...tipos: string[]) => u?.user_claims?.find((c) => tipos.includes(c.typ))?.val ?? "";
      const correo = (u?.user_id || reclamo("preferred_username", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress", "email")).trim();
      if (correo) return { correo, nombre: reclamo("name") || correo.split("@")[0] };
    }
  } catch {
    /* sin inicio de sesión de Azure */
  }
  return import.meta.env.DEV ? { correo: CORREO_DEV, nombre: NOMBRE_DEV } : null;
}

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
      const u = await obtenerUsuario();
      if (!vivo) return;
      if (!u) {
        setEstado("error");
        setMensaje("No se pudo identificar al usuario. Inicie sesión con su cuenta de Microsoft.");
        return;
      }
      setCorreo(u.correo);
      setNombre(u.nombre);
      try {
        const r = await fetch(`${API_URL}/accesos?correo=${encodeURIComponent(u.correo)}`, { credentials: "include" });
        const datos = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) throw new Error(datos?.mensaje || `Error ${r.status}`);
        const lista = ((datos.paises ?? []) as string[]).filter((p): p is PaisCode => p in PAISES);
        setPermitidos(lista);
        setOpciones(datos.opciones ?? []);
        if (!lista.length) {
          setEstado("sin-acceso");
          setMensaje("Su usuario no tiene acceso al Módulo de Recursos Humanos. Solicite el permiso a TI.");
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
