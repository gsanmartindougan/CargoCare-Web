# CargoCare Web: preparación de un equipo de desarrollo

Esta guía prepara la web React, la API Go y PostgreSQL para desarrollo local. Los tres proyectos están en repositorios privados independientes.

## Requisitos

- Acceso de lectura a `CargoCare-Web`, `CargoCare-API` y `CargoCare-DB` en GitHub. `gh auth status` permite comprobar la sesión existente.
- Git y GitHub CLI (`gh`).
- Node.js **20.19+** o **22.12+**, con npm. El proyecto usa Vite 8; [Vite documenta esos mínimos](https://vite.dev/guide/).
- Docker con Docker Compose.
- Go **1.26.4** y [Air](https://github.com/air-verse/air), para ejecutar la API con recarga automática. Air se instala con Go 1.25 o superior.
- Un navegador y un editor, por ejemplo VS Code.

Para trabajar únicamente en componentes y estilos basta con Git, `gh`, Node.js/npm y un navegador. Para usar inicio de sesión, datos y el resto de flujos de la aplicación, prepara también Docker, Go y Air.

## 1. Clonar los repositorios

Las credenciales de `gh` ya están configuradas. En una terminal:

```sh
mkdir cargocare-dev
cd cargocare-dev
gh repo clone gsanmartindougan/CargoCare-DB
gh repo clone gsanmartindougan/CargoCare-API
gh repo clone gsanmartindougan/CargoCare-Web
```

Los tres directorios quedan al mismo nivel. Si ya existe `cargocare-dev`, entra en esa carpeta y ejecuta los tres comandos `gh repo clone`.

## 2. Configurar e iniciar PostgreSQL

En `CargoCare-DB`, crea el archivo local de configuración:

```sh
cd CargoCare-DB
cp .env.example .env
```

En PowerShell, usa `Copy-Item .env.example .env` en lugar de `cp`.

Edita `CargoCare-DB/.env` y asigna contraseñas locales a `POSTGRES_PASSWORD` y `APP_DB_PASSWORD`. No reutilices la contraseña administrativa para la API. No subas `.env` a Git.

Arranca PostgreSQL y aplica todas las migraciones:

```sh
docker compose up -d --wait db
docker compose run --rm migrate up
docker compose run --rm api-db-user
```

La base queda en `127.0.0.1:5432`; el esquema resultante cumple el requisito actual de la API, la migración 26.

## 3. Configurar e iniciar la API

En otra terminal, desde la carpeta `cargocare-dev`, entra en `CargoCare-API`:

```sh
cd CargoCare-API
cp .env.example .env
```

En PowerShell, usa `Copy-Item .env.example .env`. Edita `CargoCare-API/.env` y pon en `PGPASSWORD` el mismo valor que `APP_DB_PASSWORD` en `CargoCare-DB/.env`. Deja `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` vacías salvo que estés configurando notificaciones push. La clave TOTP también es opcional hasta que se use esa función.

Inicia Mailpit y la API:

```sh
docker compose up -d --wait mailpit
air
```

Deja esta terminal abierta mientras trabajas. La API escucha en el puerto `8085`. Mailpit captura los correos de desarrollo; su bandeja está en <http://127.0.0.1:8025>.

Instalación de Air, si todavía no está disponible en el equipo:

```sh
go install github.com/air-verse/air@latest
```

Comprueba que el directorio `bin` de Go esté en el `PATH` (`$(go env GOPATH)/bin` en macOS/Linux; `%USERPROFILE%\go\bin` en Windows). La [guía de Air](https://github.com/air-verse/air#installation) describe otras opciones.

## 4. Iniciar la web

En una tercera terminal, desde `cargocare-dev`:

```sh
cd CargoCare-Web
npm install
npm run dev
```

Abre <http://127.0.0.1:4174>. Usa exactamente `127.0.0.1`; el servidor de Vite está configurado para ese host y ese puerto. En desarrollo, Vite reenvía `/v1` a la API local de `127.0.0.1:8085`, por lo que no hace falta definir `VITE_API_URL`.

## Puertos locales

| Servicio | Dirección |
| --- | --- |
| Web (Vite) | `http://127.0.0.1:4174` |
| API | `http://127.0.0.1:8085` |
| PostgreSQL | `127.0.0.1:5432` |
| Bandeja de correo de prueba (Mailpit) | `http://127.0.0.1:8025` |
| SMTP local (Mailpit) | `127.0.0.1:1025` |

## Problemas habituales

- **No se puede iniciar sesión o cargar datos:** confirma que la API está ejecutándose con `air` y que PostgreSQL está listo.
- **Error de contraseña al conectar la API:** compara `PGPASSWORD` de API con `APP_DB_PASSWORD` de DB.
- **Falla `docker compose run --rm api-db-user`:** revisa `APP_DB_PASSWORD` en el `.env` de DB y vuelve a ejecutar el comando.
- **El puerto 4174 está ocupado:** cierra el otro servidor web. Vite usa `--strictPort` y no cambia de puerto automáticamente.
- **No llegan los correos de verificación:** revisa la bandeja de Mailpit en `http://127.0.0.1:8025`; en desarrollo los mensajes no se entregan a internet.

## Datos y credenciales

GitHub contiene el código, el esquema y las migraciones, no el volumen PostgreSQL de otro equipo ni sus archivos `.env`. Este procedimiento crea una base local nueva. Si se necesitan datos existentes, hay que trasladarlos mediante un respaldo acordado por separado.

No publiques `.env`, tokens, contraseñas, claves TOTP ni claves VAPID.

## Referencias del proyecto

- [Web](https://github.com/gsanmartindougan/CargoCare-Web)
- [API: desarrollo local](https://github.com/gsanmartindougan/CargoCare-API/blob/main/README.md)
- [DB: PostgreSQL y migraciones](https://github.com/gsanmartindougan/CargoCare-DB/blob/main/README.md)
- [Descargas de Go](https://go.dev/dl/)
