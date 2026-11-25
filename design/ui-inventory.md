# Inventario UI · CargoCare Web

## C43 · Ficha del receptor · implementada en React

| Componente | Propósito | Responsive y comportamiento |
| --- | --- | --- |
| Pestañas Agenda/Archivos | Alternar calendario y galería sin navegar a otra ruta. Agenda es la pestaña inicial. | Escritorio: perfil 30%, panel 70%. Tablet/móvil: perfil encima del panel. |
| Galería C32 | Mostrar miniaturas de imágenes y tarjetas para documentos, junto a la acción existente de añadir archivo. | Tres columnas en escritorio; dos en tablet y móvil. Conserva estados vacío/cargado, permisos y acciones existentes. |
| Lista de tareas C42 | Mantener el calendario visible al recorrer tareas del día. | Scroll propio dentro de la columna de Agenda; el día seleccionado no cambia al desplazarla. |

## C44 · Gestión de ficha · implementada

| Componente | Propósito | Comportamiento |
| --- | --- | --- |
| Acciones de ficha | Abrir instrucciones, novedades, accesos e invitaciones desde el resumen del receptor. | Conserva el contexto de la ficha. |
| Modal de edición | Actualizar nombre y detalles del receptor, incluidas alergias y preferencias. | Campos por tipo; control de revisión concurrente al guardar. |
| Gestión de instrucciones | Editar y publicar versiones y consultar el historial. | La publicación crea una versión nueva; las anteriores se conservan. |
| Gestión de accesos | Ver miembros, rol y estado; invitar contactos CargoCare existentes con selección múltiple. | La invitación aparece en CargoCare y se acepta desde la bandeja; el correo solo verifica la cuenta. |

## C47 · Gestión del espacio e invitaciones recibidas · implementada

| Componente | Propósito | Comportamiento |
| --- | --- | --- |
| Modal de espacio | Editar nombre y zona horaria desde la ficha del espacio. | Tipo inmutable; guarda con auditoría y exige administración. |
| Bandeja recibida | Aceptar invitaciones destinadas a la cuenta CargoCare activa. | Lista solo invitaciones pendientes, vigentes, no revocadas y con permisos actuales; no revela el código. |

## C46 · Vista del espacio · aprobada e implementada

| Componente | Propósito | Comportamiento |
| --- | --- | --- |
| Columna Equipo | Buscar y filtrar miembros, invitar, editar roles y retirar acceso. | Comparte el ancho por igual con Receptores en escritorio; el directorio completo es solo para administración. |
| Columna Receptores | Listar fichas del espacio y ofrecer crear una nueva. | En móvil se apila debajo de Equipo. |

## C49 · Avatar y foto de perfil · propuesta pendiente

| Componente | Propósito y variantes | Comportamiento, accesibilidad y uso |
| --- | --- | --- |
| Avatar de identidad | Identificar a cuenta y receptor en navegación, listados y ficha. Variantes: foto circular, iniciales de respaldo, placeholder, carga y error. | El nombre sigue visible y accesible. Al fallar la imagen conserva las iniciales y el contenido. |
| Selector de foto | Elegir, previsualizar, guardar, cambiar o quitar una imagen JPEG, PNG o WebP de hasta 10 MiB. | Cuenta: hoja inferior en móvil. Receptor: acciones dentro del modal existente de edición. El borrado requiere confirmación. |

Flujos FigCraft: página 49 catálogo; página 50 contiene Cuenta móvil (W02) y edición de receptor escritorio (W01). API actual no expone fotos de perfil; propuesta visual únicamente, requiere soporte de servidor para funcionar.

## C50 · Centro de notificaciones · propuesta pendiente

| Componente | Propósito y variantes | Comportamiento, accesibilidad y uso |
| --- | --- | --- |
| Acceso de notificaciones | Campana en la navegación con contador de avisos no leídos. | Nombre accesible y estado legible; abre la bandeja sin perder la vista actual. |
| Tarjeta de notificación | Avisos de invitación y actividad de tareas/fichas, leídos o no leídos. | Orden más reciente primero; acción contextual abre el objeto relacionado. |
| Acciones de bandeja | Marcar todos los avisos como leídos; cerrar el panel. | Mantiene el contexto de la pantalla y refleja el cambio en la lista. |
| Estados de bandeja | Cargando, vacía y error con opción de reintento. | Diseñados para escritorio, tablet y móvil. |

Flujos FigCraft: página C50. Prototipo visual pendiente de aprobación. Notificaciones push fuera de alcance.

