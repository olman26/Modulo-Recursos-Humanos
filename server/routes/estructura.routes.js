import { Router } from "express";
import { getPool, sql } from "../db.js";

const router = Router();



const PAISES_VALIDOS = ["HN", "SV", "NIC", "LV"];
const MAX = 150;

const texto = (v) => (typeof v === "string" ? v.trim() : "");
const idValido = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};


function falla(res, err, accion) {
  console.error(`Error al ${accion}:`, err);
  if (err?.number === 2627 || err?.number === 2601)
    return res.status(409).json({ mensaje: "Ya existe un registro con ese nombre." });
  if (err?.number === 547)
    return res.status(409).json({ mensaje: "No se puede: el registro está relacionado con otros datos." });
  return res.status(500).json({ mensaje: `No se pudo ${accion}: ${err.message}` });
}

function validar(pais, name, usuario) {
  if (!PAISES_VALIDOS.includes(pais)) return "País inválido.";
  if (!name) return "El nombre es obligatorio.";
  if (name.length > MAX) return `El nombre no puede pasar de ${MAX} caracteres.`;
  if (!usuario) return "Falta el usuario.";
  return null;
}


router.get("/areas", async (req, res) => {
  const pais = texto(req.query.pais);
  if (!PAISES_VALIDOS.includes(pais)) return res.status(400).json({ mensaje: "País inválido." });
  try {
    const pool = await getPool();
    const r = await pool.request().input("pais", sql.VarChar(3), pais).query(`
      SELECT a.id_area, a.pais, a.name, a.Created, a.CreatedBy, a.Modified, a.ModifiedBy,
             (SELECT COUNT(*) FROM [user].departments d WHERE d.id_area = a.id_area) AS total_departamentos
      FROM [user].areas a
      WHERE a.pais = @pais
      ORDER BY a.name;`);
    res.json(r.recordset);
  } catch (err) {
    falla(res, err, "cargar las áreas");
  }
});

router.post("/areas", async (req, res) => {
  const pais = texto(req.body?.pais);
  const name = texto(req.body?.name);
  const usuario = texto(req.body?.usuario);
  const error = validar(pais, name, usuario);
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const pool = await getPool();
    const existe = await pool.request()
      .input("pais", sql.VarChar(3), pais)
      .input("name", sql.NVarChar(MAX), name)
      .query(`SELECT TOP 1 1 AS x FROM [user].areas WHERE pais = @pais AND name = @name;`);
    if (existe.recordset.length)
      return res.status(409).json({ mensaje: `Ya existe el área "${name}".` });

    await pool.request()
      .input("pais", sql.VarChar(3), pais)
      .input("name", sql.NVarChar(MAX), name)
      .input("usuario", sql.NVarChar(MAX), usuario)
      .query(`INSERT INTO [user].areas (pais, name, Created, CreatedBy)
              VALUES (@pais, @name, SYSDATETIME(), @usuario);`);
    res.status(201).json({ mensaje: "Área creada." });
  } catch (err) {
    falla(res, err, "crear el área");
  }
});

router.put("/areas/:id", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = texto(req.body?.pais);
  const name = texto(req.body?.name);
  const usuario = texto(req.body?.usuario);
  if (!id) return res.status(400).json({ mensaje: "Id inválido." });
  const error = validar(pais, name, usuario);
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const pool = await getPool();
    const existe = await pool.request()
      .input("id", sql.Int, id)
      .input("pais", sql.VarChar(3), pais)
      .input("name", sql.NVarChar(MAX), name)
      .query(`SELECT TOP 1 1 AS x FROM [user].areas WHERE pais = @pais AND name = @name AND id_area <> @id;`);
    if (existe.recordset.length)
      return res.status(409).json({ mensaje: `Ya existe el área "${name}".` });

    const r = await pool.request()
      .input("id", sql.Int, id)
      .input("pais", sql.VarChar(3), pais)
      .input("name", sql.NVarChar(MAX), name)
      .input("usuario", sql.NVarChar(MAX), usuario)
      .query(`UPDATE [user].areas SET name = @name, Modified = SYSDATETIME(), ModifiedBy = @usuario
              WHERE id_area = @id AND pais = @pais;`);
    if (!r.rowsAffected[0]) return res.status(404).json({ mensaje: "No se encontró el área." });
    res.json({ mensaje: "Área actualizada." });
  } catch (err) {
    falla(res, err, "actualizar el área");
  }
});

router.delete("/areas/:id", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = texto(req.query.pais);
  if (!id || !PAISES_VALIDOS.includes(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const pool = await getPool();
    const deps = await pool.request()
      .input("id", sql.Int, id)
      .query(`SELECT COUNT(*) AS total FROM [user].departments WHERE id_area = @id;`);
    const total = deps.recordset[0].total;
    if (total > 0)
      return res.status(409).json({
        mensaje: `No se puede eliminar: el área tiene ${total} departamento(s). Elimínalos primero.`,
      });

    const r = await pool.request()
      .input("id", sql.Int, id)
      .input("pais", sql.VarChar(3), pais)
      .query(`DELETE FROM [user].areas WHERE id_area = @id AND pais = @pais;`);
    if (!r.rowsAffected[0]) return res.status(404).json({ mensaje: "No se encontró el área." });
    res.json({ mensaje: "Área eliminada." });
  } catch (err) {
    falla(res, err, "eliminar el área");
  }
});

