# POS en el teléfono

## Activación del servidor

1. Usa HTTPS en el dominio definitivo del POS y una instancia persistente de Next.js con Node. Ejecuta `npm ci` en la versión nueva.
2. Con las variables de Appwrite de la instalación, ejecuta `npm run setup:db -- --only=push_subscriptions`. Se crea una colección privada. La clave de ejecución del servidor necesita acceso a documentos y lectura de sesiones de usuarios (`users.read`). Usa una clave con permisos de esquema solo para la migración.
3. Genera un par de claves una sola vez con `npx web-push generate-vapid-keys --json`. Guarda los valores de `publicKey` y `privateKey` en las variables de servidor `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`. Configura `VAPID_SUBJECT` con un contacto real en formato `mailto:correo@dominio`. Conserva las mismas claves en cada despliegue. Nunca publiques la clave privada.
4. Establece `POS_PUSH_WORKER=true` en **una sola instancia** del servidor. Ejecuta `npm run build` y `npm start`. No hace falta modificar las funciones de Appwrite. Sin las claves, el POS sigue mostrando los avisos dentro de la web.
5. Comprueba con una venta de prueba que el teléfono recibe el aviso con POS cerrado y que, tras cerrar sesión, deja de recibirlo. Repite con un ajuste de inventario hecho por otra cuenta.

## Instalación y permisos

El súper admin abre **Menú → Instalar app**. En Chrome para Android puede aparecer el botón de instalación o la opción de añadir a la pantalla de inicio del menú ⋮. En iPhone pulsa **Ir al punto de venta** y, desde la página principal en Safari, usa **Compartir → Agregar a pantalla de inicio → Agregar**. Si aparece la opción de abrir como app web, déjala activada.

Solo el súper admin puede acceder a la guía y a las opciones de instalación del POS. El manifiesto estático de POS 2.1 contiene únicamente datos públicos de presentación para que iOS lo lea sin cookies. Las ventanas instaladas conservan el modo independiente al iniciar sesión. El navegador controla los accesos directos manuales. La instalación no concede permisos adicionales. Cada persona inicia sesión con su propia cuenta, incluso en un teléfono compartido. El POS necesita conexión a internet.

Cada usuario abre **Notificaciones → Activar avisos en este dispositivo** y acepta el permiso del sistema. En iOS 16.4 o posterior se debe abrir desde el icono instalado. Al cerrar sesión se cancela la suscripción del dispositivo. Es necesario volver a activarla al entrar.

## Alcance y entrega

- Los tres roles reciben pagos de sus sucursales autorizadas. Los administradores tienen acceso global según las reglas existentes. Se usa la venta completada para efectivo, tarjeta, QR, enlaces, QR estáticos, mensualidades y cobros personalizados. Un pago externo se avisa cuando queda registrado como venta en POS.
- Admin y súper admin reciben cambios de stock ajenos, incluidas ventas, anulaciones, reservas y devoluciones. El autor se toma del registro del POS. Las entradas manuales usan la auditoría para evitar un segundo aviso por el mismo movimiento.
- Los avisos muestran importes o cantidades y pueden verse en la pantalla bloqueada según los ajustes del teléfono. El panel conserva los últimos 30 durante la sesión de la página.
- Se consulta Appwrite cada 10 segundos con una ventana de dos minutos. La deduplicación y los reintentos son en memoria. Si el proceso se detiene no recupera avisos push anteriores a su reinicio. La entrega también depende de la red, los permisos del sistema y la vigencia de la sesión.
