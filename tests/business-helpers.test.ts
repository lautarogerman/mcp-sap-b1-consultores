import { describe, it, expect } from "vitest";
import {
  escapeLike,
  containsPattern,
  isValidIsoDate,
  capLimit,
  buildCommonFilters,
  buildOpenDocumentsQueries,
  buildUndeliveredInvoicesQuery,
  describeUdfType,
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_KEYS,
  DELIVERY_STATES,
} from "../src/business-helpers.js";
import { validateReadOnly } from "../src/validator.js";

describe("escapeLike / containsPattern", () => {
  it("escapa los comodines de LIKE", () => {
    expect(escapeLike("50%_[x]")).toBe("50[%][_][[]x[]]");
  });
  it("texto normal queda igual", () => {
    expect(escapeLike("Garcia")).toBe("Garcia");
  });
  it("arma el patron 'contiene' y recorta espacios", () => {
    expect(containsPattern("  Garcia ")).toBe("%Garcia%");
  });
  it("un % escrito por el usuario se toma literal", () => {
    expect(containsPattern("%")).toBe("%[%]%");
  });
});

describe("isValidIsoDate", () => {
  it("acepta una fecha real", () => expect(isValidIsoDate("2026-03-31")).toBe(true));
  it("acepta 29 de febrero de un anio bisiesto", () => expect(isValidIsoDate("2028-02-29")).toBe(true));
  it("rechaza 29 de febrero de un anio no bisiesto", () => expect(isValidIsoDate("2026-02-29")).toBe(false));
  it("rechaza dia o mes inexistente", () => {
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("2026-04-31")).toBe(false);
  });
  it("rechaza otros formatos", () => {
    expect(isValidIsoDate("31/03/2026")).toBe(false);
    expect(isValidIsoDate("2026-3-1")).toBe(false);
    expect(isValidIsoDate("2026-03-31; DROP TABLE OINV")).toBe(false);
    expect(isValidIsoDate("")).toBe(false);
  });
});

describe("capLimit", () => {
  it("usa el valor por defecto si no se pide nada", () => expect(capLimit(undefined, 50, 200)).toBe(50));
  it("respeta lo pedido si entra en el maximo", () => expect(capLimit(30, 50, 200)).toBe(30));
  it("recorta al maximo del servidor", () => expect(capLimit(200, 50, 25)).toBe(25));
  it("nunca baja de 1", () => expect(capLimit(0, 50, 200)).toBe(1));
});

describe("buildCommonFilters", () => {
  it("sin filtros no agrega nada", () => {
    expect(buildCommonFilters("d", {})).toEqual({ conditions: [], params: {} });
  });
  it("socio y fechas van como parametros, no dentro del SQL", () => {
    const r = buildCommonFilters("d", { socio: "C20000'; DROP TABLE OCRD--", desde: "2026-01-01", hasta: "2026-12-31" });
    expect(r.conditions.join(" ")).not.toMatch(/DROP|C20000/);
    expect(r.params).toEqual({ socio: "C20000'; DROP TABLE OCRD--", desde: "2026-01-01", hasta: "2026-12-31" });
  });
});

