# Reporte diario para agentes

El MCP en `/api/mcp` permite consultar reportes y, con autorización explícita, modificar productos. La ruta JSON `/api/agent/daily-report` mantiene su acceso de solo lectura. Ambas rutas requieren autenticación.

## Conectar Antigravity, Claude y ChatGPT con OAuth

1. En el POS, verifica que el MCP esté activo en Configuraciones.
2. Usa `https://pos.vcfashionschool.edu.bo/api/mcp` como URL del servidor MCP remoto.
   - En [Antigravity local](https://antigravity.google/docs/build-mcp-servers/), añade el servidor por URL o vuelve a conectar el complemento POS existente. Deja que la aplicación detecte el cliente automáticamente. Esto cubre la aplicación, el IDE y la CLI locales.
   - En [Claude web o Desktop](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), añade un conector personalizado con OAuth y el cliente de Claude (CIMD).
   - En ChatGPT, selecciona OAuth con detección automática o CIMD.
3. Inicia sesión en el POS como administrador o superadministrador y revisa los permisos antes de autorizar. Los administradores solo pueden consultar sus sucursales asignadas. Los superadministradores tienen acceso a todas las sucursales y gestionan el token global. Los cajeros quedan excluidos. Si cambia tu rol, vuelve a conectar la aplicación.

El servidor publica metadatos en `/.well-known/oauth-protected-resource/api/mcp` y `/.well-known/oauth-authorization-server`. El POS verifica los metadatos oficiales de [Antigravity](https://antigravity.google/oauth/client-metadata.json), [Claude](https://claude.ai/oauth/mcp-oauth-client-metadata) y [ChatGPT](https://chatgpt.com/oauth/client.json). Cada aplicación tiene una dirección de retorno fija. El POS vincula el código de un solo uso, la renovación y la revocación al cliente que recibió el consentimiento y exige PKCE S256. El permiso `pos.read` solo sirve en el MCP. Las credenciales duran 15 minutos. Si la aplicación solicita también `offline_access`, pueden renovarse hasta 30 días desde la autorización.

Cada autorización canjeada ocupa un documento privado `oauth_*` en `mcp_settings`, separado de `global`. La rotación del token manual o la desactivación del MCP invalidan las autorizaciones anteriores. El endpoint de revocación permite invalidar una conexión individual. Se verifican la cuenta y el perfil en cada consulta.

## Escritura de productos

Las conexiones existentes conservan sus permisos. Para habilitar la escritura, vuelve a conectar la aplicación mediante OAuth. Si permite elegir alcances, solicita `pos.read products.write` y opcionalmente `offline_access`. Selecciona **Autorizar lectura y escritura de productos** en el POS. Con **Autorizar solo lectura** siguen disponibles las cuatro consultas originales. Si la aplicación pidió únicamente `pos.read`, el POS solo ofrece lectura. El token manual nunca habilita escritura.

Los administradores pueden operar en sus sucursales asignadas y los superadministradores en todas. El POS comprueba el rol y la sucursal de origen en cada operación. Las altas requieren una sucursal activa con prefijo de SKU. Las ventas, pagos y perfiles de usuarios no se modifican.

| Herramienta | Uso |
| --- | --- |
| `product_catalog_options` | Consulta IDs de sucursales y categorías activas. Para altas, usa una sucursal con `canCreateProducts` habilitado. |
| `product_get` | Consulta una ficha por `productId`, incluidos stock, precios y estado. Para localizar un producto activo por SKU usa `inventory_stock`. |
| `product_create` | Alta con `branchId`, `name`, `price` y SKU automático. La cantidad inicial predeterminada es cero. |
| `product_update` | Cambia campos puntuales por `productId`. Admite `name`, `description`, `price`, `cost`, `barcode`, `unit` y `categoryId`. Conserva SKU, sucursal y existencias. |
| `product_set_stock` | Cambia `minStock`, `maxStock` o `quantity`. Para fijar la cantidad final incluye `expectedQuantity` obtenida mediante `product_get`. |
| `product_upload_image` | Reemplaza la foto por `productId` con `mimeType` y `base64` sin prefijo. Admite JPEG, PNG, WebP y HEIC/HEIF de hasta 12 MiB. El servidor comprime la foto. |
| `product_deactivate` | Desactiva por `productId` y conserva el historial. |
| `product_batch_apply` | Aplica directamente de 1 a 200 altas y ediciones, incluidas cantidades, en grupos automáticos de 20. |
| `product_batch_prepare` | Revisión manual opcional. Prepara hasta 20 altas y ediciones por lote, incluidas cantidades. Requiere confirmación personal en el POS. |
| `product_request_status` | Consulta el estado y los IDs resultantes con el `requestId` devuelto por el servidor. |

Las modificaciones individuales se ejecutan inmediatamente. Para cada operación de escritura o preparación de lote envía una `requestKey` única de 8 a 100 caracteres. Si se interrumpe la respuesta, repite la misma clave y los mismos datos en la misma conexión. Los cambios quedan asociados al usuario en el historial. Los ajustes de cantidad también generan movimientos.

### Ejemplo de lote

Envía a `product_batch_apply` un objeto como el siguiente, sustituyendo los IDs y la clave.

```json
{
  "requestKey": "importacion-2027-01-02-01",
  "items": [
    {"action": "create", "branchId": "SUCURSAL", "name": "Agua", "price": 7, "quantity": 20},
    {"action": "update", "productId": "PRODUCTO", "cost": 4, "price": 9}
  ]
}
```

El POS aplica los grupos en orden sin pedir confirmaciones. Cada grupo se guarda completo o se revierte. Para actualizar una cantidad incluye `expectedQuantity` con el stock actual y `quantity` con el saldo final. Cada ID puede aparecer una vez por solicitud y se rechazan altas idénticas dentro de la misma solicitud.

Comprueba `status`, `applied`, `total` y `rows` antes de informar el resultado. Solo `applied` como estado confirma la operación completa. Si un grupo falla, el POS se detiene. `partial` indica que ya se guardaron grupos anteriores y `failed` que no se guardó ninguno. `error.from` y `error.to` indican el grupo afectado y `error.row` identifica la fila cuando es posible, contando desde 1. Con `unknown` o una interrupción, reintenta con la misma clave, conexión y datos completos en el mismo orden. Se omiten los grupos guardados. Una vez guardado el primer grupo, puedes consultar el progreso con `product_request_status` y `requestId`. Si necesitas corregir datos, verifica primero el resultado y envía únicamente las filas pendientes con una clave nueva.

Para revisión manual opcional, usa `product_batch_prepare` y entrega el enlace `confirmationUrl` al usuario. Durante diez minutos podrá revisar, confirmar o cancelar con la misma cuenta. Comprueba `status` antes de informar el resultado. Solo `applied` confirma los cambios. Si la ficha o las existencias que se quieren modificar cambian antes de confirmar, solicita una nueva vista previa. Cada lote se guarda en una sola transacción.

Para instalar en otro entorno, crea la colección privada de solicitudes cifradas con `node scripts/setup-database.js --only=mcp_product_requests`. Esta colección guarda las vistas previas y resultados necesarios para evitar duplicados.

## Integraciones con token manual

Tanto el MCP como la ruta JSON conservan el encabezado siguiente.

```text
Authorization: Bearer <AGENT_REPORT_TOKEN>
```

Configura `AGENT_REPORT_TOKEN` con un valor largo y aleatorio en el entorno del servidor. No lo expongas en el navegador ni lo incluyas en el repositorio.

Los superadministradores pueden administrar el MCP desde `Configuraciones` en
el POS. Desde allí pueden activarlo, desactivarlo y generar o rotar el token.
El token se cifra antes de guardarse en la colección privada `mcp_settings` y
se muestra completo únicamente después de generarlo, para copiarlo una sola
vez.

La herramienta MCP `daily_income_report` acepta una fecha opcional en formato `YYYY-MM-DD`. Si se omite, usa el día actual de Bolivia (`America/La_Paz`). Devuelve los ingresos en BOB por sucursal, total de ventas, efectivo, QR, tarjeta, productos/materiales, mensualidades, cobros personalizados y productos cuyo stock está en o por debajo de su mínimo.

## Herramientas de inventario

El mismo token habilita estas consultas de solo lectura:

| Herramienta                  | Parámetros opcionales                                                                                                                | Resultado                                                                                                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `inventory_stock`            | `branchId`, `search` (nombre, SKU o código de barras), `status` (`all`, `in_stock`, `low_stock`, `out_of_stock`), `page`, `pageSize` | Existencias actuales de productos activos, con cantidad, mínimo, máximo, costo, precio y estado. Devuelve hasta 100 filas por página y el total de coincidencias.                                      |
| `inventory_report`           | `branchId`                                                                                                                           | Conteo completo de productos por estado y sucursal, valor conocido al costo y hasta 100 alertas de stock bajo o agotado. `alerts.truncated` indica si hay más; usa `inventory_stock` para recorrerlas. |
| `inventory_movements_report` | `dateFrom`, `dateTo`, `branchId`, `productId`, `page`, `pageSize`                                                                    | Conteos completos de entradas, salidas, ajustes y transferencias, por sucursal, más movimientos paginados. Por defecto cubre los últimos 30 días; acepta períodos de hasta 366 días.                   |

Las fechas son locales a la zona horaria configurada en el POS. `branchId` y `productId` son identificadores internos; `inventory_stock` devuelve los identificadores de producto y sucursal. Los reportes actuales respetan la sucursal de origen del producto; los movimientos son eventos históricos. Si falta el costo de un producto, queda fuera de `knownCostValue` y se cuenta en `productsWithoutCost`. Las cantidades de unidades distintas no se suman entre productos.

Ejemplo de configuración para un agente compatible con MCP:

```json
{
  "mcpServers": {
    "pos": {
      "url": "https://tu-dominio.example/api/mcp",
      "headers": {
        "Authorization": "Bearer ${AGENT_REPORT_TOKEN}"
      }
    }
  }
}
```

La herramienta está pensada para generar un reporte diario programado. El horario de ejecución lo define el agente o el automatizador que consuma este MCP.
