# Instalación paso a paso: conectá una IA a SAP Business One

**Instructivo para consultores SAP: cómo armar un conector MCP de solo lectura**

## Datos que tenés que reemplazar

Todo lo que veas entre `< >` es tuyo: reemplazalo y **borrá también los signos**.

| Marcador | Qué poner | Ejemplo | Dónde aparece |
|---|---|---|---|
| `<TU_SERVIDOR>` | Tu SQL Server. | `localhost` | `demo.env` |
| `<TU_BASE>` | Tu base de pruebas. | `SBO_PRUEBA` | Script SQL y `demo.env` |
| `<CLAVE_FUERTE>` | Una clave nueva para `mcp_ro`. | No uses un ejemplo | Script SQL y `demo.env` |

La carpeta `C:\Dev\sap-b1-mcp` es una **sugerencia**. Si usás otra, cambiala en todos los comandos.

Versión 1.0 · Diciembre 2026

---

## 1. Qué vas a lograr

Vas a poder preguntarle a una IA, en castellano, cosas como:

- "¿Cuánto stock hay del artículo A00001 en cada depósito?"
- "¿Cuántas facturas de venta abiertas hay y cuánto se debe?"
- "¿Qué campos de usuario tiene la tabla de socios de negocio?"

La IA consulta la base de SAP y contesta. En el modo demo **no puede modificar nada**.

### El instructivo de un vistazo

| 🧭 Entender | 🛠️ Instalar | 💬 Usar | 🔒 Cuidar |
|---|---|---|---|
| Secciones 1 y 2 | Secciones 4 y 5 | Sección 6 | Secciones 3, 7 y 8 |

## 2. Cómo funciona

| Término | Qué significa |
|---|---|
| **IA / asistente** | El programa con el que chateás (Claude, Gemini, etc.). |
| **MCP** (Model Context Protocol) | Un estándar para que una IA use herramientas externas. Funciona como un "enchufe" común. |
| **Servidor MCP** | El programa que armamos. Recibe el pedido de la IA, consulta la base y devuelve el resultado. Corre en tu PC. |
| **Herramienta (tool)** | Cada acción que el servidor ofrece, por ejemplo "ver stock de un artículo". |
| **Login** | El usuario y la clave con los que se entra a SQL Server. |

El recorrido es este:

```text
👤 Vos  ──►  🤖 IA  ──►  🔌 Servidor MCP  ──►  🗄️ SQL Server (SAP B1)
 preguntás    elige una      consulta              devuelve
              herramienta    la base               los datos

                ◄────────────  la respuesta vuelve  ────────────
```

### Dos conectores, dos usos

| | `sapb1-demo` | `sapb1-dev` |
|---|---|---|
| Para qué | Demos y consultas | Desarrollo |
| Usuario SQL | `mcp_ro` (solo lectura) | `sa` u otro con permisos |
| ¿Puede cambiar la base? | **No** | **Sí** |
| ¿Se usa con clientes? | Solo con datos de prueba | **Nunca** |

> ✅ **Para empezar, instalá solo `sapb1-demo`.**

## 3. Antes de empezar: reglas que no se negocian

> ⛔ **Leé estas cuatro reglas antes de instalar nada.**

1. **Usá una base de prueba o ficticia.** Todo lo que la IA consulta (clientes, precios, saldos) viaja al proveedor de la IA. El solo lectura evita cambios, **no** evita que se vean los datos.
2. **Nunca se escribe por SQL en SAP:** ni `INSERT`, `UPDATE` o `DELETE` sobre tablas de sistema o sus campos de usuario, ni crear o modificar tablas por SQL. SAP no lo soporta. Las vías soportadas son la interfaz, DI API, Service Layer y DTW.
3. **Las claves no se comparten:** no van en el chat, ni en el proyecto, ni en OneDrive, ni en git.
4. **Licencias:** si vas a usarlo con un cliente, validá antes con SAP o tu partner qué implica para las licencias el acceso directo a la base. *No verificado.*

