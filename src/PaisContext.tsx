import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";

export type PaisCode = "HN" | "SV" | "NI" | "LV";

export const PAISES: Record<PaisCode, { nombre: string; bandera: string }> = {
  HN: { nombre: "Honduras", bandera: "🇭🇳" },
  SV: { nombre: "El Salvador", bandera: "🇸🇻" },
  NI: { nombre: "Nicaragua", bandera: "🇳🇮" },
  LV: { nombre: "Loveo", bandera: "" },
};

interface PaisContextType {
  pais: PaisCode;
  setPais: (p: PaisCode) => void;
}

const PaisContext = createContext<PaisContextType | null>(null);

export function PaisProvider({ children }: { children: ReactNode }) {
  const [pais, setPais] = useState<PaisCode>("HN");
  return <PaisContext.Provider value={{ pais, setPais }}>{children}</PaisContext.Provider>;
}

export function usePais() {
  const ctx = useContext(PaisContext);
  if (!ctx) throw new Error("usePais debe usarse dentro de PaisProvider");
  return ctx;
}