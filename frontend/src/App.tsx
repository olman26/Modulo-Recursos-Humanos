import { BrowserRouter, Routes, Route } from "react-router-dom";
import { PaisProvider } from "./PaisContext";
import Layout from "./Layout";
import Inicio from "./Inicio";
import NuevoIngreso from "./NuevoIngreso";
import EnConstruccion from "./EnConstruccion";
import EstructuraOrganizacional from "./EstructuraOrganizacional";
import ConsultaEmpleados from "./ConsultaEmpleados";
import { PREFIJO_PORTAL } from "./portal";
import Inactividad from "./Inactividad";

export default function App() {
  return (
    <BrowserRouter basename={PREFIJO_PORTAL || undefined}>
      <PaisProvider>
        <Inactividad />
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route element={<Layout />}>
            <Route path="/nuevo-ingreso" element={<NuevoIngreso />} />
            <Route path="/empleados" element={<ConsultaEmpleados />} />
            <Route path="/estructura" element={<EstructuraOrganizacional />} />
            <Route path="*" element={<EnConstruccion titulo="Página no encontrada" />} />
          </Route>
        </Routes>
      </PaisProvider>
    </BrowserRouter>
  );
}