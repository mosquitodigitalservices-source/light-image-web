# Light Image

Herramientas web de Light Image. Todo se procesa en el navegador: no se sube nada a ningún servidor.

## Acceso

La página principal (`/`) pide un código de 6 dígitos y, al acertarlo, abre la herramienta solicitada (por defecto Color Palette). El acceso dura hasta cerrar la pestaña y el botón de salir del menú lo cierra antes.

Es una puerta, no una protección real: la web es estática y pública, y la comprobación ocurre en el navegador. Frena a quien llegue por casualidad, pero alguien con conocimientos técnicos puede saltársela.

Para cambiar el código, sustituye `HASH` en `access.js` por el SHA-256 de `lightimage:` seguido del código nuevo:

```bash
printf 'lightimage:123456' | shasum -a 256
```

## Herramientas

- **Color Palette** (`/color-palette/`): extrae paletas de color de tus imágenes y las exporta en un PDF A4 horizontal (4 imágenes por página).
- **Disktree** (`/disktree/`): configura y genera la estructura de carpetas de un rodaje (proyecto, jornadas, secciones), con Next Shooting Day y templates.
  - En Chrome y Edge crea las carpetas directamente en el destino elegido y detecta las que ya existen.
  - En Safari, Firefox y el móvil descarga la estructura como ZIP.
  - Los templates se guardan en el navegador y se pueden exportar e importar en el mismo formato `templates.json` que la app de Mac.
- **Deliver** (`/deliver/`): una sola página para encuadrar y comprimir. Cargas las imágenes una vez y cada una tiene sus botones: **Encuadrar**, **Comprimir** y **Exportar**.
  - Al encuadrar una imagen aparece «¿Quieres comprimir?». **Sí** comprime el encuadre; **No** lo deja listo para exportar tal cual. También puedes comprimir una imagen sin encuadrarla.
  - Exportar guarda cada resultado por separado; **Exportar todas** los descarga en un ZIP (o los guarda en la carpeta elegida, en Chrome y Edge).
  - **Encuadre**: encuadra imágenes (por ejemplo, exportadas de DaVinci Resolve) en formatos de cine profesional, del 1.33 al 2.76. El lienzo de salida es siempre 16:9; con bandas, las bandas van arriba y abajo para formatos más anchos.
  - Eliges la relación de aspecto, la resolución de salida y el modo: **con bandas** (la imagen entera cabe en el formato y el lienzo 16:9 se completa con bandas negras) o **sin bandas** (la salida es solo el área del formato, sin bandas).
  - Zoom y arrastre en la vista previa para colocar cada imagen dentro del encuadre. Exporta en JPEG o PNG; si son varias, salen en un ZIP.
  - Abre lo que lee el navegador (JPEG, PNG, WebP…; en Safari también TIFF y HEIC). DPX y EXR no se pueden abrir aquí.
  - **Compresión**: comprime imágenes JPEG, PNG, WebP y HEIC sin cambiar sus dimensiones, con los mismos presets que la app (Lossless, High Quality, Balanced, Small File, Custom). Una imagen encuadrada se comprime desde su encuadre.
  - Usa MozJPEG, libwebp y OxiPNG en WebAssembly, alojados en `compressor/vendor/` (ver su README y licencias).
  - Conserva el EXIF, el XMP y el perfil ICC si se piden; sin metadatos solo mantiene la orientación.
  - En Chrome y Edge guarda `nombre_compressed.ext` en la carpeta elegida sin sobrescribir nada; sin carpeta, o en otros navegadores, descarga un ZIP.
  - HEIC solo se puede abrir en Safari.
  - `compressor/index.html` y `framelines/index.html` solo redirigen a Deliver.
- **Mail** (`/mail/`): prepara el mail de stills de fin de jornada. Sueltas la orden de rodaje en PDF y rellena el asunto `Stills PROYECTO x PRODUCTORA dd/mm/aa` y un mensaje (con varias versiones). "Abrir borrador en Gmail" abre la ventana de redacción de Gmail con el asunto y el mensaje; las imágenes y los destinatarios se añaden allí a mano.
  - El PDF se lee en el navegador con pdf.js, alojado en `mail/vendor/` (licencia Apache 2.0). El PDF nunca sale de tu equipo; a Gmail solo llegan el asunto y el mensaje, cuando pulsas el botón.
  - El proyecto sale del nombre del archivo (`SG2 - ORDEN…` → `SG2`), la fecha y la productora del texto. Todo se puede corregir a mano, y la productora se recuerda por proyecto en este navegador.

## Archivos

- `index.html`, `gate.js`: página del código de acceso.
- `access.js`: comprobación del código, compartida por todas las páginas.
- `styles.css`, `info-tips.js`: estilos y globos de información comunes.
- `color-palette/`: Color Palette (`index.html`, `app.js`).
- `disktree/index.html`, `disktree/disktree.js`, `disktree/disktree.css`: Disktree.
- `mail/`: Mail (`mail.js` la página, `parse.js` la lectura de la orden, `bodies.js` las versiones del mensaje, `vendor/` pdf.js). Tests: `node --test mail/parse.test.mjs`.
- `deliver/`: Deliver. `index.html` la página, `deliver.js` el controlador, `deliver.css` los estilos, `workflow.js` el estado de cada imagen (encuadrada, pregunta, comprimida), `compression.js` los presets, formatos y nombres de salida, `destination.js` la carpeta de destino, `strings.js` los textos. Tests: `node --test deliver/`.
- `framelines/`: geometría y dibujo del encuadre: `layout.js` (geometría), `formats.js` (formatos y resoluciones), `render.js` (dibujo y codificación), `zip.js`. Tests: `node --test framelines/`.
- `compressor/`: `worker.js` (la compresión), `metadata.js`, `vendor/` (los codificadores). `compressor/index.html` y `framelines/index.html` solo redirigen a Deliver.

La única dependencia cargada desde fuera es [jsPDF 2.5.1](https://github.com/parallax/jsPDF) en Color Palette, desde cdnjs con verificación de integridad (SRI). Los codificadores de Compressor y pdf.js de Mail están copiados en el repositorio. Cada página declara una Content Security Policy que solo permite sus propios scripts (y cdnjs en Color Palette), y no hace ninguna petición de red con tus datos.

## Probar en local

```bash
python3 -m http.server 8765
```

Abre http://localhost:8765.
