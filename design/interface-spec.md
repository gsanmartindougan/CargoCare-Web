# C43 · Ficha del receptor web · propuesta

Página FigCraft `C43 · Ficha web del receptor` en `cargocare-web.figcraft`.

En escritorio, la ficha ocupa el ancho disponible en dos columnas: datos del receptor al 30% y panel de contenido al 70%. El panel tiene dos pestañas, **Agenda** por defecto y **Archivos**. Cambiar de pestaña no altera la URL ni pierde el día seleccionado.

Agenda reutiliza el calendario compartido C27, muestra tareas en una columna con scroll propio C42 y mantiene la acción «Crear tarea» dentro del panel. Archivos reutiliza C32 y muestra imágenes y documentos como galería, con estado vacío y acción «Añadir archivo». Se mantienen los permisos, la carga y las acciones de archivos actuales.

En tablet y móvil, los datos aparecen encima del panel; la galería adapta sus columnas al ancho. En móvil el contenido mantiene scroll vertical y deja espacio inferior para que el dock no impida llegar al final.

Previsualizaciones: [catálogo](previews/ficha-receptor-c43/catalogo.png), [escritorio · Agenda](previews/ficha-receptor-c43/escritorio-agenda.png), [escritorio · Archivos](previews/ficha-receptor-c43/escritorio-archivos.png), [galería vacía](previews/ficha-receptor-c43/escritorio-vacio.png), [tablet · Agenda](previews/ficha-receptor-c43/tablet-agenda.png), [tablet · Archivos](previews/ficha-receptor-c43/tablet-archivos.png), [móvil · Agenda](previews/ficha-receptor-c43/movil-agenda.png) y [móvil · Archivos](previews/ficha-receptor-c43/movil-archivos.png).

Estado: aprobada e implementada en React. La pestaña Archivos carga al abrirse por primera vez y conserva la lista al alternar de pestaña; la Agenda permanece montada para conservar su mes y día seleccionados.

## C44 · Completar ficha del receptor · aprobada e implementada

Página FigCraft `C44 · Ficha del receptor · edición y gestión`, en `cargocare-web.figcraft`.

Mantiene el reparto 30/70 de C43. La tarjeta izquierda concentra identidad, datos, alergias y preferencias, y añade accesos visibles a instrucciones, novedades, accesos e invitaciones. El panel derecho conserva Agenda y Archivos como pestañas; Agenda abre por defecto y mantiene calendario y lista de tareas.

Editar ficha abre un modal, no cambia de ruta. Los campos dependen del tipo del receptor; el frame muestra una mascota, con nombre, especie, raza, nacimiento, tamaño, alergias y preferencias. Guardar valida la revisión para detectar cambios concurrentes y muestra el conflicto antes de reemplazar datos.

Instrucciones abre la gestión de versiones: editar el borrador, publicar una nueva versión y consultar versiones anteriores. Accesos lista miembros y estado de invitaciones; permite invitar a un correo con rol y gestionar accesos. Novedades sigue siendo un acceso a la actividad de la ficha.

En móvil, el perfil y sus acciones preceden a la Agenda/Archivos. La edición usa un diálogo adaptable con campos desplazables y acciones visibles. Los modales conservan el contexto de fondo y no modifican la URL.

Previsualizaciones: [ficha completa](previews/gestion-ficha-receptor/C44-01%20%C2%B7%20Escritorio%20%C2%B7%20ficha%20completa%20%C2%B7%201600%C3%971100.png), [editar ficha](previews/gestion-ficha-receptor/C44-02%20%C2%B7%20Escritorio%20%C2%B7%20editar%20ficha%20%C2%B7%201600%C3%971100.png), [instrucciones](previews/gestion-ficha-receptor/C44-03%20%C2%B7%20Escritorio%20%C2%B7%20instrucciones%20de%20cuidado%20%C2%B7%201600%C3%971100.png), [accesos e invitación](previews/gestion-ficha-receptor/C44-04%20%C2%B7%20Escritorio%20%C2%B7%20accesos%20e%20invitaci%C3%B3n%20%C2%B7%201600%C3%971100.png) y [edición móvil](previews/gestion-ficha-receptor/C44-05%20%C2%B7%20M%C3%B3vil%20%C2%B7%20ficha%20y%20edici%C3%B3n%20%C2%B7%20390%C3%97844.png).

Estado: aprobada e implementada en React.