describe("buildOpenDocumentsQueries", () => {
  it.each(DOCUMENT_TYPE_KEYS)("%s: filtra abiertos y no cancelados sobre su tabla", (tipo) => {
    const { lista, resumen } = buildOpenDocumentsQueries(tipo, {}, 50);
    const table = DOCUMENT_TYPES[tipo].table;
    for (const q of [lista.sql, resumen.sql]) {
      expect(q).toContain(`FROM ${table} d`);
      expect(q).toContain("d.DocStatus = 'O'");
      expect(q).toContain("d.CANCELED = 'N'");
    }
    expect(lista.params.top).toBe(50);
  });
  it("facturas y notas de credito calculan saldo pendiente; pedidos y entregas no", () => {
    expect(buildOpenDocumentsQueries("factura_venta", {}, 5).lista.sql).toContain("saldoPendiente");
    expect(buildOpenDocumentsQueries("factura_compra", {}, 5).lista.sql).toContain("saldoPendiente");
    expect(buildOpenDocumentsQueries("nota_credito_venta", {}, 5).lista.sql).toContain("saldoPendiente");
    expect(buildOpenDocumentsQueries("pedido_venta", {}, 5).lista.sql).not.toContain("PaidToDate");
    expect(buildOpenDocumentsQueries("entrega", {}, 5).lista.sql).not.toContain("saldoPendiente");
  });
  it("no pone una subconsulta dentro de un SUM() (SQL Server lo rechaza)", () => {
    for (const tipo of DOCUMENT_TYPE_KEYS) {
      const { lista, resumen } = buildOpenDocumentsQueries(tipo, {}, 5);
      for (const q of [lista.sql, resumen.sql]) expect(q).not.toMatch(/SUM\((?:[^()]|\([^()]*\))*\(\s*SELECT/i);
      expect(resumen.sql).toContain("CROSS JOIN (SELECT TOP 1 MainCurncy FROM OADM) m");
    }
  });
  it("las consultas generadas son de solo lectura segun el validador", () => {
    for (const tipo of DOCUMENT_TYPE_KEYS) {
      const { lista, resumen } = buildOpenDocumentsQueries(tipo, { socio: "C1", desde: "2026-01-01", hasta: "2026-12-31" }, 10);
      expect(validateReadOnly(lista.sql).ok, lista.sql).toBe(true);
      expect(validateReadOnly(resumen.sql).ok, resumen.sql).toBe(true);
    }
  });
});

describe("buildUndeliveredInvoicesQuery", () => {
  it("solo facturas de reserva, no canceladas y articulos inventariables", () => {
    const { sql } = buildUndeliveredInvoicesQuery("pendientes", {}, 50);
    expect(sql).toContain("h.isIns = 'Y'");
    expect(sql).toContain("h.CANCELED = 'N'");
    expect(sql).toContain("i.InvntItem = 'Y'");
  });
  it("compara INV1 con DLN1 por BaseType 13 y descarta entregas canceladas", () => {
    const { sql } = buildUndeliveredInvoicesQuery("todas", {}, 50);
    expect(sql).toContain("dl.BaseType = 13");
    expect(sql).toContain("dl.BaseEntry = l.DocEntry");
    expect(sql).toContain("dl.BaseLine = l.LineNum");
    expect(sql).toContain("dh.CANCELED = 'N'");
  });
  it("cada estado pide solo lo que corresponde", () => {
    expect(buildUndeliveredInvoicesQuery("pendientes", {}, 5).sql).toContain("IN ('nula', 'parcial')");
    expect(buildUndeliveredInvoicesQuery("nula", {}, 5).sql).toContain("IN ('nula')");
    expect(buildUndeliveredInvoicesQuery("parcial", {}, 5).sql).toContain("IN ('parcial')");
    expect(buildUndeliveredInvoicesQuery("total", {}, 5).sql).toContain("IN ('total')");
    expect(buildUndeliveredInvoicesQuery("todas", {}, 5).sql).toContain("IN ('nula', 'parcial', 'total')");
    expect(Object.keys(DELIVERY_STATES)).toHaveLength(5);
  });
  it("los filtros del usuario van como parametros", () => {
    const q = buildUndeliveredInvoicesQuery("pendientes", { socio: "X'; DROP TABLE OINV--" }, 5);
    expect(q.sql).not.toContain("DROP");
    expect(q.params.socio).toBe("X'; DROP TABLE OINV--");
  });
  it("la consulta generada es de solo lectura segun el validador", () => {
    const q = buildUndeliveredInvoicesQuery("pendientes", { socio: "C1", desde: "2026-01-01", hasta: "2026-12-31" }, 10);
    expect(validateReadOnly(q.sql).ok).toBe(true);
  });
});

describe("describeUdfType", () => {
  it("traduce tipo y subtipo conocidos", () => {
    expect(describeUdfType("A", " ")).toBe("alfanumerico");
    expect(describeUdfType("B", "S")).toBe("decimal / importe");
    expect(describeUdfType("B", "%")).toBe("decimal / porcentaje");
    expect(describeUdfType("N", "T")).toBe("entero / hora");
    expect(describeUdfType("D", null)).toBe("fecha");
    expect(describeUdfType("M", null)).toBe("memo (texto largo)");
  });
  it("un subtipo desconocido se muestra con su codigo, sin inventar significado", () => {
    expect(describeUdfType("A", "C")).toBe("alfanumerico / subtipo C");
  });
  it("un tipo desconocido o vacio no rompe", () => {
    expect(describeUdfType("Z", null)).toBe("tipo Z");
    expect(describeUdfType(null, null)).toBe("tipo ?");
  });
});
