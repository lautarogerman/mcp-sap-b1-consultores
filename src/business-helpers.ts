/**
 * Piezas puras (sin base de datos) de las tools de negocio: se pueden probar sin conexion.
 * Regla de oro: el texto que escribe el usuario NUNCA se pega dentro del SQL; siempre va como parametro.
 * Lo unico que se pega en el SQL son nombres de tabla/columna que salen de las listas fijas de este archivo.
 */

/** Escapa los comodines de LIKE (% _ [) para que el texto buscado se tome literal. */
export function escapeLike(text: string): string {
  return text.replace(/[[\]%_]/g, (c) => `[${c}]`);
}

/** Patron "contiene" para un LIKE, con el texto ya escapado. */
export function containsPattern(text: string): string {
  return `%${escapeLike(text.trim())}%`;
}

/** Fecha en formato AAAA-MM-DD que ademas existe en el calendario (rechaza 2026-02-31). */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Limite pedido por quien consulta, recortado al maximo del servidor (MAX_ROWS). */
export function capLimit(requested: number | undefined, def: number, serverMax: number): number {
  const wanted = requested ?? def;
  return Math.max(1, Math.min(wanted, serverMax));
}

// ---------------------------------------------------------------- documentos_abiertos

export interface DocumentType {
  /** Nombre de la tabla de cabecera (de lista fija, nunca viene del usuario). */
  table: string;
  label: string;
  /** Si el documento lleva pagos aplicados (PaidToDate / PaidFC): permite calcular saldo pendiente. */
  hasPayments: boolean;
}

export const DOCUMENT_TYPES = {
  factura_venta: { table: "OINV", label: "Factura de venta", hasPayments: true },
  pedido_venta: { table: "ORDR", label: "Pedido de venta", hasPayments: false },
  entrega: { table: "ODLN", label: "Entrega", hasPayments: false },
  nota_credito_venta: { table: "ORIN", label: "Nota de credito de venta", hasPayments: true },
  factura_compra: { table: "OPCH", label: "Factura de proveedor", hasPayments: true },
} as const satisfies Record<string, DocumentType>;

export type DocumentTypeKey = keyof typeof DOCUMENT_TYPES;
export const DOCUMENT_TYPE_KEYS = Object.keys(DOCUMENT_TYPES) as [DocumentTypeKey, ...DocumentTypeKey[]];

export interface DateRangeFilters {
  socio?: string;
  desde?: string;
  hasta?: string;
}

/** Arma las condiciones y parametros comunes (socio, desde, hasta) para una tabla con alias indicado. */
export function buildCommonFilters(alias: string, f: DateRangeFilters): { conditions: string[]; params: Record<string, unknown> } {
  const conditions: string[] = [];
  const params: Record<string, unknown> = {};
  if (f.socio) {
    conditions.push(`${alias}.CardCode = @socio`);
    params.socio = f.socio.trim();
  }
  if (f.desde) {
    conditions.push(`${alias}.DocDate >= CONVERT(date, @desde, 23)`);
    params.desde = f.desde;
  }
  if (f.hasta) {
    conditions.push(`${alias}.DocDate <= CONVERT(date, @hasta, 23)`);
    params.hasta = f.hasta;
  }
  return { conditions, params };
}

export interface BuiltQuery {
  sql: string;
  params: Record<string, unknown>;
}

/** Documentos abiertos (DocStatus = 'O') y no cancelados (CANCELED = 'N'). */
export function buildOpenDocumentsQueries(
  tipo: DocumentTypeKey,
  filters: DateRangeFilters,
  limit: number
): { lista: BuiltQuery; resumen: BuiltQuery } {
  const t = DOCUMENT_TYPES[tipo];
  const { conditions, params } = buildCommonFilters("d", filters);
  const where = ["d.DocStatus = 'O'", "d.CANCELED = 'N'", ...conditions].join("\n    AND ");

  // En moneda local el importe esta en DocTotal; en otra moneda, en DocTotalFC (y PaidFC).
  // La moneda local se une como tabla (CROSS JOIN): SQL Server no permite una subconsulta dentro de un SUM().
  const localCurrency = "m.MainCurncy";
  const fromClause = `${t.table} d\nCROSS JOIN (SELECT TOP 1 MainCurncy FROM OADM) m`;
  const total = `CASE WHEN d.DocCur = ${localCurrency} THEN d.DocTotal ELSE d.DocTotalFC END`;
  const saldo = t.hasPayments
    ? `CASE WHEN d.DocCur = ${localCurrency} THEN d.DocTotal - d.PaidToDate ELSE d.DocTotalFC - d.PaidFC END`
    : null;

  const lista = `SELECT TOP (@top)
    d.DocEntry,
    d.DocNum,
    d.DocDate,
    d.DocDueDate,
    d.CardCode,
    d.CardName,
    d.DocCur AS moneda,
    ${total} AS total${saldo ? `,\n    ${saldo} AS saldoPendiente` : ""}
FROM ${fromClause}
WHERE ${where}
ORDER BY d.DocDate DESC, d.DocEntry DESC`;

  const resumen = `SELECT
    d.DocCur AS moneda,
    COUNT(*) AS cantidad,
    SUM(${total}) AS total${saldo ? `,\n    SUM(${saldo}) AS saldoPendiente` : ""}
FROM ${fromClause}
WHERE ${where}
GROUP BY d.DocCur
ORDER BY d.DocCur`;

  return { lista: { sql: lista, params: { ...params, top: limit } }, resumen: { sql: resumen, params } };
}

