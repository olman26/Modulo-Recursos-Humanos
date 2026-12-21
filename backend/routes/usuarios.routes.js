import { Router } from "express";
import { getPool, sql } from "../db.js";

const router = Router();

const PAISES_VALIDOS = ["HN", "SV", "NIC"];

const OBLIGATORIOS = [
  "cod_user", "name", "email", "admission_date", "area",
  "department", "position", "immediate_boss", "identification",
];

// Columnas de texto y su tamaño máximo en la tabla (0 = nvarchar(max))
const CAMPOS_TEXTO = {
  name: 255, email: 255, area_correo: 255, identification: 100, tax_number: 100,
  social_security_number: 100, genero: 100, marital_status: 100, organization: 255,
  head_office: 255, position: 255, area: 255, department: 255, category: 255,
  immediate_boss: 255, contract_type: 255, workday: 100, bank: 255, bankaccount: 255,
  address: 0, neighborhood: 255, city: 255, municipality: 255, department_geographic: 255,
  license_number: 255, type_of_vehicle: 255, fuel_type: 255,
};

const CAMPOS_FECHA = ["date_of_birth", "contract_date", "admission_date", "insure_date"];

const texto = (v) => {
  if (v === undefined || v === null) return null;
  const t = String(v).trim();
  return t === "" ? null : t;
};
const fecha = (v) => {
  const t = texto(v);
  return t && /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
};
const siNo = (v) => (v === true || v === "true" || v === 1 || v === "1" ? 1 : 0);

// POST /api/usuarios  → inserta un nuevo colaborador
router.post("/", async (req, res) => {
  const b = req.body ?? {};

  const pais = texto(b.pais);
  if (!PAISES_VALIDOS.includes(pais)) {
    return res.status(400).json({ error: "El país debe ser HN, SV o NIC." });
  }

  const faltan = OBLIGATORIOS.filter((k) => !texto(b[k]));
  if (faltan.length) {
    return res.status(400).json({ error: `Faltan campos obligatorios: ${faltan.join(", ")}` });
  }

  const codUser = Number.parseInt(b.cod_user, 10);
  if (!Number.isInteger(codUser)) {
    return res.status(400).json({ error: "El código de empleado debe ser un número." });
  }

  for (const [k, max] of Object.entries(CAMPOS_TEXTO)) {
    const v = texto(b[k]);
    if (max > 0 && v && v.length > max) {
      return res.status(400).json({ error: `El campo ${k} supera ${max} caracteres.` });
    }
  }

  let tx;
  try {
    const pool = await getPool();
    tx = new sql.Transaction(pool);
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

    // ¿Ya existe ese código en ese país?
    const duplicado = await new sql.Request(tx)
      .input("cod", sql.Int, codUser)
      .input("pais", sql.VarChar(3), pais)
      .query("SELECT TOP 1 id_usuario FROM [user].usuarios_regional WHERE cod_user = @cod AND pais = @pais");

    if (duplicado.recordset.length) {
      await tx.rollback();
      return res.status(409).json({ error: `Ya existe un colaborador con el código ${codUser} en ${pais}.` });
    }

    const r = new sql.Request(tx);
    r.input("pais", sql.VarChar(3), pais);
    r.input("cod_user", sql.Int, codUser);
    for (const [k, max] of Object.entries(CAMPOS_TEXTO)) {
      r.input(k, max > 0 ? sql.NVarChar(max) : sql.NVarChar(sql.MAX), texto(b[k]));
    }
    for (const k of CAMPOS_FECHA) r.input(k, sql.VarChar(10), fecha(b[k]));
    r.input("homeoffice", sql.Bit, siNo(b.homeoffice));
    r.input("sure", sql.Bit, siNo(b.sure));
    r.input("overtime_work", sql.Int, siNo(b.overtime_work));
    r.input("active", sql.Int, 1);
    r.input("CreatedBy", sql.NVarChar(255), texto(b.creado_por));

    // id_usuario NO va aquí: SQL Server lo genera solo (es autonumérico)
    const columnas = [
      "pais", "cod_user", ...Object.keys(CAMPOS_TEXTO), ...CAMPOS_FECHA,
      "homeoffice", "sure", "overtime_work", "active", "CreatedBy",
    ];
    const valores = columnas.map((c) => (CAMPOS_FECHA.includes(c) ? `CONVERT(date, @${c}, 23)` : `@${c}`));

    const resultado = await r.query(`
      INSERT INTO [user].usuarios_regional (${columnas.map((c) => `[${c}]`).join(", ")}, [Created])
      VALUES (${valores.join(", ")}, SYSDATETIME());

      SELECT CAST(SCOPE_IDENTITY() AS int) AS id_usuario;
    `);

    await tx.commit();
    res.status(201).json({ id_usuario: resultado.recordset[0].id_usuario });
  } catch (err) {
    if (tx) {
      try { await tx.rollback(); } catch { /* ya estaba cerrada */ }
    }
    console.error("Error al insertar usuario:", err);
    res.status(500).json({ error: `Error en la base de datos: ${err.message}` });
  }
});

export default router;