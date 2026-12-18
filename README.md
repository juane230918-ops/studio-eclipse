# STUDIO ECLIPSE — plataforma de distribución de ECLIPSE

Un launcher de escritorio para Windows, estilo plataforma de juegos, con cuentas, biblioteca,
noticias, descargas cifradas, actualizaciones automáticas y panel de administración.
El juego se distribuye **cifrado** y se aloja en las *Releases* de tu repositorio de GitHub.

```
INICIAR SESIÓN → BIBLIOTECA → INSTALAR → JUGAR
```

## Estructura
| Carpeta | Qué es |
|---|---|
| `ui/` | La interfaz (HTML/CSS/JS): cuenta, biblioteca, noticias y admin |
| `src-tauri/` | El núcleo en Rust: cuentas, descarga, cifrado, instalación, arranque |
| `build.ps1` | Script para compilar `STUDIO_ECLIPSE.exe` en tu PC con Windows |

---

## 1. Compilar el ejecutable (en tu PC con Windows)

Instala una sola vez:
1. **Rust** → https://rustup.rs (instala el toolchain MSVC).
2. **Visual Studio Build Tools** con *«Desarrollo para escritorio con C++»* → https://visualstudio.microsoft.com/visual-cpp-build-tools/

Luego, antes de compilar, abre `build.ps1` y pon tu repositorio real en la línea
`ECLIPSE_GITHUB_REPO`. Click derecho en `build.ps1` → **Ejecutar con PowerShell**.

Al terminar tendrás:
- `src-tauri/target/release/STUDIO_ECLIPSE.exe` → el launcher.
- `src-tauri/target/release/bundle/nsis/…setup.exe` → el instalador para repartir.

> La primera compilación tarda varios minutos (descarga e indexa las librerías). Las siguientes son rápidas.

---

## 2. Publicar el juego (desde el propio launcher)

1. Abre STUDIO ECLIPSE, crea tu cuenta y entra.
2. Ve a **Administración** y escribe la **contraseña de administrador** (te la paso por el chat; no está escrita en este repositorio).
3. En **Publicar una versión**:
   - **Archivo o carpeta del juego:** tu `ECLIPSE.exe` (o la carpeta exportada de Godot).
   - **Versión:** por ejemplo `1.0.0`.
   - **Nombre del .exe:** `ECLIPSE.exe`.
   - **Carpeta donde guardar:** una carpeta vacía cualquiera.
   - Añade las **noticias** que verán los jugadores.
   - Pulsa **GENERAR PAQUETE**. Se crean dos archivos: `eclipse-x.pak` (el juego **cifrado**) y `catalog.json`.
4. En GitHub: tu repositorio → **Releases → Draft a new release** → *Tag* `v1.0.0` → arrastra **los dos archivos** → **Publish release**.

Listo. Los jugadores verán ECLIPSE en su biblioteca y podrán instalarlo.

### Actualizaciones
Para publicar una actualización, repite el paso 2 con una versión nueva (`v1.1.0`) y súbela como otra Release. Los jugadores que ya tienen el juego verán el botón **ACTUALIZAR** automáticamente.

---

## 3. Cómo funciona para el jugador
- **Crea su cuenta** una vez. A partir de ahí el launcher funciona **sin conexión** (solo necesita Internet para descargar o actualizar el juego). La sesión se recuerda.
- Pulsa **INSTALAR**: ve progreso real, porcentaje, MB, velocidad, y puede **pausar y reanudar**.
- El launcher **verifica el hash SHA-256**, **descifra** el paquete e instala el juego en `%LOCALAPPDATA%\StudioEclipse\games\eclipse`.
- El botón pasa a **JUGAR** y ejecuta `ECLIPSE.exe`.

## Protección incluida
- **El proyecto de Godot no se distribuye**: solo subes el `.exe` exportado, y además va cifrado.
- **Cifrado AES-256-GCM** de los paquetes. La clave está incrustada y ofuscada en el launcher.
- **Verificación de integridad** por SHA-256 en cada descarga: un paquete manipulado o dañado se rechaza.
- **Contraseña de administrador** verificada con PBKDF2 (en el binario solo está su huella, nunca la contraseña).
- **Cuentas locales** con contraseña protegida por PBKDF2 + salt.

## Límites honestos (para que los tengas claros)
- El cifrado protege el paquete **en tránsito y en reposo**, pero como el launcher tiene que descifrarlo para jugar, la clave vive dentro del `.exe`. Esto **dificulta** la ingeniería inversa, no la hace imposible. Es el mismo límite que tiene cualquier DRM de cliente.
- Las cuentas son **locales por equipo** (no hay servidor): no se comparten entre ordenadores y no hay recuperación de contraseña central. Es lo que permite el funcionamiento offline que pediste.
- Si cambias la contraseña de administrador o la clave de cifrado, hay que **recompilar** el launcher.
- Un `.exe` sin firmar mostrará el aviso de SmartScreen la primera vez. Para quitarlo hace falta un certificado de firma de código.

---
*El proyecto original de ECLIPSE (Godot) no se incluye ni se modifica en este repositorio.*