## 4. Qué necesitás

| Requisito | Detalle |
|---|---|
| Windows | Con PowerShell (la consola de Windows). |
| Node.js 22 o superior | El motor que ejecuta el conector. Se baja de nodejs.org. |
| SQL Server | Con acceso por TCP (puerto habitual 1433) y "autenticación SQL" habilitada. |
| Un usuario `sysadmin` | Solo una vez, para crear el usuario de solo lectura. |
| SSMS | SQL Server Management Studio, para correr los scripts. |
| SAP Business One 10.0 sobre SQL Server | **Con HANA no funciona tal como está.** Otras versiones: no verificado. |
| Una IA compatible con MCP | Claude Desktop, Claude Code u otra (ver paso 6). |
| Git | Para bajar el código. También podés usar el botón **Code → Download ZIP** de GitHub. |

Para chequear Node.js, abrí PowerShell y corré:

```powershell
node -v
```

## 5. Instalación paso a paso

```text
1 Compilar ► 2 Revisar ► 3 Usuario ► 4 Configurar ► 5 Probar ► 6 Conectar ► 7 Preguntar
```

### Paso 1. Copiar el proyecto y compilarlo

Bajá el código a una ruta **sin tildes y fuera de OneDrive**. "Compilar" es transformar el código en el programa que se ejecuta.

```powershell
git clone https://github.com/lautarogerman/mcp-sap-b1-consultores.git C:\Dev\sap-b1-mcp
```

```powershell
cd C:\Dev\sap-b1-mcp
```

```powershell
npm ci
```

```powershell
npm run build
```

```powershell
npm test
```

> ✅ **Resultado esperado:** **118 pruebas pasadas**. No necesita base de datos.

### Paso 2. Revisar que tu base tenga las columnas necesarias

En SSMS, sobre tu base de prueba, corré el archivo `docs\sql\02_validar_columnas.sql`.

> ✅ **Resultado esperado:** **0 filas**. Si aparecen filas, esas columnas no existen en tu versión y hay que revisar la herramienta que las usa.

### Paso 3. Crear el usuario de solo lectura

Corré esto en SSMS con un usuario `sysadmin`. Antes reemplazá `<TU_BASE>` por el nombre de tu base y `<CLAVE_FUERTE>` por una clave nueva. `db_datareader` es el permiso de SQL Server que solo deja leer.

```sql
USE master;
GO

CREATE LOGIN mcp_ro
    WITH PASSWORD = N'<CLAVE_FUERTE>',
         CHECK_POLICY = ON,
         CHECK_EXPIRATION = OFF,
         DEFAULT_DATABASE = <TU_BASE>;
GO

USE <TU_BASE>;
GO

CREATE USER mcp_ro FOR LOGIN mcp_ro;
ALTER ROLE db_datareader ADD MEMBER mcp_ro;
GO
```

Recomendado: impedir que lea la tabla de usuarios de SAP, que guarda las claves cifradas.

```sql
USE <TU_BASE>;
GO

DENY SELECT
    ON OUSR
    TO mcp_ro;
GO
```

Para verificar, conectate **como `mcp_ro`** y corré:

```sql
SELECT
    SUSER_NAME() AS Login,
    IS_SRVROLEMEMBER('sysadmin') AS EsSysadmin,
    IS_MEMBER('db_owner') AS EsDbOwner,
    IS_MEMBER('db_datareader') AS EsDatareader,
    IS_MEMBER('db_datawriter') AS EsDatawriter;
```

> ✅ **Resultado esperado:** `EsDatareader = 1` y los demás en `0`.

### Paso 4. Crear el archivo de configuración

