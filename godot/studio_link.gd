extends Node
## STUDIO ECLIPSE: conecta tu juego con el launcher.
##
## Instalación (Godot 4):
##   1. Copia este archivo dentro de tu proyecto.
##   2. Proyecto > Configuración del proyecto > Globales > Autoload: añádelo con el nombre "Studio".
##
## Uso, desde cualquier script:
##   Studio.unlock("hidra")                      # consigue un logro (el código es el que pusiste en el launcher)
##   Studio.activity("Explorando El Bastión")    # lo ven tus amigos junto a tu nombre
##   Studio.player_name()                        # nombre del jugador en el launcher
##
## Si el juego se abre sin el launcher, no hace nada y no da errores.

var _path := OS.get_environment("STUDIO_LINK")
var _sent := {}


func linked() -> bool:
	return _path != ""


func player_name(fallback := "") -> String:
	return OS.get_environment("STUDIO_PLAYER") if linked() else fallback


func unlock(code: String) -> void:
	if _sent.has(code):
		return
	_sent[code] = true
	_send({"t": "achievement", "id": code})


func activity(text: String) -> void:
	if _sent.get("@activity", "") == text:
		return
	_sent["@activity"] = text
	_send({"t": "activity", "text": text.left(60)})


func _send(event: Dictionary) -> void:
	if not linked():
		return
	var file := FileAccess.open(_path, FileAccess.READ_WRITE)
	if file == null:
		return
	file.seek_end()
	file.store_string(JSON.stringify(event) + "\n")
	file.close()
