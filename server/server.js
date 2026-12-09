import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { getPool } from "./db.js";
import usuariosRoutes from "./routes/usuarios.routes.js";
import estructuraRoutes from "./routes/estructura.routes.js";
import empleadosRoutes from "./routes/empleados.routes.js";

const app = express();
const PORT = process.env.PORT || 3002;
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");

app.use(cors());
app.use(express.json());

app.get("/api/salud", async (_req, res) => {
  try {
    const pool = await getPool();
    const r = await pool.request().query("SELECT COUNT(*) AS total FROM [user].usuarios_regional");
    res.json({ ok: true, total_usuarios: r.recordset[0].total });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.use("/api/usuarios", usuariosRoutes);
app.use("/api/empleados", empleadosRoutes);
app.use("/api", estructuraRoutes);

app.use("/api", (_req, res) => res.status(404).json({ error: "Ruta no encontrada" }));

// La página (React ya compilado)
app.use(express.static(DIST));
app.use((_req, res) => res.sendFile(path.join(DIST, "index.html")));

app.listen(PORT, () => {
  console.log(`✅ API de Recursos Humanos corriendo en http://localhost:${PORT}`);
});