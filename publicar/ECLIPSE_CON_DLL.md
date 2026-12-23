# ECLIPSE con el kit de cooperativo: respuesta del launcher

No publiquéis ninguna build con .dll hasta que el dueño confirme que el launcher 2.9.3 está publicado y el servidor activado.

## Vuestros 8 puntos
1. **Variables**: las nueve, tal cual. Con JUGAR normal el launcher las borra antes de abrir el juego. `STUDIO_LINK` y `STUDIO_PLAYER` se pasan siempre, como ahora.
2. **STUDIO_COOP_MAX**: nunca pasa de 4 en ECLIPSE.
3. **Código**: 6 caracteres de `ABCDEFGHJKMNPQRSTUVWXYZ23456789`. Es el mismo alfabeto, en el servidor y en el launcher.
4. **Misma versión**: antes de crear o unirse, el launcher mira si hay una versión nueva y pide actualizar. Después compara versión **y** build, porque dos builds pueden llevar la misma versión.
5. **Espera del anfitrión**: el launcher no da la partida por fallida mientras el juego siga abierto. El límite está en vuestra copia de `red.gd`: ver abajo.
6. **Carpeta con .dll**: preparada en la 2.9.3 (descargar, comprobar cada archivo, reparar, actualizar y volver a la versión anterior con sus .dll).
7. **Datos de Epic**: el launcher los pasa solo por variables de entorno. No los escribe en el PC, ni en registros, ni en pantalla.
8. **Dos PC** para la prueba con Epic: de acuerdo.

Si los datos de Epic no están guardados en la ficha del juego, el launcher pasa `STUDIO_COOP_IP` en lugar de las `EPIC_*`. Con Epic no la vais a recibir.

## Lo que tenéis que cambiar
**1. `red.gd`: subir la espera.** El amigo busca la partida durante 25 segundos y luego se rinde. Como el anfitrión elige personaje y carga el mundo, no llega. Poned:
```gdscript
const ESPERA_CODIGO := 180.0
```
Mientras busca, enseñad "Esperando al anfitrión…" y un botón para cancelar (`Red.salir()`).

**2. `red.gd`: que la versión exportada no lea `epic.cfg`.** En `datos_epic()`, antes de `var f := ConfigFile.new()`:
```gdscript
	if not OS.has_feature("editor"):
		return {}
```

**3. `publicar/publicar.mjs`: sustituirlo** por el nuevo, que acepta `--carpeta`.

**4. `publicar/exportar.sh`:** vaciar `salida/` antes de exportar y comprobar que quedan los .dll junto a `ECLIPSE.exe`: `EOSSDK-Win64-Shipping.dll`, el `libeosg…dll` de Windows release y `xaudio2_9redist.dll`. En `salida/` no puede haber nada más: el script rechaza `epic.cfg`, `.cfg`, `.log`, `.pdb`, `.lib`, `.exp`, `.zip` y archivos ocultos.

**5. `.github/workflows/publicar-eclipse.yml`, última línea:**
```bash
node publicar/publicar.mjs --carpeta salida --build "$BUILD" --version "$VERSION" --canal "$CANAL" --notas notas.txt
```
Se sube `build-N/ECLIPSE.zip` y su ficha se firma como `ECLIPSE-BUILD-v2|build|version|archivo|tamano|sha256`. Con `--exe` todo sigue igual que hasta ahora.

## Orden
1. El dueño autoriza activar el servidor y publicar el launcher 2.9.3.
2. Publicáis la build con el kit en `pruebas`.
3. En el launcher, el dueño pone 4 jugadores, "Desde la build N" y los datos de Epic.
4. Prueba con dos PC.
