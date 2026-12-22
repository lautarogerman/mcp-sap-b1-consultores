/**
 * Pruebas de INTEGRACION del servidor sapb1-demo contra la base de prueba (solo lecturas).
 * Requisitos: `npm run build` hecho y ~/.sapb1-mcp/demo.env completo (login mcp_ro).
 * Las comprobaciones usan invariantes (no dependen de cuantos datos hay). Algunas necesitan que la base tenga datos
 * (clientes, stock, al menos una tabla @ y un campo de usuario con valores validos).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { connect, call, type Conn } from "./helpers.js";

const HOME_CFG = path.join(os.homedir(), ".sapb1-mcp");
const DEMO_ENV = path.join(HOME_CFG, "demo.env");
const DEV_ENV = path.join(HOME_CFG, "dev.env");

const EXPECTED_TOOLS = [
  "buscar_columnas", "buscar_tablas", "consulta_select", "describir_tabla",
  "documentos_abiertos", "facturas_sin_entregar", "ping", "socio_negocio", "stock_articulo",
];

let normal: Conn;   // configuracion por defecto
let limited: Conn;  // MAX_ROWS=5 y timeout de 1,5 s
const connections: Conn[] = [];

beforeAll(async () => {
  expect(fs.existsSync(DEMO_ENV), `Falta ${DEMO_ENV}`).toBe(true);
  normal = await connect("demo.js");
  limited = await connect("demo.js", { MAX_ROWS: "5", QUERY_TIMEOUT_MS: "1500" });
  connections.push(normal, limited);
});

afterAll(async () => {
  for (const c of connections) await c.close();
});

describe("conexion y ping", () => {
  it("expone exactamente las 9 tools de la demo, ninguna de escritura", async () => {
    const names = (await normal.client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(EXPECTED_TOOLS);
    expect(names.some((n) => /execute|create|alter/i.test(n))).toBe(false);
  });
  it("ping: base, login de solo lectura, version de B1 y compania", async () => {
    const r = await call(normal, "ping");
    expect(r.isError).toBe(false);
    expect(r.json.estado).toBe("ok");
    expect(r.json.servidor).toBe("sapb1-demo");
    expect(r.json.login).not.toBe("sa");
    expect(typeof r.json.versionB1).toBe("number");
    expect(r.json.compania).toBeTruthy();
    expect(r.json.monedaLocal).toBeTruthy();
  });
});

describe("consulta_select: limites y rechazos", () => {
  it("corta en MAX_ROWS y avisa truncated", async () => {
    const r = await call(limited, "consulta_select", { sqlText: "SELECT CardCode FROM OCRD" });
    expect(r.json.rowCount).toBe(5);
    expect(r.json.truncated).toBe(true);
  });
  it("sigue sana despues de cortar por limite", async () => {
    const r = await call(limited, "consulta_select", { sqlText: "SELECT TOP 2 CardCode FROM OCRD" });
    expect(r.json.rowCount).toBe(2);
    expect(r.json.truncated).toBe(false);
  });
  it("SELECT DISTINCT sin TOP funciona", async () => {
    const r = await call(normal, "consulta_select", { sqlText: "SELECT DISTINCT CardType FROM OCRD" });
    expect(r.isError).toBe(false);
    expect(r.json.rowCount).toBeGreaterThanOrEqual(1);
  });
  it("WITH ... SELECT con ';' final funciona", async () => {
    const r = await call(normal, "consulta_select", {
      sqlText: "WITH c AS (SELECT CardType FROM OCRD) SELECT CardType, COUNT(*) AS n FROM c GROUP BY CardType;",
    });
    expect(r.isError).toBe(false);
  });
  it("CreateDate/UpdateDate no se confunden con CREATE/UPDATE", async () => {
    const r = await call(normal, "consulta_select", { sqlText: "SELECT TOP 1 CreateDate, UpdateDate FROM OINV" });
    expect(r.isError).toBe(false);
  });
  it.each([
    ["varias sentencias", "SELECT 1; SELECT 2"],
    ["INSERT", "INSERT INTO OCRD (CardCode) VALUES ('X')"],
    ["SELECT INTO", "SELECT * INTO copia FROM OCRD"],
    ["EXEC", "EXEC sp_who"],
    ["MERGE", "MERGE INTO OCRD AS t USING OCRD AS s ON 1 = 1 WHEN MATCHED THEN DELETE"],
    ["OPENROWSET", "SELECT * FROM OPENROWSET('SQLNCLI', 'Server=x;', 'SELECT 1')"],
  ])("rechaza %s", async (_n, sqlText) => {
    const r = await call(normal, "consulta_select", { sqlText });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/Rechazado/);
  });
  it("el timeout corta una consulta pesada y el servidor sigue respondiendo", async () => {
    const heavy = await call(limited, "consulta_select", {
      sqlText: "SELECT COUNT_BIG(*) AS n FROM JDT1 a CROSS JOIN JDT1 b CROSS JOIN JDT1 c",
    });
    expect(heavy.isError).toBe(true);
    expect(heavy.text).toMatch(/tiempo maximo/);
    const after = await call(limited, "consulta_select", { sqlText: "SELECT TOP 1 CardCode FROM OCRD" });
    expect(after.isError).toBe(false);
  });
});

describe("arranque seguro", () => {
  it.skipIf(!fs.existsSync(DEV_ENV))("el servidor demo se niega a consultar con un login con permisos de escritura (sa)", async () => {
    const c = await connect("demo.js", { SAPB1_ENV_FILE: DEV_ENV });
    connections.push(c);
    const r = await call(c, "consulta_select", { sqlText: "SELECT TOP 1 CardCode FROM OCRD" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/permisos de escritura/);
  });
  it("sin archivo de configuracion el servidor no arranca (no hay respaldo)", async () => {
    await expect(connect("demo.js", { SAPB1_ENV_FILE: path.join(os.tmpdir(), "no-existe-sapb1.env") })).rejects.toThrow();
  });
});

describe("buscar_tablas y describir_tabla", () => {
  it("buscar_tablas encuentra OINV", async () => {
    const r = await call(normal, "buscar_tablas", { patron: "OINV" });
    expect(r.json.tablas.some((t: any) => t.nombre === "OINV")).toBe(true);
  });
  it("buscar_tablas con comodines raros no rompe", async () => {
    const r = await call(normal, "buscar_tablas", { patron: "50%_[x" });
    expect(r.isError).toBe(false);
  });
  it("describir_tabla OCRD: columnas, clave primaria y campos de usuario con valores validos", async () => {
    const r = await call(normal, "describir_tabla", { tabla: "OCRD" });
    expect(r.isError).toBe(false);
    expect(r.json.columnas.length).toBeGreaterThan(50);
    expect(r.json.clavePrimaria).toContain("CardCode");
    expect(r.json.cantidadCamposUsuario).toBe(r.json.camposUsuario.length);
    for (const u of r.json.camposUsuario) expect(u.campo).toMatch(/^U_/);
    expect(r.json.camposUsuario.some((u: any) => Array.isArray(u.valoresValidos) && u.valoresValidos.length > 0)).toBe(true);
  });
  it("describir_tabla de una tabla de usuario (@...)", async () => {
    const list = await call(normal, "buscar_tablas", { patron: "@", soloTablas: true });
    const name = list.json.tablas[0].nombre;
    const r = await call(normal, "describir_tabla", { tabla: name });
    expect(r.isError).toBe(false);
    expect(r.json.columnas.length).toBeGreaterThan(0);
  });
  it("describir_tabla de una tabla inexistente avisa", async () => {
    const r = await call(normal, "describir_tabla", { tabla: "NO_EXISTE_XYZ" });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/No se encontro/);
  });
});

describe("socio_negocio", () => {
  let cliente: { CardCode: string; CardName: string };
  beforeAll(async () => {
    const r = await call(normal, "consulta_select", { sqlText: "SELECT TOP 1 CardCode, CardName FROM OCRD WHERE CardType = 'C' ORDER BY CardCode" });
    cliente = r.json.rows[0];
  });
  it("por codigo exacto devuelve un solo socio con contactos y direcciones", async () => {
    const r = await call(normal, "socio_negocio", { buscar: cliente.CardCode });
    expect(r.json.cantidad).toBe(1);
    expect(r.json.socios[0].codigo).toBe(cliente.CardCode);
    expect(Array.isArray(r.json.contactos)).toBe(true);
    expect(Array.isArray(r.json.direcciones)).toBe(true);
  });
  it("por parte del nombre", async () => {
    const r = await call(normal, "socio_negocio", { buscar: cliente.CardName.slice(0, 3) });
    expect(r.json.cantidad).toBeGreaterThanOrEqual(1);
  });
  it("el filtro de tipo solo devuelve ese tipo", async () => {
    const r = await call(normal, "socio_negocio", { buscar: "a", tipo: "proveedor" });
    for (const s of r.json?.socios ?? []) expect(s.tipoTexto).toBe("proveedor");
  });
  it("sin resultados avisa", async () => {
    const r = await call(normal, "socio_negocio", { buscar: "ZZZZ_NO_EXISTE" });
    expect(r.text).toMatch(/No se encontro/);
  });
  it("comilla y comentario SQL en el texto no rompen (va como parametro)", async () => {
    const r = await call(normal, "socio_negocio", { buscar: "'; --" });
    expect(r.isError).toBe(false);
  });
});

describe("documentos_abiertos", () => {
  it.each(["factura_venta", "pedido_venta", "entrega", "nota_credito_venta", "factura_compra"])("%s", async (tipo) => {
    const r = await call(normal, "documentos_abiertos", { tipo, limite: 3 });
    expect(r.isError).toBe(false);
    expect(r.json.documentos.length).toBeLessThanOrEqual(3);
    expect(r.json.totalDocumentosAbiertos).toBeGreaterThanOrEqual(r.json.documentos.length);
    const sumaResumen = r.json.resumenPorMoneda.reduce((a: number, x: any) => a + Number(x.cantidad), 0);
    expect(sumaResumen).toBe(r.json.totalDocumentosAbiertos);
    if (["factura_venta", "nota_credito_venta", "factura_compra"].includes(tipo) && r.json.documentos.length) {
      expect(r.json.documentos[0]).toHaveProperty("saldoPendiente");
    }
  });
  it("filtra por socio", async () => {
    const some = await call(normal, "documentos_abiertos", { tipo: "pedido_venta", limite: 1 });
    if (!some.json.documentos.length) return;
    const code = some.json.documentos[0].CardCode;
    const r = await call(normal, "documentos_abiertos", { tipo: "pedido_venta", socio: code });
    expect(r.json.documentos.length).toBeGreaterThan(0);
    expect(r.json.documentos.every((d: any) => d.CardCode === code)).toBe(true);
  });
  it("rechaza una fecha inexistente, desde > hasta y un tipo inventado", async () => {
    expect((await call(normal, "documentos_abiertos", { tipo: "factura_venta", desde: "2026-02-30" })).isError).toBe(true);
    expect((await call(normal, "documentos_abiertos", { tipo: "factura_venta", desde: "2026-12-31", hasta: "2026-01-01" })).isError).toBe(true);
    expect((await call(normal, "documentos_abiertos", { tipo: "otra_cosa" })).isError).toBe(true);
  });
  it("socio inexistente o con texto raro: cero documentos y sin error", async () => {
    for (const socio of ["NO_EXISTE", "x'; SELECT 1 --"]) {
      const r = await call(normal, "documentos_abiertos", { tipo: "factura_compra", socio });
      expect(r.isError).toBe(false);
      expect(r.json.totalDocumentosAbiertos).toBe(0);
    }
  });
});

describe("facturas_sin_entregar", () => {
  it("por defecto solo muestra pendientes (nula o parcial) de facturas de reserva", async () => {
    const r = await call(normal, "facturas_sin_entregar");
    expect(r.isError).toBe(false);
    expect(r.json.criterio).toMatch(/reserva/);
    for (const f of r.json.facturas) expect(["nula", "parcial"]).toContain(f.estadoEntrega);
  });
  it("'todas' incluye al menos las pendientes y cada factura cumple cantidadEntregada <= cantidadFacturada", async () => {
    const pend = await call(normal, "facturas_sin_entregar", { estado: "pendientes" });
    const todas = await call(normal, "facturas_sin_entregar", { estado: "todas" });
    expect(todas.json.cantidad).toBeGreaterThanOrEqual(pend.json.cantidad);
    for (const f of todas.json.facturas) expect(f.cantidadEntregada).toBeLessThanOrEqual(f.cantidadFacturada);
  });
  it("con detalle, cada linea cumple pendiente = facturada - entregada", async () => {
    const r = await call(normal, "facturas_sin_entregar", { estado: "todas", detalle: true });
    for (const l of r.json.lineas ?? []) {
      expect(l.cantidadPendiente).toBeCloseTo(Math.max(0, l.cantidadFacturada - l.cantidadEntregada), 6);
    }
  });
  it("filtros sin datos devuelven vacio sin error", async () => {
    expect((await call(normal, "facturas_sin_entregar", { socio: "NO_EXISTE" })).json.cantidad).toBe(0);
    expect((await call(normal, "facturas_sin_entregar", { desde: "2000-01-01", hasta: "2000-01-02" })).json.cantidad).toBe(0);
  });
  it("rechaza un estado inventado", async () => {
    expect((await call(normal, "facturas_sin_entregar", { estado: "cualquiera" })).isError).toBe(true);
  });
});

describe("stock_articulo", () => {
  let codigo: string;
  beforeAll(async () => {
    const r = await call(normal, "consulta_select", { sqlText: "SELECT TOP 1 ItemCode FROM OITW WHERE OnHand > 0 ORDER BY ItemCode" });
    codigo = r.json.rows[0].ItemCode;
  });
  it("por codigo exacto: detalle por deposito y totales coherentes", async () => {
    const r = await call(normal, "stock_articulo", { articulo: codigo });
    expect(r.json.articulo.codigo).toBe(codigo);
    expect(r.json.depositos.length).toBeGreaterThan(0);
    for (const d of r.json.depositos) {
      expect(d.disponible).toBeCloseTo(d.enMano - d.comprometido + d.enPedido, 6);
    }
    const suma = r.json.depositos.reduce((a: number, d: any) => a + d.enMano, 0);
    expect(r.json.totales.enMano).toBeCloseTo(suma, 6);
  });
  it("con varios resultados lista los articulos", async () => {
    const r = await call(normal, "stock_articulo", { articulo: codigo.slice(0, 3) });
    expect(r.isError).toBe(false);
  });
  it("articulo inexistente avisa", async () => {
    expect((await call(normal, "stock_articulo", { articulo: "ZZZ_NO_EXISTE" })).text).toMatch(/No se encontro/);
  });
  it("incluir depositos sin movimiento nunca muestra menos depositos", async () => {
    const a = await call(normal, "stock_articulo", { articulo: codigo });
    const b = await call(normal, "stock_articulo", { articulo: codigo, incluirDepositosSinMovimiento: true });
    expect(b.json.depositos.length).toBeGreaterThanOrEqual(a.json.depositos.length);
  });
});

describe("logs (stderr)", () => {
  it("no contienen SQL ni datos de negocio y no hay errores inesperados", async () => {
    const lines = normal.stderr;
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      expect(l, l).not.toMatch(/SELECT |CardName|CardCode|FROM /i);
      expect(() => JSON.parse(l), l).not.toThrow();
    }
  });
});
