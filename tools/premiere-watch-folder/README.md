# VideoFix Auto-Sync (panel UXP para Premiere Pro)

Panel para Premiere Pro (arquitectura UXP, macOS) que reproduce el
comportamiento de "Automatically Resync Media Files" de DaVinci Resolve
19.1+: vigila una carpeta del disco y, cuando aparece un archivo de vídeo
nuevo, lo importa automáticamente a un bin del proyecto abierto.

## Qué hace y qué no hace

- Detecta **archivos nuevos** en la carpeta vigilada y los importa al bin
  indicado (lo crea si no existe).
- No detecta cambios de contenido en un archivo que ya se importó con el
  mismo nombre y ruta (mismo límite que en Resolve): si sobrescribes un
  vídeo ya importado, Premiere seguirá usando la versión cacheada. Para
  ese caso, usa "Reemplazar metraje" sobre el clip en el proyecto.
- Solo vigila mientras el panel está abierto en el workspace de Premiere.
  Si cierras el panel (no solo minimizarlo/acoplarlo, sino descargarlo),
  la vigilancia se detiene. Reabrir el panel no reimporta lo ya conocido:
  el estado se guarda en disco y se retoma automáticamente si vuelves a
  indicar la misma carpeta y el mismo bin.
- Comprueba la carpeta cada 4 segundos (sondeo, no hay una API nativa de
  "watch" de sistema de archivos en UXP).
- El bin destino se resuelve una vez al iniciar y se reutiliza mientras
  la vigilancia esté activa. Si cierras el proyecto y abres otro distinto
  sin detener y reiniciar la vigilancia, las importaciones fallarán o
  irán al proyecto equivocado: detén y vuelve a iniciar tras cambiar de
  proyecto.

## Requisitos

- Premiere Pro 25.2 o superior (arquitectura UXP para scripting; la
  versión mínima está fijada en `manifest.json` — súbela o bájala si tu
  Premiere es distinto y el panel no carga).
- [UXP Developer Tool (UDT)](https://developer.adobe.com/photoshop/uxp/2022/guides/devtool/)
  de Adobe, para cargar el plugin en modo desarrollo (no está firmado ni
  publicado en Creative Cloud).

## Instalación (macOS)

1. Instala UDT si no lo tienes (se instala como cualquier app de Creative
   Cloud, o descárgalo desde el Developer Console de Adobe).
2. Abre UDT → "Add Plugin" → selecciona el archivo
   `tools/premiere-watch-folder/manifest.json` de este repo.
3. Con Premiere Pro abierto, pulsa "Load" en UDT junto al plugin.
4. En Premiere: `Ventana > Extensiones (UXP) > VideoFix Auto-Sync` para
   mostrar el panel.

## Uso

1. En el panel, indica la carpeta a vigilar (o usa "Elegir…").
2. Indica el nombre del bin destino dentro del proyecto (se crea si no
   existe).
3. Ajusta las extensiones si tus entregas no son mp4/mov/m4v/mxf/avi/mkv.
4. Marca "Importar también lo que ya haya en la carpeta al iniciar" solo
   si quieres que la primera pasada importe lo que ya está ahí; si no,
   esos archivos se marcan como conocidos y se ignoran, y solo se
   importa lo que copies **después**.
5. Pulsa "Iniciar vigilancia". Deja el panel abierto (puede estar
   acoplado) mientras trabajas.

## Notas técnicas

Construido sobre la API pública de scripting UXP de Premiere Pro
(`require("premierepro")`): `Project.getActiveProject`,
`Project.getRootItem`, `FolderItem.getItems` / `createBinAction`,
`Project.importFiles`, y sobre `require("uxp").storage` para leer la
carpeta vigilada (`localFileSystem.getEntryWithUrl` con permiso
`fullAccess`) y persistir qué archivos ya se importaron.

No se ha podido probar contra una instancia real de Premiere Pro en este
entorno (no hay Premiere instalado aquí). Si al cargarlo en UDT da algún
error de manifest o de método no encontrado, dime el mensaje exacto y lo
corrijo.
