# Extra Properties

Plugin de Figma para aplicar chaflanes y múltiples bordes a rectángulos, frames y capas vectoriales.

## Uso

```bash
npm install
npm run build
```

En Figma, importa `manifest.json` desde **Plugins → Development → Import plugin from manifest…**.

Selecciona una capa compatible, activa Bevel y/o Borders y añade los bordes que necesites. El bevel funciona en rectángulos, frames y vectores cerrados de segmentos rectos; Borders también funciona por separado en círculos, paths y boolean operations.

Para configurar el bevel, el panel muestra una previsualización de la silueta seleccionada. Haz clic en una esquina para definir de forma independiente si se aplica, su tamaño en píxeles y su ángulo de apertura. Las esquinas internas también pueden elegir la dirección de sus guías. Así puedes excluir cualquier esquina sin afectar a las demás. Estas configuraciones se guardan al actualizar la capa y dentro de los presets.

Guarda cualquier configuración como **Preset** para reutilizarla en otras capas del mismo archivo de Figma.

## Desarrollo

```bash
npm run dev
```
