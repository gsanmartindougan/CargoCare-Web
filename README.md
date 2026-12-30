# CargoCare Web

Panel React + Vite para CargoCare. Requiere Node 20.19+ (o Node 22.12+) y la API Go en ejecución.

```sh
npm ci
npm run dev
```

Abre http://127.0.0.1:4175. Vite reenvía `/v1` a `http://127.0.0.1:8085` por defecto. Se puede cambiar el origen con `CARGOCARE_API_ORIGIN`. En producción, sirve `dist/` con fallback a `index.html` para `/tareas` y `/proyectos`, y reenvía `/v1` a la API sin quitar el prefijo.

El selector de espacio es global; el espacio y los filtros se conservan en la URL. La interfaz llama **Proyectos** al recurso existente `/subjects`: no requiere migrar registros ni cambiar los contratos del backend. La búsqueda y las pestañas de estado filtran la página cargada; el selector de proyecto cambia el listado que se solicita al servidor.

```sh
npm test
npm run test:e2e
```

La prueba E2E utiliza Chromium (`CHROMIUM_PATH` si el ejecutable no está en `/usr/bin/chromium`) y una API simulada aislada; no crea ni modifica datos reales.