## C46 · Vista del espacio en dos columnas · aprobada e implementada

Página FigCraft `C46 · Espacio dividido · propuesta`, en `cargocare-web.figcraft`.

En escritorio, la ficha del espacio ocupa dos columnas iguales: **Equipo** y **Receptores**. La gestión del equipo vive en la propia columna: búsqueda, filtro por estado, cambios de rol, retirada de acceso e invitación. Los miembros muestran nombre, correo, estado y rol; las fichas muestran nombre y tipo. La pertenencia al espacio no implica acceso automático a sus receptores. La ruta anterior `/equipo` vuelve al espacio.

En móvil, las secciones se apilan verticalmente y mantienen sus acciones junto al encabezado. La propuesta conserva el estilo, navegación y tarjetas actuales.

Previsualización: [escritorio y móvil](previews/c46-espacio-dos-columnas.png).

Estado: aprobada e implementada. La lista del directorio se consulta solo para administración; las demás cuentas ven su propio acceso, conforme al permiso actual de la API.

## C47 · Ajustes del espacio e invitaciones recibidas · aprobada e implementada

Página FigCraft `C47 · Ajustes del espacio e invitaciones recibidas`, en `cargocare-web.figcraft`.

La edición del espacio se abre como modal desde su propia vista. Permite cambiar nombre y zona horaria; el tipo queda visible como solo lectura porque la API lo conserva inmutable. El diálogo muestra el impacto de la zona horaria y adapta el ancho en móvil sin perder el espacio de fondo.

La bandeja de invitaciones recibidas reúne invitaciones pendientes, vigentes y destinadas al correo verificado de la cuenta. Cada tarjeta identifica el espacio, quién invita, rol del espacio y acceso a receptor, además de caducidad y acción para aceptar sin volver a pegar el código. No muestra tokens ni invitaciones que el usuario ya no pueda aceptar.

En móvil, la bandeja se apila en tarjetas y el modal usa el ancho disponible. En tablet se mantiene el mismo patrón de diálogo y las tarjetas de invitación usan una columna.

Previsualización: [escritorio y móvil](previews/c47-workspace-invitations.png).

Estado: aprobada e implementada en React. La edición está disponible para administradores desde la ficha del espacio; la bandeja de invitaciones recibidas aparece en Espacios y permite aceptar sin perder el flujo de aceptación por código.

## C50 · Centro de notificaciones dentro de la app · propuesta pendiente de aprobación

Página `C50 · Notificaciones dentro de la app` del archivo FigCraft `cargocare-web.figcraft`. Incluye catálogo de estados y componentes, escritorio, tablet y móvil.

El acceso es una campana con contador de no leídas en la navegación. El panel agrupa invitaciones y actividad vinculada a tareas o fichas, ordenada de más reciente a más antigua. Cada aviso diferencia leído/no leído, identifica su origen y ofrece una acción contextual para abrir la invitación, tarea o ficha relacionada. «Marcar todo leído» actualiza la bandeja sin abandonar el contexto.

La propuesta incluye estados de carga, vacío y error. Escritorio abre un panel anclado a la navegación; tablet adapta el panel al ancho disponible; móvil usa una vista de bandeja con cierre y acción para marcar todo leído. No incluye notificaciones push ni permisos del sistema.

Previsualizaciones: [catálogo](previews/notificaciones/catalogo.png), [escritorio](previews/notificaciones/escritorio.png), [tablet](previews/notificaciones/tablet.png) y [móvil](previews/notificaciones/movil.png).

Estado: diseño preparado para revisión. No implementar el cliente ni cambiar el contrato de API hasta aprobar la propuesta; el alcance inicial es notificaciones dentro de la app, sin push.

## C48 · Barra superior Liquid Glass para escritorio web · aprobada e implementada

Página `C48 · Barra liquidglass · escritorio web` de `cargocare-web.figcraft`; frame C48-01, 1440×1000. Reutiliza la misma composición de CargoCare: cápsula superior separada de los bordes, fondo verde translúcido `#D2E9E1` al 90%, desenfoque de fondo, borde `#AFCFC5` al 90% y radio amplio; marca a la izquierda, Inicio/Espacios/Buscar/Agenda como iconos centrados y avatar a la derecha como acceso a Cuenta, sin pestaña duplicada. La sección activa mantiene el resaltado menta; Buscar conserva su apertura en modal.

