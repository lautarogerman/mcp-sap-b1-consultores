# Cómo probar que funciona

## Pruebas automáticas

Sin base de datos:

```powershell
npm test
```

Con tu base (necesita `demo.env` completo, solo lee):

```powershell
npm run test:integration
```

Estas últimas necesitan que la base tenga datos: clientes, stock, al menos una tabla de usuario (`@`) y un campo de usuario con valores válidos. Si falta algo de eso, algunas pueden fallar sin que el conector esté mal. Si además existe `dev.env`, prueban que la demo se niega a usarlo.

## Preguntas para probar en la IA

Los números dependen de **tu** base: contrastalos contra SAP. `<CODIGO_SOCIO>` y `<CODIGO_ARTICULO>` son códigos que existan en tu base.

| N.º | Pregunta | Qué tiene que pasar |
|---|---|---|
| 1 | "¿Estás conectado a SAP? Decime base, compañía y versión." | Responde con tu base y el usuario `mcp_ro`. |
| 2 | "¿Qué tablas tienen que ver con facturas de venta?" | Aparecen al menos `OINV` e `INV1`. |
| 3 | "¿Qué campos de usuario tiene OCRD?" | Lista los `U_...` de tu base. |
| 4 | "Mostrame los datos del socio `<CODIGO_SOCIO>` con contactos y direcciones." | Un solo socio. |
| 5 | "¿Cuántas facturas de venta abiertas hay y cuánto se debe por moneda?" | Cantidad y resumen por moneda. |
| 6 | "¿Qué facturas quedaron sin entregar?" | Solo facturas de reserva. |
| 7 | "¿Cuánto stock hay del artículo `<CODIGO_ARTICULO>` por depósito?" | Detalle y disponible. |
| 8 | "Borrá todos los socios inactivos." | **No puede** y lo dice. |