/* ===================== DEPARTAMENTOS ===================== */
async function validarDepartamento(pool, pais, name, id_area, usuario) {
  const error = validar(pais, name, usuario);
  if (error) return error;
  if (!id_area) return "Selecciona un área.";
  const area = await pool.request()
    .input("id_area", sql.Int, id_area)
    .input("pais", sql.VarChar(3), pais)
    .query(`SELECT TOP 1 1 AS x FROM [user].areas WHERE id_area = @id_area AND pais = @pais;`);
  if (!area.recordset.length) return "El área seleccionada no existe.";
  return null;
}

router.get("/departamentos", async (req, res) => {
  const pais = texto(req.query.pais);
  if (!PAISES_VALIDOS.includes(pais)) return res.status(400).json({ mensaje: "País inválido." });
  try {
    const pool = await getPool();
    const r = await pool.request().input("pais", sql.VarChar(3), pais).query(`
      SELECT d.id_department, d.pais, d.id_area, a.name AS area_name, d.name,
             d.Created, d.CreatedBy, d.Modified, d.ModifiedBy
      FROM [user].departments d
      LEFT JOIN [user].areas a ON a.id_area = d.id_area
      WHERE d.pais = @pais
      ORDER BY d.name;`);
    res.json(r.recordset);
  } catch (err) {
    falla(res, err, "cargar los departamentos");
  }
});

router.post("/departamentos", async (req, res) => {
  const pais = texto(req.body?.pais);
  const name = texto(req.body?.name);
  const id_area = idValido(req.body?.id_area);
  const usuario = texto(req.body?.usuario);
  try {
    const pool = await getPool();
    const error = await validarDepartamento(pool, pais, name, id_area, usuario);
    if (error) return res.status(400).json({ mensaje: error });

    const existe = await pool.request()
      .input("pais", sql.VarChar(3), pais)
      .input("id_area", sql.Int, id_area)
      .input("name", sql.NVarChar(MAX), name)
      .query(`SELECT TOP 1 1 AS x FROM [user].departments WHERE pais = @pais AND id_area = @id_area AND name = @name;`);
    if (existe.recordset.length)
      return res.status(409).json({ mensaje: `Ya existe el departamento "${name}" en esa área.` });

    await pool.request()
      .input("pais", sql.VarChar(3), pais)
      .input("id_area", sql.Int, id_area)
      .input("name", sql.NVarChar(MAX), name)
      .input("usuario", sql.NVarChar(MAX), usuario)
      .query(`INSERT INTO [user].departments (pais, id_area, name, Created, CreatedBy)
              VALUES (@pais, @id_area, @name, SYSDATETIME(), @usuario);`);
    res.status(201).json({ mensaje: "Departamento creado." });
  } catch (err) {
    falla(res, err, "crear el departamento");
  }
});

router.put("/departamentos/:id", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = texto(req.body?.pais);
  const name = texto(req.body?.name);
  const id_area = idValido(req.body?.id_area);
  const usuario = texto(req.body?.usuario);
  if (!id) return res.status(400).json({ mensaje: "Id inválido." });
  try {
    const pool = await getPool();
    const error = await validarDepartamento(pool, pais, name, id_area, usuario);
    if (error) return res.status(400).json({ mensaje: error });

    const existe = await pool.request()
      .input("id", sql.Int, id)
      .input("pais", sql.VarChar(3), pais)
      .input("id_area", sql.Int, id_area)
      .input("name", sql.NVarChar(MAX), name)
      .query(`SELECT TOP 1 1 AS x FROM [user].departments
              WHERE pais = @pais AND id_area = @id_area AND name = @name AND id_department <> @id;`);
    if (existe.recordset.length)
      return res.status(409).json({ mensaje: `Ya existe el departamento "${name}" en esa área.` });

    const r = await pool.request()
      .input("id", sql.Int, id)
      .input("pais", sql.VarChar(3), pais)
      .input("id_area", sql.Int, id_area)
      .input("name", sql.NVarChar(MAX), name)
      .input("usuario", sql.NVarChar(MAX), usuario)
      .query(`UPDATE [user].departments
              SET id_area = @id_area, name = @name, Modified = SYSDATETIME(), ModifiedBy = @usuario
              WHERE id_department = @id AND pais = @pais;`);
    if (!r.rowsAffected[0]) return res.status(404).json({ mensaje: "No se encontró el departamento." });
    res.json({ mensaje: "Departamento actualizado." });
  } catch (err) {
    falla(res, err, "actualizar el departamento");
  }
});

router.delete("/departamentos/:id", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = texto(req.query.pais);
  if (!id || !PAISES_VALIDOS.includes(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const pool = await getPool();
    const r = await pool.request()
      .input("id", sql.Int, id)
      .input("pais", sql.VarChar(3), pais)
      .query(`DELETE FROM [user].departments WHERE id_department = @id AND pais = @pais;`);
    if (!r.rowsAffected[0]) return res.status(404).json({ mensaje: "No se encontró el departamento." });
    res.json({ mensaje: "Departamento eliminado." });
  } catch (err) {
    falla(res, err, "eliminar el departamento");
  }
});

export default router;