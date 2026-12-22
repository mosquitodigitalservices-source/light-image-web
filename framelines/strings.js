// Interface text. Functions take the values they need, so plurals and sizes stay in one place.
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const STRINGS = {
  es: {
    lead: 'Encuadra imágenes en formatos de cine profesional, con bandas negras o sin ellas, a un tamaño de salida fijo. Todo se procesa en tu navegador.',
    aboutTool: 'Acerca de Framelines', aboutImport: 'Acerca de la importación',
    importTitle: 'Imágenes', addImages: 'Añadir imágenes', clearList: 'Vaciar lista',
    dropHint: 'También puedes soltar imágenes en cualquier parte de la página. Se abren los formatos que lee tu navegador (JPEG, PNG, WebP…); en Safari también TIFF y HEIC. DPX y EXR no se pueden abrir en el navegador.',
    emptyTitle: 'Añade las imágenes exportadas de DaVinci Resolve', emptyDetail: 'Los archivos originales no se modifican.',
    formatTitle: 'Formato de cine', ratio: 'Relación de aspecto',
    sizeTitle: 'Tamaño de salida', resolution: 'Resolución', customSize: 'Personalizado', width: 'Ancho', height: 'Alto',
    mode: 'Modo', modeBars: 'Con bandas', modeCrop: 'Sin bandas',
    modeHintBars: 'La imagen entera cabe en el formato. Las bandas negras completan el tamaño de salida.',
    modeHintCrop: 'La imagen se recorta al formato y ocupa todo el tamaño de salida, sin bandas.',
    outputSize: (w, h) => `Salida: ${w} × ${h} px`,
    frameTitle: 'Encuadre', zoom: 'Zoom', resetView: 'Restablecer', dragHint: 'Arrastra la imagen en la vista previa para moverla dentro del formato.',
    formatExportTitle: 'Formato y exportación', aboutMode: 'Acerca del modo de encuadre',
    exportTitle: 'Exportar', exportFormat: 'Formato', quality: 'Calidad',
    exportBtn: label => `Exportar ${label}`,
    exportProgress: (i, n) => `Exportando ${i} de ${n}…`,
    exportedOne: 'Archivo guardado.', exportedZip: n => `ZIP descargado con ${count(n, 'imagen', 'imágenes')}.`,
    previewTitle: 'Vista previa', previewEmpty: 'Añade una imagen para verla aquí.', previewAria: 'Vista previa del encuadre',
    dropOverlay: 'Suelta las imágenes', signOut: 'Salir', close: 'Cerrar',
    imageCount: n => count(n, 'imagen', 'imágenes'),
    msgFailed: n => `${count(n, 'archivo no se pudo abrir', 'archivos no se pudieron abrir')} en este navegador.`,
    errExport: 'No se pudo exportar.'
  },
  en: {
    lead: 'Frame your images in professional cinema formats, with black bars or without them, at a fixed output size. Everything is processed in your browser.',
    aboutTool: 'About Framelines', aboutImport: 'About importing',
    importTitle: 'Images', addImages: 'Add images', clearList: 'Clear list',
    dropHint: 'You can also drop images anywhere on the page. It opens the formats your browser can read (JPEG, PNG, WebP…); Safari also reads TIFF and HEIC. DPX and EXR cannot be opened in the browser.',
    emptyTitle: 'Add images exported from DaVinci Resolve', emptyDetail: 'The original files are not modified.',
    formatTitle: 'Cinema format', ratio: 'Aspect ratio',
    sizeTitle: 'Output size', resolution: 'Resolution', customSize: 'Custom', width: 'Width', height: 'Height',
    mode: 'Mode', modeBars: 'With bars', modeCrop: 'No bars',
    modeHintBars: 'The whole image fits inside the format. Black bars fill the output size.',
    modeHintCrop: 'The image is cropped to the format and fills the output size, with no bars.',
    outputSize: (w, h) => `Output: ${w} × ${h} px`,
    frameTitle: 'Framing', zoom: 'Zoom', resetView: 'Reset', dragHint: 'Drag the image in the preview to move it inside the format.',
    formatExportTitle: 'Format and export', aboutMode: 'About the framing mode',
    exportTitle: 'Export', exportFormat: 'Format', quality: 'Quality',
    exportBtn: label => `Export ${label}`,
    exportProgress: (i, n) => `Exporting ${i} of ${n}…`,
    exportedOne: 'File saved.', exportedZip: n => `ZIP downloaded with ${count(n, 'image', 'images')}.`,
    previewTitle: 'Preview', previewEmpty: 'Add an image to see it here.', previewAria: 'Framing preview',
    dropOverlay: 'Drop the images', signOut: 'Sign out', close: 'Close',
    imageCount: n => count(n, 'image', 'images'),
    msgFailed: n => `${count(n, 'file could not', 'files could not')} be opened in this browser.`,
    errExport: 'The export failed.'
  }
};