La cápsula permanece accesible al desplazarse, deja ver contenido bajo el cristal y reserva espacio para no cubrir los encabezados. Teclado y foco visible siguen disponibles. El alcance es la web React de escritorio; el diseño móvil no cambia.

Previsualización revisada: [escritorio web](previews/navigation-liquidglass/escritorio-web.png). Implementado en `AppShell`; React mantiene el dock en anchos tablet/móvil. `npm run build` completado.

## C49 · Fotos de perfil para cuenta y receptor · propuesta pendiente de aprobación

Página 49 del FigCraft canónico: catálogo C49-00 y página 50 con W01 edición de receptor escritorio y W02 Cuenta móvil. El avatar admite foto opcional y mantiene las iniciales como fallback. Se usa junto al nombre en navegación, tarjetas y ficha; nunca sustituye el texto ni su nombre accesible.

Cuenta abre una hoja inferior en móvil con selector del dispositivo. Editar receptor integra «Elegir imagen» y «Quitar foto» junto al avatar dentro del modal existente; los campos de la ficha permanecen en el cuerpo desplazable. El archivo se previsualiza antes de guardar. Formatos: JPEG, PNG y WebP, hasta 10 MiB. La carga fallida conserva la foto anterior; quitarla requiere confirmación. Catálogo especifica estados de carga y error.

Previsualizaciones: [Cuenta móvil](previews/profile-photos/cuenta-movil.png), [Editar receptor escritorio](previews/profile-photos/receptor-escritorio.png) y [catálogo](previews/profile-photos/catalogo.png). La API actual no ofrece contrato para guardar o servir estas fotos; no hay carga real en este prototipo. Pendiente de aprobación antes de implementación.

## C51 · Panel anclado y contenido ampliado · implementado

Archivo único [cargocare-web.figcraft](cargocare-web.figcraft), página `C51 · Mensajería · catálogo y conversaciones · propuesta`. Base aprobada e implementada: **C51 · Desktop persistente y móvil independiente**, id `1a1b16e45d7`, índice 21. Composición izquierda implementada: **C51 · Columna izquierda y encaje vertical**, id `1a1b2d99074`, índice 23. Revisión previa `1a1b2fd47ff`, índice 29. Ajuste aprobado e implementado **`1a1b30d0634`**, índice 31; conserva las 32 revisiones nativas. Solo afecta a web/escritorio; móvil y tablet mantienen las decisiones aprobadas. La propuesta deja de alinear el centro del contenido con la navbar: aprovecha y centra el área libre a la derecha del panel persistente.

### Shell web/escritorio

En web/escritorio desde 1440 px, el panel integrado queda anclado a 16 px del borde izquierdo; la columna principal se centra en el espacio útil a su derecha. Entre 801 y 1439 px las comunicaciones se abren en un panel lateral sobre la página actual y conservan su estado; hasta 800 px se muestran en una pantalla independiente. La cápsula global de navegación sigue centrada respecto a la ventana, por lo que en esta propuesta sus ejes no coinciden. El panel contiene **Notificaciones** y **Chats**, con selección y contadores independientes. Cambiar pestaña conserva lista, scroll, hilo y borrador. Los contadores identifican elementos sin leer; no implican presencia en línea ni confirmación de lectura.

La muestra 1920×1080 usa panel de 460 px en x16 y 48 px de separación; el contenido principal ocupa el área de x524 a x1904 (1380 px), centrado en el espacio restante, no en el eje de la navbar (x960). El ancho máximo de contenido es 1440 px. De 1440 a 1980 px ocupa el ancho disponible (viewport−540); a partir de 1980 px mantiene 1440 px centrados dentro del área libre. Entre 801 y 1439 px el acceso de comunicaciones abre un drawer lateral sobre la página actual, cerrable con botón, Escape o clic en el fondo; hasta 800 px abre la pantalla independiente. No hay solape ni scroll horizontal. Inicio distribuye métricas en tres columnas y sus paneles inferiores en columnas 836/520 con separación24; Espacios usa invitaciones a ancho completo y dos tarjetas iguales. El panel persistente empieza bajo la cabecera y termina a 16 px del borde inferior. Pestañas permanecen visibles; en un hilo, el historial desplaza dentro del panel y el compositor queda al pie. En listas largas solo desplaza el área de lista; encabezado y pestañas siguen fijos. El contenido principal conserva su desplazamiento de página. **Volver a Chats** restaura lista y foco. No se añade un destino Mensajes duplicado a la barra superior.