El archivo `demo.env` guarda los datos de conexión. Va **fuera del proyecto**, en tu carpeta de usuario.

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.sapb1-mcp"
```

```powershell
Copy-Item C:\Dev\sap-b1-mcp\.env.example "$env:USERPROFILE\.sapb1-mcp\demo.env"
```

```powershell
notepad "$env:USERPROFILE\.sapb1-mcp\demo.env"
```

El `Copy-Item` reemplaza el archivo si ya existe: hacelo solo la primera vez. Completá:

```text
DB_SERVER=<TU_SERVIDOR>
DB_PORT=1433
DB_DATABASE=<TU_BASE>
DB_USER=mcp_ro
DB_PASSWORD=<CLAVE_FUERTE>
DB_TRUST_SERVER_CERT=true
DB_ENCRYPT=false
MAX_ROWS=200
QUERY_TIMEOUT_MS=15000
```

- La clave va **sin comillas**.
- Si SQL Server está en otra PC: `DB_ENCRYPT=true` y un certificado válido.
- `MAX_ROWS` es el máximo de filas por consulta; `QUERY_TIMEOUT_MS`, el tiempo máximo en milisegundos.

### Paso 5. Probar la conexión

```powershell
cd C:\Dev\sap-b1-mcp
```

```powershell
npm run inspector:cli
```

> ✅ **Resultado esperado:** la lista de **9 herramientas**. Esto confirma que el conector arranca; la conexión con la base la confirmás en el paso 7, con la primera pregunta.

### Paso 6. Conectarlo a tu IA

En todos los casos se le dice a la IA lo mismo: "para usar este conector, ejecutá `node` con el archivo `dist\demo.js`". La clave **no** se escribe acá.

Antes de editar un archivo de configuración, hacé una copia.

#### Opción A: Claude Code (probado)

```powershell
claude mcp add sapb1-demo --scope user -- node "C:\Dev\sap-b1-mcp\dist\demo.js"
```

La primera vez, abrí `claude` en una carpeta y aceptá que confiás en ella. Después verificá:

```powershell
claude mcp list
```

> ✅ **Resultado esperado:** `sapb1-demo` con estado **Connected**.

#### Opción B: Claude Desktop (configuración probada)

1. **Ajustes → Desarrollador → Editar configuración.**
2. Agregá este bloque (si `mcpServers` ya existe, sumá solo `sapb1-demo` adentro):

```json
{
  "mcpServers": {
    "sapb1-demo": {
      "command": "node",
      "args": ["C:\\Dev\\sap-b1-mcp\\dist\\demo.js"]
    }
  }
}
```

3. Las barras van **dobles** (`\\`).
4. Cerrá Claude Desktop por completo y abrilo de nuevo.

#### Otras IA

Sirve cualquier programa que admita servidores MCP **locales** (tipo "stdio": el programa lo arranca en tu PC). Un chat web sin esa función no puede usarlo. Revisá la documentación de cada uno. *No verificado.*

### Paso 7. Primera pregunta

Escribile a la IA:

> Usando sapb1-demo, hacé un ping y decime la base, el usuario y la versión de Business One.

Tiene que responder con tu base y el usuario `mcp_ro`.

## 6. Qué le podés pedir

| Herramienta | Qué hace | Pregunta de ejemplo |
|---|---|---|
| `ping` | Prueba la conexión y muestra compañía y versión. | "¿Estás conectado a SAP?" |
| `buscar_tablas` | Busca tablas por nombre. | "¿Qué tablas tienen que ver con facturas de venta?" |
| `describir_tabla` | Columnas, claves y campos de usuario con sus valores válidos. | "¿Qué campos de usuario tiene OCRD?" |
| `buscar_columnas` | Dice en qué tablas está una columna. | "¿En qué tablas está la columna CardCode?" |
| `consulta_select` | Ejecuta una consulta de lectura. | "Los 5 clientes con mayor saldo." |
| `socio_negocio` | Ficha de un cliente o proveedor. | "Datos y contactos del cliente C40000." |
| `documentos_abiertos` | Facturas, pedidos, entregas y notas de crédito abiertos. | "¿Cuántos pedidos abiertos hay?" |
| `facturas_sin_entregar` | Facturas de reserva con mercadería pendiente. | "¿Qué facturas quedaron sin entregar?" |
| `stock_articulo` | Stock por depósito y disponible. | "Stock del artículo A00001." |

**Disponible** = en mano − comprometido + en pedido.

**Verificá siempre los números** contra SAP antes de mostrarlos o decidir algo: la IA puede interpretar mal una pregunta.

## 7. Cómo está protegido el modo demo

| Capa | Qué hace |
|---|---|
| 1. Usuario de solo lectura | SQL Server rechaza cualquier escritura. **Es la barrera principal.** |
| 2. Control al arrancar | El conector se niega a consultar si el usuario es `sysadmin`, `db_owner`, `db_datawriter` o `db_ddladmin`. |
| 3. Validador | La consulta libre solo acepta un `SELECT` o `WITH ... SELECT`. |
| 4. Sin herramientas de escritura | El modo demo no las incluye. |
| 5. Límites | Máximo de filas y de tiempo por consulta. |
| 6. Registro sin datos | Los registros internos no guardan las consultas ni los datos. |

Ninguna capa protege la **confidencialidad**: `mcp_ro` puede leer casi toda la base.

## 8. Modo desarrollo (`sapb1-dev`): opcional y con cuidado

Suma herramientas para ver vistas y procedimientos, y para escribir en la base. Se configura igual, con un archivo `dev.env`, y se ejecuta `dist\dev.js`.

> ⚠️ **Advertencias**

- Con un usuario como `sa` **puede modificar o borrar cualquier cosa**.
- Antes de ejecutar un cambio pide una confirmación (`confirm: true`). Es una red de contención, **no** una garantía: el control que bloquea tablas de SAP se puede saltear y no detecta todos los casos.
- **No uses** `create_user_table` ni la opción `forceNative`: crean tablas o escriben en tablas de SAP por SQL, algo que SAP no soporta. Las tablas de usuario se crean con el Administrador de tablas de SAP o el SDK.
- Crear vistas o procedimientos propios en la base: validalo antes, caso por caso.
- Nunca en bases de clientes ni en demos.

## 9. Problemas frecuentes

| Qué ves | Causa probable | Qué hacer |
|---|---|---|
| "No se encontro el archivo de configuracion" | Falta `demo.env`. | Repetir el paso 4. |
| "Faltan variables de entorno de conexion" | `demo.env` incompleto. | Completar servidor, base, usuario y clave. |
| "Login failed for user 'mcp_ro'" | Clave mal escrita o usuario sin crear. | Revisar comillas y espacios; repetir el paso 3. |
| "El login de la base tiene permisos de escritura" | `demo.env` usa `sa` u otro usuario con permisos. | Usar `mcp_ro`. |
| "Not checked (folder not trusted)" | No confiaste en la carpeta. | Abrir `claude` en la carpeta y aceptar. |
| "Pending approval" | Falta aprobar el conector. | Abrir `claude` en la carpeta del proyecto, escribir `/mcp` y aprobar. |
| La IA no muestra las herramientas | No se reinició o editaste otro archivo. | Cerrar la app por completo y revisar la ruta. |
| "La consulta supero el tiempo maximo" | Consulta pesada. | Agregar filtros o subir `QUERY_TIMEOUT_MS`. |
| `truncated: true` | Hay más filas que `MAX_ROWS`. | Acotar la pregunta o subir `MAX_ROWS`. |

## 10. Cómo desconectarlo

En Claude Code:

```powershell
claude mcp remove sapb1-demo -s user
```

En otras IA, borrá el bloque `sapb1-demo` de su configuración. Para cortar el acceso desde SQL Server:

```sql
ALTER LOGIN mcp_ro DISABLE;
```

## Lista de control

- [ ] Uso una base de prueba o ficticia.
- [ ] El usuario `mcp_ro` solo tiene lectura (verificado).
- [ ] La clave está solo en `demo.env`.
- [ ] `npm test` pasa.
- [ ] La IA responde el ping con `mcp_ro`.
- [ ] Contrasté al menos un número contra SAP.