## C51 · Mensajería entre usuarios · implementado en web y Flutter

Fuente visual: [identidad 0.1](https://github.com/gsanmartindougan/CargoCare-Flutter/blob/main/design/visual-identity.md) y [tokens aprobados](https://github.com/gsanmartindougan/CargoCare-Flutter/blob/main/design/design-tokens.json). Página `C51 · Mensajería · catálogo y conversaciones · propuesta` del archivo canónico; catálogo C51-00, antes de las pantallas C51-01–11. Texto y formas editables, con componente e instancia nativos del compositor; sin fotos nuevas ni medios generados.

| Componente | Propósito, variantes y estados | Responsive, interacción y estilo |
| --- | --- | --- |
| Panel izquierdo y pestañas | Notificaciones, Chats y Contactos con contadores y selección independientes; lista e hilo dentro del panel. | Web/escritorio ≥1440 px: panel460 anclado a x16; 801–1439 px: drawer lateral sobre la vista actual; ≤800 px: pantalla independiente. Navbar centrada en ventana. Columna principal centrada en el espacio restante tras panel +48 px, fluida hasta1440 px. A1920 usa x524/ancho1380; desde1980 usa 1440 px centrados en área libre. Sin solape ni scroll horizontal. El eje principal no coincide con navbar en esta propuesta. Panel termina a16 px del borde inferior; lista/historial desplazan dentro, con pestañas y compositor fijos. Conserva hilo y borrador. Noto Sans y tokens aprobados. |
| Fila de conversación/contacto | Iniciales, nombre, último mensaje, hora y contador de no leídos; etiqueta individual, grupo o canal. | Selección visible, foco de teclado y zona mínima 48. El contador no sustituye su nombre accesible. Nombres largos envuelven; no exponer correos en listas. |
| Descubrimiento exacto y solicitudes | Correo exacto o identificador público; solicitud enviada, recibida, aceptar y rechazar. | Sin directorio ni coincidencias parciales. Por correo, confirmación genérica; por código público, nombre y código. Chat deshabilitado hasta aceptar, salvo excepción de equipo aprobada. |
| Conversación y compositor | Encabezado, mensajes entrantes/salientes, fecha y estado de envío, campo y Enviar. | Cuerpo 16/24, metadatos 12/18, radios 8/12, controles 48. Enviando, error con reintento y desconexión conservan borrador y evitan duplicación. No se proponen estado en línea ni confirmaciones de lectura. |
| Selector de tipo y participantes | Crear individual, grupo o canal; nombre y selección de contactos aceptados. | En escritorio/tablet panel de creación; móvil una tarea por vista. Grupo: conversación compartida. Canal: solo administradores publican, resto lectura. |
| Permisos de canal | Miembro con aviso de solo lectura, administrador con compositor. | No mostrar un campo de envío operativo a miembros lectores. Administrador de canal independiente de administrador de espacio. |
| Acción Mensaje desde Equipo | Administrador activo de espacio inicia un chat con miembro activo sin solicitud; el miembro puede responder. | Reutiliza el chat individual y muestra el vínculo al espacio. Solo miembros autorizados por la API; sin otro directorio ni navegación duplicada. |
| Identificador público en Cuenta | Código alfanumérico único estable y acción Copiar; confirmación de copia. | Campo visible, seleccionable y con nombre accesible. Ejemplos distintos por persona; formato/longitud final pendientes del contrato. Login y correo conservan su función actual. |

El ajuste está descrito en [C51](interface-spec.md#c51--panel-anclado-y-contenido-ampliado--implementado). Frames C51-17 Inicio y C51-18 Espacios representan web a 1920×1080. Revisión implementada `1a1b30d0634`; conserva la revisión previa `1a1b2fd47ff` y las versiones `1a1b2ec6f5b` y `1a1b2d99074`.

La revisión aprobada original `1a1b16e45d7`, la composición izquierda `1a1b2d99074` y los ajustes `1a1b2ec6f5b` y `1a1b30d0634` están implementados. La columna llega a 1440 px y se centra en el espacio libre a la derecha del panel; la navbar sigue centrada en ventana. El drawer web para 801–1439 px se superpone a la vista actual y se cierra con botón, Escape o clic fuera; hasta 800 px se conserva la pantalla independiente. Notificaciones, Chats, hilo y compositor mantienen coherencia.

Decisión final: en escritorio/web el módulo Notificaciones/Chats vive en el shell de todas las vistas autenticadas y conserva pestaña, hilo, scroll y borrador al navegar. Móvil usa pantallas independientes; tablet adopta panel o pantalla según anchura útil. Transporte compartido por sesión y estado de conexión común, sin duplicar conexión por pantalla.

## C57 · Detalle de tarea web · alternativas propuestas

| Elemento | Propósito y variantes | Responsive, interacción y estados |
| --- | --- | --- |
| Cabecera y estado | Contexto «Tarea», estado Pendiente y ficha Casa 1 · Demo CargoCare. | Mantiene orden de lectura y texto explícito; navegación de retorno visible. El conteo de proceso pasa a su timeline en C. |
| Resumen y metadatos | Descripción vacía, fecha y asignación sin datos confirmados. | A agrupa el resumen; B usa una banda de contexto y fila compacta. No inventa valores. |
| Paneles compactos | Instrucciones conserva la lectura publicada o su vacío; Novedades, Actividad y Archivos muestran una lista compacta o su vacío. | Controles iconográficos de 48 × 48 px: expandir = «Ampliar [panel]»; + = acción contextual existente. Cada control conserva nombre accesible, tooltip en hover/foco y anillo visible de foco de 2 px. Instrucciones no añade acciones ajenas al producto. |
| Novedades | Notas e incidencias compactas; vacío real: «Todavía no hay novedades.» | Icono + conserva «Añadir novedad» y el modal existente; expandir abre el contenido en modal. No se fusiona con la actividad automática. |
| Actividad | Reutiliza `TaskActivity`: cambios, comentarios y resultados con actor, hora y detalle; vacío real: «Todavía no hay actividad.», igual que `TaskProcessPanel`. | Icono + conserva «Comentario»; expandir abre la misma actividad en modal. La fila «Paso completado» del modal está marcada MUESTRA y usa autor/fecha de ejemplo. |
| Archivos | Lista compacta con nombre, tamaño y persona que subió el archivo; vacío real: «Todavía no hay archivos.» | Icono + conserva «Añadir archivo» solo con permiso de carga; expandir abre la misma lista en modal. |
| Modal ampliado | Muestra el contenido y la acción contextual del panel seleccionado; el frame presenta Actividad y el mismo patrón se aplica a Instrucciones, Novedades y Archivos. | Escritorio 920×784 centrado; tablet 778×1032; scroll interno para contenido largo. Móvil 390×980 a pantalla completa. Botón × y Escape cierran; clic fuera cierra en escritorio/tablet. Atrapa el foco, bloquea el scroll del fondo y devuelve foco al botón Ampliar. En móvil cierra por × o volver. |
| Timeline del proceso | Presenta fases ordenadas y sus pasos con estado textual. Deriva la fase actual de la primera fase con un paso pendiente; `TaskProcess` no tiene un campo explícito de fase actual. Si `total_steps > 0` y no quedan pasos pendientes, muestra el proceso completo sin fase actual; sin fases/pasos, usa el estado vacío del proceso. | C: timeline vertical en escritorio y móvil; en anchos intermedios fluye a una columna. La fase y el estado del paso usan texto además de marcadores. Si faltan nombres se marca el texto como muestra; no se inventan fases ni pasos adicionales. La captura muestra fase y paso 1/1 completados, pero la tarea sigue Pendiente hasta registrar resultado; el frame mantiene ambos estados separados. |
| Acción principal | Registrar resultado, etiqueta visible y color primario aprobado. | Mantiene prioridad visual y área de interacción; móvil queda disponible tras el contenido sin depender de hover. |

Alternativas editables en FigCraft, página 50: A (resumen + secciones, escritorio, tablet y móvil), B (banda de contexto + secciones horizontales, escritorio y móvil) y C (resumen en columna + timeline y paneles de Novedades/Actividad divididos, escritorio, tablet y móvil). A y B: escritorio 1440, tablet 834, móvil 390; C: escritorio 1440×900, tablet 834×1112 y móvil 390×980. Modales C: escritorio 1440×900, tablet 834×1112 y móvil 390×980. Entre anchos, las columnas se reducen y apilan antes de comprimir el texto. Estados representados: Pendiente y vacíos descritos arriba; carga/error se mostrarían junto a la sección y preservarían la acción de reintento pertinente. Sin movimiento decorativo; transición de secciones inmediata, y cualquier apertura contextual futura usaría 180 ms con `motion.curve`, desactivada con `prefers-reduced-motion`. Propuesta visual; interacción no prototipada ni aprobada para implementar. Los frames de modal son representaciones estáticas: cierre, foco, bloqueo de fondo y scroll quedan especificados, no ejecutables en el archivo.