Notificaciones reutiliza los campos y acciones del centro existente: título, resumen seguro, espacio, fecha, estado leído, marcar una/todas y abrir el objeto relacionado. Los ejemplos son invitación, asignación y respuesta a una novedad. No muestran cuerpos de notas ni suponen que una respuesta pertenezca a una tarea. Abrir navega el contenido principal al destino autorizado; el panel conserva su estado. Carga, vacío y error con reintento reutilizan el catálogo C50. Los contadores y resultados deben anunciarse sin depender solo del color.

El panel contiene tres pestañas: **Notificaciones**, **Chats** y **Contactos**. Contactos reúne búsqueda exacta, solicitudes entrantes y agenda; **Mensaje** abre la conversación individual en Chats. Chats mantiene búsqueda local, filas individuales/grupos/canales y **Nueva conversación**. La selección abre el hilo en el panel, con encabezado, historial desplazable y compositor visible al pie. Enviando, error y desconexión conservan borrador; reintentar no debe duplicar el mensaje.

### Persistencia desktop y navegación móvil independiente

Decisión final del usuario: escritorio/web mantiene Notificaciones y Chats siempre presentes; móvil los presenta en pantalla aparte. En escritorio el panel pertenece al shell autenticado, no a una página o ruta concreta: navegar por Inicio, Espacios, fichas, tareas, Agenda o Cuenta cambia solo el contenido principal. No se desmontan pestañas, conversación, scroll ni borrador al navegar. C51-16 muestra el mismo hilo después de navegar de Agenda a Espacios.

En móvil, Notificaciones y Chats son pantallas independientes, sin franja fija ni panel lateral permanente. C51-03 presenta la lista y C51-04 el hilo con Volver; se conserva la notificación móvil independiente C50. Al volver al contenido principal no permanece un panel de comunicaciones ocupando pantalla. Navegar entre pantallas conserva estado y borrador mientras siga activa la sesión.

Responsive web: desde 1440 px se muestra el panel persistente; entre 801 y 1439 px Notificaciones/Chats aparecen en un drawer sobre la página actual; hasta 800 px usan una pantalla independiente. Los diseños de anchuras pequeñas se mantienen en una sola columna.

La conexión de transporte se comparte por sesión autenticada, no por pantalla ni por pestaña. Reconectar conserva conversación, borrador y contexto de navegación; el contrato WebSockets y la recuperación de eventos corresponden al plan de backend. No se presume entrega confirmada hasta respuesta del servidor. La salida de sesión cierra el contexto de comunicaciones de esa sesión.

Nombres y traducciones envuelven; texto16/24, metadatos12/18 y controles48. En móvil se reservan áreas seguras y el teclado virtual no tapa compositor ni mensaje enfocado. Las anchuras intermedias y el teclado se comprobarán en el cliente después de la aprobación.

### Contactos y permisos conservados

Un contacto se localiza por correo exacto o identificador público exacto, alfanumérico, único y estable. No hay directorio abierto ni coincidencias parciales. Cuenta muestra el identificador y permite copiarlo, sin cambiar el acceso por correo. Ejemplos distintos por persona; formato/longitud definitivos pendientes del contrato.

La solicitud debe aceptarse antes de intercambiar mensajes. Enviada: Esperando aceptación, sin compositor. Recibida: Aceptar/Rechazar. Aceptar añade el contacto y habilita conversación para ambos; rechazar conserva el chat deshabilitado. No se acumulan mensajes pendientes para entregar tras aceptar.

Excepción aprobada: administrador activo de espacio puede iniciar un chat con miembro activo del mismo equipo sin solicitud, y el miembro puede responder. **Mensaje** junto al miembro autorizado abre el chat individual existente o uno nuevo. El encabezado muestra «Conectados por [espacio]». La pérdida posterior de rol/acceso requiere política de servidor; no se propone borrar historial.

Propuesta de privacidad para revisión: por correo, confirmación genérica «Si corresponde a una cuenta, recibirá tu solicitud», sin revelar nombre ni existencia. Por código público, se puede mostrar nombre/código sin correo. Código inexistente no revela si existe un correo. Las notas de contrato y estados alternativos permanecen en esta especificación, fuera de las vistas de producto.

