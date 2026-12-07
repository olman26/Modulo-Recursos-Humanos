import "dotenv/config";
import express from "express";
import cors from "cors";
import { getPool } from "./db.js";
import usuariosRoutes from "./routes/usuarios.routes.js";
import estructuraRoutes from "./routes/estructura.routes.js";

const app = express();
const PORT = process.env.PORT || 3002;

app.use(cors());
app.use(express.json());

// Prueba de conexión: http://localhost:3002/api/salud
app.get("/api/salud", async (_req, res) => {
  try {
    const pool = await getPool();
    const r = await pool.request().query("SELECT COUNT(*) AS total FROM [user].usuarios_regional");
    res.json({ ok: true, total_usuarios: r.recordset[0].total });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Rutas
app.use("/api/usuarios", usuariosRoutes);   // Nuevo Ingreso
app.use("/api", estructuraRoutes);          // Áreas y Departamentos

// Cualquier otra ruta
app.use((_req, res) => {
  res.status(404).json({ error: "Ruta no encontrada" });
});

app.listen(PORT, () => {
  console.log(`✅ API de Recursos Humanos corriendo en http://localhost:${PORT}`);
});