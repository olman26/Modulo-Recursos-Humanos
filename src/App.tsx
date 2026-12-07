import { BrowserRouter, Routes, Route } from "react-router-dom";
import { PaisProvider } from "./PaisContext";
import Layout from "./Layout";
import Inicio from "./Inicio";
import NuevoIngreso from "./NuevoIngreso";
import EnConstruccion from "./EnConstruccion";
import EstructuraOrganizacional from "./EstructuraOrganizacional";
import ConsultaEmpleados from "./ConsultaEmpleados";

export default function App() {
  return (
    <BrowserRouter>
      <PaisProvider>
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route element={<Layout />}>
            <Route path="/nuevo-ingreso" element={<NuevoIngreso />} />
            <Route path="/empleados" element={<EnConstruccion titulo="Consulta de Empleados" />} />
            <Route path="/horas-extra" element={<EnConstruccion titulo="Reporte Horas Extra" />} />
            <Route path="/estructura" element={<EstructuraOrganizacional />} />
            <Route path="/estructura" element={<ConsultaEmpleados />} />

            <Route path="*" element={<EnConstruccion titulo="Página no encontrada" />} />
          </Route>
        </Routes>
      </PaisProvider>
    </BrowserRouter>
  );
}