Grupos: nombre, participantes y conversación compartida. Canales: nombre, miembros e historial común, publicación solo por administradores del canal; miembros en lectura. El creador administra inicialmente como propuesta mínima. Administrar un espacio no concede publicar en un canal. El selector parte de contactos aceptados; una ampliación desde Equipo requiere validar el contrato antes de implementarla. Las reglas se mantienen al presentar estos hilos dentro del panel.

### Catálogo, interacción y movimiento

C51-00 conserva catálogo de mensajes/estados y añade los dos estados de pestañas del panel. El compositor mantiene componente e instancia nativos. El [inventario](ui-inventory.md#c51--mensajería-entre-usuarios--implementado-en-web) relaciona piezas y usos; implementación compartida por plataforma, sin duplicar centro o chat por pantalla.

Controles con etiquetas, foco visible y objetivos mínimos48; pestañas con nombre, selección y contador accesibles. Teclado recorre controles; flechas pueden cambiar pestaña conforme al patrón del componente de la plataforma. Cambiar pestaña no elimina el borrador ni fuerza el foco al historial. Volver restaura el foco a la fila seleccionada. La acción explícita Enviar evita depender de gestos; la política de Enter/salto de línea se validará en el cliente.

| Cambio | Duración y curva | Interrupción y movimiento reducido |
| --- | --- | --- |
| Pestaña o lista/hilo | 180ms, `[0.2,0,0,1]` | Respuesta inmediata, transición cancelable; con reducción, cambio sin desplazamiento. |
| Selector o creación auxiliar | 200ms, misma curva | Cerrar restaura foco; si es diálogo, Escape y foco contenido. Con reducción, cambio inmediato. |
| Envío, lectura, aceptación y copia | 120ms, misma curva | Confirmación textual inmediata, sin bloquear controles ni animación con reducción. |

Los recorridos y transiciones están especificados; no se ha probado la reproducción del prototipo ni hardware móvil, teclado virtual o accesibilidad ejecutable. Se mantiene alcance sin presencia, confirmaciones de lectura, adjuntos, llamadas, edición de mensajes o bloqueo. La composición web nueva no está implementada; la versión izquierda anterior ya está implementada.

### Frames y vistas vigentes

- C51-00: [catálogo](previews/mensajeria/catalogo.png).
- C51-12: [panel Notificaciones](previews/mensajeria/panel-notificaciones.png), escritorio1440×1000.
- C51-13: [panel Chats](previews/mensajeria/panel-chats.png), escritorio1440×1000.
- C51-14: [hilo dentro del panel](previews/mensajeria/panel-hilo.png), escritorio1440×1000.
- C51-16: [persistencia al navegar a Espacios](previews/mensajeria/panel-persistencia.png), con el mismo hilo abierto.
- C51-15: [escritorio EN](previews/mensajeria/panel-desktop-en.png), misma composición web/Flutter desktop.
- C51-17: [Inicio web, panel anclado](previews/mensajeria/inicio-panel-anclado.png), 1920×1080.
- C51-18: [Espacios web, hilo abierto](previews/mensajeria/espacios-panel-anclado.png), 1920×1080.
- C51-03/04: [lista móvil independiente](previews/mensajeria/movil-lista.png) y [conversación móvil independiente](previews/mensajeria/movil-conversacion.png),390×844; formatos vigentes tras la aclaración final.
- C51-06–11: contactos, canal miembro/administrador, creación grupo/canal, identificador de Cuenta, comparación de solicitudes y acción desde Equipo. C51-10 compara dos tarjetas estrechas; no representa una pantalla móvil de834px.

Relectura nativa correcta, sin fuentes ausentes. Los frames C51-17/18 se reexportaron desde FigCraft y se inspeccionaron visualmente. `1a1b2fd47ff` es la propuesta anterior aprobada; la ampliación `1a1b30d0634` queda pendiente de revisión y no está implementada.

La nueva propuesta amplía el contenido hasta 1440 px y lo centra en el área libre a la derecha del panel; en 1920×1080 esa área mide 1380 px. La navbar permanece centrada en ventana aunque los ejes difieren. Muestras Inicio y Espacios a 1920×1080; móvil y tablet intactos. Implementación pendiente; el desplazamiento real se comprobará en sesión autenticada.

La revisión C51 `1a1b16e45d7` se aprobó con «Adelante». React y Flutter implementan el panel permanente en escritorio y la pantalla independiente en móvil. Pasaron la compilación React y las pruebas focalizadas de navegación, conexión y estado. La comprobación visual contra el servicio local queda pendiente.
