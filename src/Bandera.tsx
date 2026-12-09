import type { PaisCode } from "./PaisContext";

export default function Bandera({ pais, className = "h-4 w-6" }: { pais: PaisCode; className?: string }) {
  // Loveo: logo dibujado (fondo azul, letras blancas y la "v" naranja)
  if (pais === "LV") {
    return (
      <svg viewBox="0 0 30 20" className={`${className} rounded-[3px] shadow-sm ring-1 ring-black/10`} aria-hidden="true">
        <rect width="30" height="20" fill="#2b2a78" />
        <path d="M6 15 Q15 13 26 4" stroke="#f28c38" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <text x="15" y="14" textAnchor="middle" fontSize="9" fontWeight="700" fontStyle="italic" fill="#fff" fontFamily="Arial, sans-serif">
          Lv
        </text>
      </svg>
    );
  }

  const azul = pais === "HN" ? "#0073CF" : pais === "SV" ? "#0F47AF" : "#0067C6";
  return (
    <svg viewBox="0 0 30 20" className={`${className} rounded-[3px] shadow-sm ring-1 ring-black/10`} aria-hidden="true">
      <rect width="30" height="20" fill="#fff" />
      <rect width="30" height="6.67" fill={azul} />
      <rect y="13.33" width="30" height="6.67" fill={azul} />
      {pais === "HN" && (
        <g fill={azul}>
          <circle cx="15" cy="10" r="0.9" />
          <circle cx="10.5" cy="8.6" r="0.8" />
          <circle cx="10.5" cy="11.4" r="0.8" />
          <circle cx="19.5" cy="8.6" r="0.8" />
          <circle cx="19.5" cy="11.4" r="0.8" />
        </g>
      )}
      {pais === "SV" && <circle cx="15" cy="10" r="2.2" fill="#E8C547" stroke="#2E7D32" strokeWidth="0.6" />}
      {pais === "NI" && <polygon points="15,7.6 17.4,11.8 12.6,11.8" fill="#E8C547" stroke="#2E7D32" strokeWidth="0.5" />}
    </svg>
  );
}