# Panel Familiar

Panel web ligero, sin proceso de build, para publicar directamente en GitHub Pages. Incluye una vista de dashboard para pantallas grandes, gestión móvil, selección de día para consultar sus eventos, navegación diaria del menú con flechas, carrusel de fotos que cambia cada siete minutos, modo reposo con foto, hora, fecha y clima después de dos minutos de inactividad en cualquier dispositivo con sesión iniciada, sincronización Realtime y actualización de respaldo cada 30 segundos. En navegadores antiguos donde no se carga el SDK v2, usa una conexión compatible mediante XMLHttpRequest y actualización periódica (sin Realtime).

## Requisitos

- Un proyecto Supabase.
- Cuentas de Supabase Auth para los miembros de la familia. Desactiva los registros públicos.
- Una página de GitHub Pages servida por HTTPS.

## Configuración en Supabase

1. Abre **SQL Editor > New query**, pega el contenido actualizado de `supabase/schema.sql` y pulsa **Run**. Además de crear las tablas y políticas, añade las relaciones para asignar eventos y tareas a varias personas y migra automáticamente las asignaciones existentes. Es seguro volver a ejecutarlo al actualizar el esquema. También crea los perfiles Alicia, Mamá, Papá, Jaime y Hogar y el bucket privado `family-photos`.
2. En **Authentication > Users**, crea una cuenta por persona y desactiva los registros públicos. En los metadatos de cada usuario, asigna `family_member_id` así: Alicia `member-1`, Mamá `member-2`, Papá `member-3`, Jaime `member-4` y Hogar `member-5`. La app selecciona automáticamente el perfil asociado a la sesión. El SQL activa Realtime; las políticas permiten datos solamente a sesiones autenticadas y el bucket de fotos es privado.
3. En **Project Settings > API**, copia la **Project URL** y la clave pública **anon / publishable** a `js/config.js` (`supabaseUrl` y `supabaseAnonKey`). No pongas nunca la `service_role` en el navegador.

Al iniciar sesión por primera vez en cada dispositivo se conserva la sesión de Supabase. Los metadatos vinculan cada cuenta al perfil que muestra la app; el selector se bloquea para esa cuenta, pero se pueden seguir asignando tareas y eventos a cualquier miembro. Estos metadatos solo identifican el perfil en la interfaz: todas las cuentas autenticadas comparten los mismos permisos familiares de RLS. Cambia nombres y colores en `family_members` cuando quieras.

En los formularios móviles puedes marcar varias personas para un evento o una tarea. Si un evento no tiene ninguna persona marcada, se considera de toda la familia; las tareas requieren al menos una persona. Para activar esta función en una instalación existente, ejecuta el SQL actualizado antes de publicar los archivos nuevos.

El esquema también crea dos rutinas semanales: «Recoge la ropa sucia», asignada a Alicia los martes y a Jaime los viernes. Al abrir el panel, se generan automáticamente las ocurrencias de los próximos 14 días sin duplicarlas. Como GitHub Pages es estático, deben abrirse la web al menos una vez dentro de ese periodo para que se creen las siguientes tareas; no se generan mientras todos los dispositivos estén cerrados. Ejecuta el `schema.sql` actualizado y publica los archivos para activar las rutinas.

El calendario muestra quién es el responsable del día según la fecha local: Alicia en días impares y Jaime en días pares.

El fondo desenfocado usa `images (1).jpg` en la raíz del proyecto. Incluye ese archivo al publicar; si el repositorio de GitHub es público, la imagen también será accesible públicamente.

Todos los días a las 20:30, según la hora local del dispositivo, la web muestra un resumen de los eventos del día siguiente. Cada evento tiene una casilla para incluirlo o excluirlo del aviso. El resumen aparece en los dispositivos que tengan la web abierta y con sesión iniciada; no es una notificación del sistema ni se muestra cuando la web está cerrada.

En horizontal, el botón **Pantalla completa** intenta usar el modo nativo del navegador y oculta la cabecera del panel. Si Safari no admite pantalla completa desde una página web, solo se puede ocultar la interfaz del panel; para quitar también las barras de Safari, añade la web a la pantalla de inicio.

## Avisos por correo

La app avisa a las otras cuentas familiares cuando se añade, edita o elimina un evento, cuando se guarda o elimina un menú, y al crear una tarea. No envía avisos al editar, completar o borrar tareas ni al subir o borrar fotos. Los destinatarios son las cuentas de Supabase Auth que tengan un correo y `family_member_id` asociado a uno de los perfiles; quien hizo el cambio queda excluido.

1. Crea una cuenta en [EmailJS](https://www.emailjs.com/) y en **Email Services** conecta tu Gmail. Prueba el servicio desde EmailJS. En **Account > Security**, activa el acceso a la API desde entornos de servidor para permitir que la Edge Function de Supabase la invoque. El plan gratuito incluye 200 solicitudes mensuales; Gmail también puede aplicar sus propios límites.
2. En **Email Templates**, crea una plantilla y configura estos campos: **To Email** `{{to_email}}`, **Subject** `{{subject}}` y el contenido del mensaje `{{message}}`. Deja **CC** y **BCC** vacíos: la función envía un correo individual a cada destinatario.
3. Copia el **Service ID**, el **Template ID**, la **Public Key** y la **Private Key** desde EmailJS. En Supabase, abre **Edge Functions > Secrets** y añade `EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY` y `EMAILJS_PRIVATE_KEY` con sus valores. La Private Key debe permanecer solo como secreto de Supabase; no la pongas en archivos de la web ni la compartas por chat.
4. Instala e inicia sesión en [Supabase CLI](https://supabase.com/docs/guides/cli), y despliega desde la carpeta del proyecto con `supabase functions deploy family-change-notification --project-ref mzvukyvesrxjgsspctih`.

La función usa el JWT de la sesión para identificar quién hizo el cambio; las credenciales de EmailJS se guardan en los secretos de Supabase, no en `js/config.js`. Si el cambio se guarda pero falla el envío, la app lo indicará sin perder el cambio.

## Publicar en GitHub Pages

1. Sube `index.html`, `css/`, `js/` y `supabase/` a la rama/carpeta que publica Pages.
2. En **Settings > Pages**, selecciona esa rama y carpeta como origen.
3. Abre la URL HTTPS publicada. Si faltan las claves, verás un aviso de configuración y no aparecerán datos de ejemplo. La app solo muestra datos reales después de iniciar sesión en Supabase.

## Ajustes opcionales

- Cambia las coordenadas y el nombre de ciudad en `js/config.js`; el tiempo usa Open-Meteo sin clave.
- Para usar una pantalla menor de 768 px en modo dashboard o viceversa, utiliza **Cambiar vista**.
- La carga de fotos admite imágenes de hasta 8 MB. No incluyas secretos de servidor en `config.js`: GitHub Pages sirve estos archivos públicamente.
