/**
 * Tools de negocio (solo lectura) para SAP Business One sobre SQL Server.
 * Todas usan consultas fijas y parametros: el texto del usuario nunca se pega dentro del SQL.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { text, errorResult, logged } from "./mcp-helpers.js";
import type { ReadDb } from "./tools-read.js";
import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_KEYS,
  DELIVERY_STATE_KEYS,
  DELIVERY_CRITERIA,
  buildOpenDocumentsQueries,
  buildUndeliveredInvoicesQuery,
  capLimit,
  containsPattern,
  isValidIsoDate,
} from "./business-helpers.js";

export const BUSINESS_TOOL_NAMES = ["ping", "socio_negocio", "documentos_abiertos", "facturas_sin_entregar", "stock_articulo"] as const;

const isoDate = z
  .string()
  .refine(isValidIsoDate, "Fecha invalida: usa el formato AAAA-MM-DD (ej. 2026-03-31).")
  .optional();

const CARD_TYPE_TEXT: Record<string, string> = { C: "cliente", S: "proveedor", L: "lead" };

export function registerBusinessTools(server: McpServer, db: ReadDb, serverName: string): void {
  // ------------------------------------------------------------------ ping
  server.tool(
    "ping",
    "Verifica que el servidor esta vivo y conectado: devuelve base, login, compania, moneda local y la version de SAP Business One (tabla CINF).",
    {},
    logged("ping", async () => {
      const rows = await db.query(
        `SELECT
            DB_NAME() AS baseDeDatos,
            SUSER_NAME() AS login,
            @@SERVERNAME AS servidorSQL,
            CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(50)) AS versionSQLServer,
            (SELECT TOP 1 Version FROM CINF) AS versionB1,
            (SELECT TOP 1 CompnyName FROM OADM) AS compania,
            (SELECT TOP 1 MainCurncy FROM OADM) AS monedaLocal,
            SYSDATETIME() AS horaServidor`
      );
      return text({
        estado: "ok",
        servidor: serverName,
        ...rows[0],
        nota: "versionB1 es el numero tal como figura en CINF.Version.",
        maxFilasPorConsulta: db.maxRows,
      });
    })
  );

  // ------------------------------------------------------------------ socio_negocio
  server.tool(
    "socio_negocio",
    "Busca socios de negocio (clientes, proveedores, leads; tabla OCRD) por codigo, nombre/razon social o CUIT/ID fiscal. " +
      "Devuelve datos generales y saldo. Si hay un solo resultado, agrega contactos y direcciones.",
    {
      buscar: z.string().min(1).describe("Codigo exacto, CUIT/ID fiscal exacto, o parte del nombre"),
      tipo: z.enum(["cliente", "proveedor", "lead"]).optional().describe("Filtra por tipo de socio"),
    },
    logged("socio_negocio", async ({ buscar, tipo }) => {
      const term = String(buscar).trim();
      const top = capLimit(20, 20, db.maxRows);
      const params: Record<string, unknown> = { buscar: term, like: containsPattern(term), top };
      let tipoFilter = "";
      if (tipo) {
        tipoFilter = "AND c.CardType = @tipo";
        params.tipo = { cliente: "C", proveedor: "S", lead: "L" }[tipo as "cliente" | "proveedor" | "lead"];
      }
      const baseSelect = `SELECT TOP (@top)
            c.CardCode AS codigo,
            c.CardName AS nombre,
            c.CardType AS tipo,
            g.GroupName AS grupo,
            c.LicTradNum AS idFiscal,
            c.Phone1 AS telefono,
            c.Cellular AS celular,
            c.E_Mail AS email,
            c.City AS ciudad,
            c.Country AS pais,
            c.Currency AS monedaSocio,
            c.Balance AS saldoCuenta,
            c.CreditLine AS limiteCredito,
            c.validFor AS vigente,
            c.frozenFor AS inactivo
         FROM OCRD c
         LEFT JOIN OCRG g ON g.GroupCode = c.GroupCode`;
      // 1) Si el texto es un codigo exacto, gana: no se mezcla con otros socios que "contengan" ese texto.
      let rows = await db.query(`${baseSelect}\n WHERE c.CardCode = @buscar ${tipoFilter}\n ORDER BY c.CardName`, params);
      // 2) Si no, se busca por ID fiscal exacto o por parte del nombre.
      if (rows.length === 0) {
        rows = await db.query(
          `${baseSelect}\n WHERE (c.LicTradNum = @buscar OR c.CardName LIKE @like OR c.CardFName LIKE @like) ${tipoFilter}\n ORDER BY c.CardName`,
          params
        );
      }
      if (rows.length === 0) return text(`No se encontro ningun socio de negocio para '${term}'.`);

      const socios = rows.map((r: any) => ({ ...r, tipoTexto: CARD_TYPE_TEXT[r.tipo] ?? r.tipo }));
      const result: Record<string, unknown> = {
        cantidad: socios.length,
        ...(socios.length >= top ? { nota: `Se muestran los primeros ${top}. Afina la busqueda.` } : {}),
        socios,
      };

      if (socios.length === 1) {
        const code = socios[0].codigo;
        result.contactos = await db.query(
          `SELECT TOP (10) Name AS nombre, Tel1 AS telefono, E_MailL AS email FROM OCPR WHERE CardCode = @code ORDER BY Name`,
          { code }
        );
        result.direcciones = await db.query(
          `SELECT TOP (10) AdresType AS tipo, Address AS nombre, Street AS calle, City AS ciudad, ZipCode AS cp, Country AS pais
           FROM CRD1 WHERE CardCode = @code ORDER BY AdresType, Address`,
          { code }
        );
      }
      return text(result);
    })
  );

  // ------------------------------------------------------------------ documentos_abiertos
  server.tool(
    "documentos_abiertos",
    "Lista documentos ABIERTOS (no cerrados ni cancelados) de un tipo: factura_venta (OINV), pedido_venta (ORDR), entrega (ODLN), " +
      "nota_credito_venta (ORIN) o factura_compra (OPCH). Filtra por socio (codigo exacto) y por rango de fechas del documento. " +
      "Facturas y notas de credito incluyen el saldo pendiente. Devuelve la lista y un resumen por moneda.",
    {
      tipo: z.enum(DOCUMENT_TYPE_KEYS),
      socio: z.string().optional().describe("Codigo exacto del socio (usa socio_negocio para encontrarlo)"),
      desde: isoDate.describe("Fecha del documento desde (AAAA-MM-DD)"),
      hasta: isoDate.describe("Fecha del documento hasta (AAAA-MM-DD)"),
      limite: z.number().int().min(1).max(200).optional().describe("Maximo de documentos en la lista (por defecto 50)"),
    },
    logged("documentos_abiertos", async ({ tipo, socio, desde, hasta, limite }) => {
      if (desde && hasta && desde > hasta) return errorResult("'desde' no puede ser posterior a 'hasta'.");
      const top = capLimit(limite, 50, db.maxRows);
      const q = buildOpenDocumentsQueries(tipo, { socio, desde, hasta }, top);
      const lista = await db.query(q.lista.sql, q.lista.params);
      const resumen = await db.query(q.resumen.sql, q.resumen.params);
      const totalDocs = resumen.reduce((acc: number, r: any) => acc + Number(r.cantidad), 0);
      return text({
        tipo: DOCUMENT_TYPES[tipo as keyof typeof DOCUMENT_TYPES].label,
        criterio: "DocStatus = 'O' (abierto) y CANCELED = 'N' (no cancelado)",
        totalDocumentosAbiertos: totalDocs,
        mostrados: lista.length,
        ...(totalDocs > lista.length ? { nota: `Hay ${totalDocs} documentos; se muestran los ${lista.length} mas recientes.` } : {}),
        resumenPorMoneda: resumen,
        documentos: lista,
      });
    })
  );

  // ------------------------------------------------------------------ facturas_sin_entregar
  server.tool(
    "facturas_sin_entregar",
    "Facturas de venta de RESERVA (las que no mueven stock por si mismas) cuya mercaderia no se entrego, comparando las lineas de la factura (INV1) " +
      "con las entregas creadas desde ellas (DLN1). Estado por factura: nula (nada entregado), parcial o total. " +
      "Por defecto muestra las pendientes (nula + parcial).",
    {
      estado: z.enum(DELIVERY_STATE_KEYS).optional().default("pendientes"),
      socio: z.string().optional().describe("Codigo exacto del socio"),
      desde: isoDate.describe("Fecha de la factura desde (AAAA-MM-DD)"),
      hasta: isoDate.describe("Fecha de la factura hasta (AAAA-MM-DD)"),
      limite: z.number().int().min(1).max(200).optional().describe("Maximo de facturas (por defecto 50)"),
      detalle: z.boolean().optional().default(false).describe("true = agrega las lineas de cada factura con cantidad entregada y pendiente"),
    },
    logged("facturas_sin_entregar", async ({ estado, socio, desde, hasta, limite, detalle }) => {
      if (desde && hasta && desde > hasta) return errorResult("'desde' no puede ser posterior a 'hasta'.");
      const top = capLimit(limite, 50, db.maxRows);
      const q = buildUndeliveredInvoicesQuery(estado, { socio, desde, hasta }, top);
      const facturas = await db.query(q.sql, q.params);

      const result: Record<string, unknown> = {
        criterio: DELIVERY_CRITERIA,
        estadoConsultado: estado,
        cantidad: facturas.length,
        ...(facturas.length >= top ? { nota: `Se muestran las primeras ${top}. Agrega filtros para acotar.` } : {}),
        facturas,
      };

      if (detalle && facturas.length > 0) {
        const params: Record<string, unknown> = {};
        const names = facturas.map((f: any, i: number) => {
          params[`e${i}`] = f.DocEntry;
          return `@e${i}`;
        });
        const lineas = await db.query(
          `SELECT
              l.DocEntry,
              l.LineNum,
              l.ItemCode,
              l.Quantity AS cantidadFacturada,
              x.entregada AS cantidadEntregada,
              CASE WHEN l.Quantity - x.entregada < 0 THEN 0 ELSE l.Quantity - x.entregada END AS cantidadPendiente
           FROM INV1 l
           JOIN OITM i ON i.ItemCode = l.ItemCode
           CROSS APPLY (
              SELECT ISNULL(SUM(dl.Quantity), 0) AS entregada
              FROM DLN1 dl
              JOIN ODLN dh ON dh.DocEntry = dl.DocEntry
              WHERE dl.BaseType = 13
                AND dl.BaseEntry = l.DocEntry
                AND dl.BaseLine = l.LineNum
                AND dh.CANCELED = 'N'
           ) x
           WHERE l.DocEntry IN (${names.join(", ")})
             AND i.InvntItem = 'Y'
           ORDER BY l.DocEntry, l.LineNum`,
          params
        );
        result.lineas = lineas;
      }
      return text(result);
    })
  );

  // ------------------------------------------------------------------ stock_articulo
  server.tool(
    "stock_articulo",
    "Stock de un articulo por deposito (tabla OITW): en mano, comprometido, en pedido y disponible (en mano - comprometido + en pedido). " +
      "Busca por codigo exacto o parte del codigo/nombre. Si hay varios resultados, lista los articulos con su stock total; " +
      "si hay uno solo, detalla por deposito.",
    {
      articulo: z.string().min(1).describe("Codigo exacto o parte del codigo/descripcion"),
      incluirDepositosSinMovimiento: z.boolean().optional().default(false).describe("true = tambien depositos con todo en cero"),
    },
    logged("stock_articulo", async ({ articulo, incluirDepositosSinMovimiento }) => {
      const term = String(articulo).trim();
      const top = capLimit(20, 20, db.maxRows);
      const baseSelect = `SELECT TOP (@top)
            i.ItemCode AS codigo,
            i.ItemName AS nombre,
            i.InvntItem AS inventariable,
            i.InvntryUom AS unidadInventario,
            i.frozenFor AS inactivo,
            i.OnHand AS stockTotal
         FROM OITM i`;
      const itemParams = { articulo: term, like: containsPattern(term), top };
      // 1) Codigo exacto gana (si no, 'A00001' se mezclaria con 'A000010'). 2) Si no, "contiene" en codigo o nombre.
      let items = await db.query(`${baseSelect}\n WHERE i.ItemCode = @articulo`, itemParams);
      if (items.length === 0) {
        items = await db.query(`${baseSelect}\n WHERE i.ItemCode LIKE @like OR i.ItemName LIKE @like\n ORDER BY i.ItemCode`, itemParams);
      }
      if (items.length === 0) return text(`No se encontro ningun articulo para '${term}'.`);

      if (items.length > 1) {
        return text({
          cantidad: items.length,
          ...(items.length >= top ? { nota: `Se muestran los primeros ${top}. Afina la busqueda o usa el codigo exacto.` } : {}),
          articulos: items,
          sugerencia: "Para ver el detalle por deposito, volve a llamar con el codigo exacto.",
        });
      }

      const item = items[0];
      if (item.inventariable !== "Y") {
        return text({ articulo: item, nota: "El articulo no es inventariable: no maneja stock por deposito." });
      }
      const depositos = await db.query(
        `SELECT
            w.WhsCode AS deposito,
            h.WhsName AS nombreDeposito,
            w.OnHand AS enMano,
            w.IsCommited AS comprometido,
            w.OnOrder AS enPedido,
            w.OnHand - w.IsCommited + w.OnOrder AS disponible,
            w.MinStock AS stockMinimo
         FROM OITW w
         JOIN OWHS h ON h.WhsCode = w.WhsCode
         WHERE w.ItemCode = @code
           ${incluirDepositosSinMovimiento ? "" : "AND (w.OnHand <> 0 OR w.IsCommited <> 0 OR w.OnOrder <> 0)"}
         ORDER BY w.WhsCode`,
        { code: item.codigo }
      );
      const sum = (k: string) => depositos.reduce((acc: number, d: any) => acc + Number(d[k] ?? 0), 0);
      return text({
        articulo: item,
        depositos,
        totales: { enMano: sum("enMano"), comprometido: sum("comprometido"), enPedido: sum("enPedido"), disponible: sum("disponible") },
        ...(depositos.length === 0 ? { nota: "Sin existencias ni movimientos en ningun deposito." } : {}),
      });
    })
  );
}
