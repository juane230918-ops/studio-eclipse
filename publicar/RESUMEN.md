# Cómo publicar una versión de ECLIPSE (para el chat del juego)

> Todavía no está activo. No publiques nada hasta que el dueño confirme que el servidor y el repositorio de descargas están listos.

## Qué pasa al publicar
1. GitHub Actions, en el repositorio privado del juego, exporta **un solo `ECLIPSE.exe`** (Godot 4.4.1, Windows 64 bits, `.pck` incrustado).
2. `publicar.mjs` calcula el tamaño y el sha256, y firma la ficha.
3. Sube el `.exe` a una Release llamada `build-N` del repositorio privado `eclipse-descargas`.
4. Envía la ficha firmada a Supabase. La función comprueba la firma y que el `.exe` subido sea el mismo, y la guarda.

**El paquete no se cifra ni se comprime.** Se sube el `.exe` tal cual. Lo que se firma es la ficha, después de exportar y antes de registrar; lo hace el script solo.

## Qué hay que añadir al repositorio del juego
- `publicar/publicar.mjs`: sin cambios. Necesita Node 20 o superior, que ya viene en GitHub Actions.
- `.github/workflows/publicar-eclipse.yml`: a partir de `eclipse.yml`. Falta poner la exportación de Godot donde se indica; el resultado debe quedar en `salida/ECLIPSE.exe`.

## Orden que ejecuta
```bash
node publicar/publicar.mjs --exe salida/ECLIPSE.exe --build 12 --version 0.112 --canal pruebas --notas notas.txt
```
`--inactiva` la registra sin que la reciba nadie.

## Secretos del repositorio del juego (solo nombres)
| Secreto | Para qué |
|---|---|
| `ECLIPSE_FIRMA_PRIVADA` | Firmar. 64 caracteres. Nunca en el código, en el juego ni en el loader. |
| `DESCARGAS_TOKEN` | Subir a `eclipse-descargas`. Clave de GitHub limitada a ese repositorio, con permiso *Contents: Read and write*. |

No son secretos: `DESCARGAS_REPO` y `SUPABASE_URL`. **No hace falta ninguna clave de Supabase.**

## Campos de la ficha (tabla `versiones`)
| Campo | Tipo | Valor |
|---|---|---|
| `build` | entero | Siempre mayor que el último. Decide si hay actualización. |
| `version` | texto | Lo que ve el jugador. Letras, números, `.`, `-` y `_`; máximo 32. Puede repetirse. |
| `archivo` | texto | `build-N/ECLIPSE.exe`. Lo pone el script. |
| `tamano` | entero | Bytes. Lo pone el script. |
| `sha256` | texto | 64 caracteres en minúscula. Lo pone el script. |
| `notas` | texto | Novedades, sin formato. Máximo 8000 caracteres. |
| `canal` | texto | `pruebas` o `estable`. |
| `activa` | sí/no | `true` salvo con `--inactiva`. |
| `firma` | texto | 128 caracteres. La pone el script. |
| `creada` | fecha | La pone el servidor. |

Texto exacto que se firma (Ed25519): `ECLIPSE-BUILD-v1|build|version|archivo|tamano|sha256`

## Reglas
- Publica primero en `pruebas`: solo la ve la cuenta del dueño. Después se pasa a `estable` desde el loader (Administración → Publicar versión), sin volver a subir nada.
- Un build no se puede reutilizar ni sustituir. Si algo sale mal, publica otro con un número mayor.
- Si falla a mitad, se puede volver a lanzar igual: continúa sin duplicar.
- Desde 1,7 GB avisa; con 2 GB o más no publica.
- El juego debe terminar con código 0 al cerrarse con normalidad. Si se cierra con error en los primeros 30 segundos tras actualizarse, el loader ofrece volver a la versión anterior.
- Las partidas siguen en `%APPDATA%\Godot\app_userdata\ECLIPSE`. No cambies el nombre del proyecto en Godot, o el juego las buscaría en otra carpeta.
- No guardes el `.exe` como *artifact* de Actions: el espacio gratuito es de 500 MB.