// ---------------------------------------------------------------- facturas_sin_entregar

export const DELIVERY_STATES = {
  pendientes: ["nula", "parcial"],
  nula: ["nula"],
  parcial: ["parcial"],
  total: ["total"],
  todas: ["nula", "parcial", "total"],
} as const;

export type DeliveryStateKey = keyof typeof DELIVERY_STATES;
export const DELIVERY_STATE_KEYS = Object.keys(DELIVERY_STATES) as [DeliveryStateKey, ...DeliveryStateKey[]];

/**
 * Criterio (verificado contra la base de pruebas el 21/12/2026):
 * - Solo FACTURAS DE RESERVA (OINV.isIns = 'Y'): son las que no mueven stock por si mismas.
 *   Una factura normal con articulos de inventario ya genera su propio movimiento de stock (OINM),
 *   y una factura copiada desde una entrega (INV1.BaseType = 15) ya fue entregada: ninguna de las dos "esta sin entregar".
 * - Solo lineas de articulos inventariables (OITM.InvntItem = 'Y').
 * - Cantidad entregada de una linea = suma de DLN1.Quantity de las entregas NO canceladas creadas desde esa linea
 *   (DLN1.BaseType = 13, que es el tipo de objeto de la factura, con BaseEntry/BaseLine apuntando a la linea).
 * - Por factura: nula (no se entrego nada), total (todas las lineas entregadas completas), parcial (el resto).
 */
export const DELIVERY_CRITERIA =
  "Solo facturas de reserva (isIns = 'Y') y articulos inventariables. Cantidad entregada = suma de las lineas de entrega " +
  "(DLN1, BaseType 13) no canceladas creadas desde cada linea de la factura. nula = nada entregado; parcial = entregado " +
  "en parte; total = todo entregado.";

export function buildUndeliveredInvoicesQuery(
  estado: DeliveryStateKey,
  filters: DateRangeFilters,
  limit: number
): BuiltQuery {
  const { conditions, params } = buildCommonFilters("h", filters);
  const where = ["h.isIns = 'Y'", "h.CANCELED = 'N'", "i.InvntItem = 'Y'", ...conditions].join("\n      AND ");
  // Los estados salen de una lista fija: no hay texto del usuario en el SQL.
  const states = DELIVERY_STATES[estado].map((s) => `'${s}'`).join(", ");

  const sql = `WITH lineas AS (
    SELECT
        h.DocEntry,
        h.DocNum,
        h.DocDate,
        h.CardCode,
        h.CardName,
        l.LineNum,
        l.Quantity,
        (SELECT ISNULL(SUM(dl.Quantity), 0)
         FROM DLN1 dl
         JOIN ODLN dh ON dh.DocEntry = dl.DocEntry
         WHERE dl.BaseType = 13
           AND dl.BaseEntry = l.DocEntry
           AND dl.BaseLine = l.LineNum
           AND dh.CANCELED = 'N') AS entregada
    FROM INV1 l
    JOIN OINV h ON h.DocEntry = l.DocEntry
    JOIN OITM i ON i.ItemCode = l.ItemCode
    WHERE ${where}
),
facturas AS (
    SELECT
        DocEntry,
        DocNum,
        DocDate,
        CardCode,
        CardName,
        COUNT(*) AS lineas,
        SUM(Quantity) AS cantidadFacturada,
        SUM(CASE WHEN entregada > Quantity THEN Quantity ELSE entregada END) AS cantidadEntregada,
        CASE
            WHEN SUM(entregada) = 0 THEN 'nula'
            WHEN MIN(CASE WHEN entregada >= Quantity THEN 1 ELSE 0 END) = 1 THEN 'total'
            ELSE 'parcial'
        END AS estadoEntrega
    FROM lineas
    GROUP BY DocEntry, DocNum, DocDate, CardCode, CardName
)
SELECT TOP (@top) *
FROM facturas
WHERE estadoEntrega IN (${states})
ORDER BY DocDate DESC, DocEntry DESC`;

  return { sql, params: { ...params, top: limit } };
}

// ---------------------------------------------------------------- describir_tabla (campos de usuario)

const UDF_TYPE_TEXT: Record<string, string> = {
  A: "alfanumerico",
  B: "decimal",
  D: "fecha",
  M: "memo (texto largo)",
  N: "entero",
};

/** Subtipos confirmados con ejemplos reales de la base (ej. U_ExemptionRate = R, U_Amount = S, U_BOY_HOURS = Q). */
const UDF_SUBTYPE_TEXT: Record<string, string> = {
  "%": "porcentaje",
  P: "precio",
  Q: "cantidad",
  R: "tasa",
  S: "importe",
  T: "hora",
  I: "imagen",
};

export function describeUdfType(typeId: string | null, editType: string | null): string {
  const base = UDF_TYPE_TEXT[(typeId ?? "").trim()] ?? `tipo ${typeId ?? "?"}`;
  const sub = (editType ?? "").trim();
  if (!sub) return base;
  return `${base} / ${UDF_SUBTYPE_TEXT[sub] ?? `subtipo ${sub}`}`;
}

export const MAX_VALID_VALUES_PER_FIELD = 100;
