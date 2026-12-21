import { useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { UserPlus, Users, Network, LogOut, Menu, X, ChevronsLeft, ChevronsRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PAISES, usePais } from "./PaisContext";
import Bandera from "./Bandera";
import { DESDE_PORTAL, recurso, volverAlPortal } from "./portal";

const MENU: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "/nuevo-ingreso", label: "Nuevo Ingreso", icon: UserPlus },
  { to: "/empleados", label: "Consulta de Empleados", icon: Users },
  { to: "/estructura", label: "Estructura Organizacional", icon: Network },
];

// Nombre bonito del permiso que se muestra debajo del usuario
const ROL: Record<string, string> = {
  administrador: "Administrador regional",
  adminhn: "Administrador Honduras",
  adminsv: "Administrador El Salvador",
  adminni: "Administrador Nicaragua",
};
const clave = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export default function Layout() {
  const { pais, permitidos, estado, nombre, opciones } = usePais();
  const { pathname } = useLocation();
  const [colapsado, setColapsado] = useState(false);
  const [abiertoMovil, setAbiertoMovil] = useState(false);

  // Sin acceso validado no se entra a ninguna pantalla: vuelve a la portada
  if (estado !== "listo" || !permitidos.includes(pais)) return <Navigate to="/" replace />;

  const titulo = MENU.find((m) => m.to === pathname)?.label ?? "Página";
  const iniciales = (nombre || "?").split(" ").filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const cargo = opciones.some((o) => clave(o) === "administrador")
    ? ROL.administrador
    : opciones.map((o) => ROL[clave(o)] ?? o).join(" · ");
  const puedeCambiar = permitidos.length > 1;
  const ocultar = colapsado ? "lg:hidden" : "";

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Fondo oscuro detrás del menú en celular */}
      {abiertoMovil && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm lg:hidden" onClick={() => setAbiertoMovil(false)} />
      )}

      {/* ===== Menú lateral ===== */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col overflow-hidden bg-gradient-to-b from-loto-azul-oscuro to-[#13295a] text-white shadow-2xl transition-all duration-300
          ${colapsado ? "lg:w-20" : "lg:w-72"}
          ${abiertoMovil ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0`}
      >
        <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-loto-naranja/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-sky-400/15 blur-3xl" />

        {/* Logo */}
        <div className="relative flex h-20 items-center gap-3 px-5">
          <Link to="/" className="shrink-0" aria-label="Ir a la portada">
            <img src={recurso("logo-loto.svg")} alt="LOTO" className="h-11 w-auto drop-shadow-lg" />
          </Link>
          <div className={`leading-tight ${ocultar}`}>
            <p className="text-base font-bold">Recursos Humanos</p>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-loto-naranja">Regional</p>
          </div>
          <button onClick={() => setAbiertoMovil(false)} className="ml-auto rounded-lg p-1.5 hover:bg-white/10 lg:hidden" aria-label="Cerrar menú">
            <X size={20} />
          </button>
        </div>

        {/* País elegido */}
        <div className="relative px-4">
          <div className={`flex items-center gap-3 rounded-2xl bg-white/10 p-3 ring-1 ring-white/10 ${colapsado ? "lg:justify-center lg:p-2" : ""}`}>
            <Bandera pais={pais} className="h-5 w-7" />
            <div className={`min-w-0 flex-1 leading-tight ${ocultar}`}>
              <p className="text-[11px] uppercase tracking-wider text-blue-200">País</p>
              <p className="truncate text-sm font-semibold">{PAISES[pais].nombre}</p>
            </div>
            {puedeCambiar && (
              <Link to="/" className={`text-xs font-semibold text-loto-naranja hover:underline ${ocultar}`}>Cambiar</Link>
            )}
          </div>
        </div>

        {/* Opciones */}
        <nav className="relative mt-6 flex-1 space-y-1.5 px-3" aria-label="Menú principal">
          <p className={`mb-2 px-3 text-[11px] font-semibold uppercase tracking-widest text-blue-300/80 ${ocultar}`}>Menú</p>
          {MENU.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              title={label}
              onClick={() => setAbiertoMovil(false)}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-all ${colapsado ? "lg:justify-center" : ""} ${
                  isActive ? "bg-white text-loto-azul-oscuro shadow-lg" : "text-blue-100 hover:bg-white/10 hover:text-white"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="absolute -left-3 top-2 bottom-2 w-1.5 rounded-r-full bg-loto-naranja" />}
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition ${
                    isActive ? "bg-gradient-to-br from-loto-naranja to-loto-naranja-oscuro text-white shadow-md" : "bg-white/10 group-hover:bg-white/15"
                  }`}>
                    <Icon size={18} />
                  </span>
                  <span className={`truncate ${ocultar}`}>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Usuario y salir */}
        <div className="relative space-y-2 border-t border-white/10 p-4">
          <div className={`flex items-center gap-3 ${colapsado ? "lg:justify-center" : ""}`}>
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-loto-naranja to-loto-naranja-oscuro text-sm font-bold shadow-md">
              {iniciales}
            </div>
            <div className={`min-w-0 flex-1 leading-tight ${ocultar}`}>
              <p className="truncate text-sm font-semibold">{nombre}</p>
              <p className="truncate text-xs text-blue-200" title={cargo}>{cargo}</p>
            </div>
            {DESDE_PORTAL ? (
              <button type="button" onClick={volverAlPortal} title="Volver al portal Lotoclik" className={`rounded-lg p-2 text-blue-200 hover:bg-white/10 hover:text-white ${ocultar}`} aria-label="Volver al portal Lotoclik">
                <LogOut size={18} />
              </button>
            ) : (
              <Link to="/" title="Salir a la portada" className={`rounded-lg p-2 text-blue-200 hover:bg-white/10 hover:text-white ${ocultar}`} aria-label="Salir a la portada">
                <LogOut size={18} />
              </Link>
            )}
          </div>
          <button
            onClick={() => setColapsado(!colapsado)}
            className="hidden w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold text-blue-200 hover:bg-white/10 hover:text-white lg:flex"
            aria-label={colapsado ? "Expandir menú" : "Encoger menú"}
          >
            {colapsado ? <ChevronsRight size={18} /> : <><ChevronsLeft size={18} /> Encoger menú</>}
          </button>
        </div>
      </aside>

      {/* ===== Contenido ===== */}
      <div className={`flex min-h-screen min-w-0 flex-1 flex-col transition-all duration-300 ${colapsado ? "lg:pl-20" : "lg:pl-72"}`}>
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
          <div className="flex h-16 items-center gap-4 px-6 lg:px-8">
            <button onClick={() => setAbiertoMovil(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Abrir menú">
              <Menu size={22} />
            </button>
            <h1 className="text-lg font-bold text-slate-800">{titulo}</h1>
            <span className="ml-auto flex items-center gap-2 rounded-full bg-loto-azul-claro px-3 py-1.5 text-sm font-semibold text-loto-azul">
              <Bandera pais={pais} /> {PAISES[pais].nombre}
            </span>
          </div>
        </header>

        <main className="relative flex flex-1 flex-col p-6 lg:p-8">
          <div className="pointer-events-none absolute -right-40 bottom-0 h-96 w-96 rounded-full bg-loto-naranja/10 blur-3xl" />
          <div className="relative flex flex-1 flex-col">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
