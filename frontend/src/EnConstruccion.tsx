import { Link } from "react-router-dom";
import { Hammer } from "lucide-react";

export default function EnConstruccion({ titulo }: { titulo: string }) {
  return (
    <div className="grid place-items-center rounded-3xl border border-dashed border-slate-300 bg-white py-24 text-center">
      <Hammer size={40} className="text-loto-naranja" />
      <h1 className="mt-4 text-2xl font-bold text-loto-azul-oscuro">{titulo}</h1>
      <p className="mt-2 text-slate-500">Este módulo está en construcción.</p>
      <Link to="/" className="mt-6 rounded-lg bg-loto-azul px-5 py-2.5 text-sm font-semibold text-white hover:bg-loto-azul-oscuro">
        Volver al inicio
      </Link>
    </div>
  );
}