import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getPool } from "./db.js";
import usuariosRoutes from "./routes/usuarios.routes.js";
import estructuraRoutes from "./routes/estructura.routes.js";
import empleadosRoutes from "./routes/empleados.routes.js";
import nuevoIngresoRoutes from "./routes/nuevoingreso.routes.js";
import accesosRoutes from "./routes/accesos.routes.js";

const app = express();
const PORT = process.env.PORT || 3002;
const aqui = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(aqui, "..", "dist"); // pantallas compiladas (npm.cmd run build)

app.use(cors());
app.use(express.json());

// Prueba de conexión: /api/salud
app.get("/api/salud", async (_req, res) => {
  try {
    const pool = await getPool();
    const r = await pool.request().query("SELECT COUNT(*) AS total FROM [user].usuarios_regional");
    res.json({ ok: true, total_usuarios: r.recordset[0].total });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Rutas de la API
app.use("/api/usuarios", usuariosRoutes);    // Nuevo Ingreso
app.use("/api/nuevo-ingreso", nuevoIngresoRoutes); // Nuevo Ingreso (último código, jefes, guardar)
app.use("/api/empleados", empleadosRoutes);  // Consulta de Empleados
app.use("/api", estructuraRoutes);           // Áreas y Departamentos
app.use("/api/accesos", accesosRoutes);          // Permisos por país (module 4)

// Ruta de API que no existe
app.use("/api", (_req, res) => res.status(404).json({ error: "Ruta no encontrada" }));

// Pantallas de React (en Azure). Cualquier otra ruta devuelve index.html
if (existsSync(DIST)) {
  app.use(express.static(DIST));
  app.use((_req, res) => res.sendFile(path.join(DIST, "index.html")));
} else {
  app.use((_req, res) => res.status(404).send("Falta la carpeta dist. Ejecute: npm.cmd run build"));
}

const servidor = app.listen(PORT, () => {
  console.log(`✅ API de Recursos Humanos corriendo en http://localhost:${PORT}`);
  console.log(existsSync(DIST) ? "   Pantallas servidas desde /dist" : "   (sin carpeta dist: use npm.cmd run dev para las pantallas)");
});

servidor.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`❌ El puerto ${PORT} ya está ocupado por otro servidor viejo.`);
    console.error(`   Ejecute:  netstat -ano | findstr :${PORT}   y luego   taskkill /PID <número> /F`);
  } else {
    console.error("❌ No se pudo iniciar el servidor:", err.message);
  }
  process.exit(1);
});
