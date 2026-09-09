# Extra Properties

Plugin de Figma para aplicar chaflanes y múltiples bordes a rectángulos, frames y capas vectoriales.

## Uso

```bash
npm install
npm run build
```

En Figma, importa `manifest.json` desde **Plugins → Development → Import plugin from manifest…**.

Selecciona una capa compatible, activa Bevel y/o Borders y añade los bordes que necesites. El bevel funciona en rectángulos, frames y vectores cerrados de segmentos rectos; Borders también funciona por separado en círculos, paths y boolean operations.

Para configurar el bevel, el panel muestra una previsualización de la silueta seleccionada. Haz clic en una esquina para definir de forma independiente si se aplica, su tamaño en píxeles y su ángulo de apertura. Las esquinas internas también pueden elegir la dirección de sus guías. Así puedes excluir cualquier esquina sin afectar a las demás. Usa **Select all**, **Select inner** o **Select outer** para editar grupos de esquinas. La selección se conserva después de Apply/Update. Estas configuraciones se guardan al actualizar la capa y dentro de los presets.

Guarda cualquier configuración como **Preset** para reutilizarla en otras capas del mismo archivo de Figma. Los nuevos presets conservan tamaño, ángulo, activación y dirección de guías por esquina; al aplicarlos se asignan por proximidad en la silueta normalizada y por tipo (interno/externo), independientemente del orden de los vértices. En siluetas diferentes, varias esquinas pueden recibir los parámetros de la misma esquina del preset; los tipos sin correspondencia usan los valores generales del preset.

Los presets antiguos mantienen la asignación por índice. Vuelve a guardarlos desde la capa original para incorporar la correspondencia por posición. Después de recompilar, cierra y vuelve a abrir el plugin en Figma para cargar la nueva versión.

## Desarrollo

```bash
npm run dev
```
