# Extra Properties

Plugin de Figma para aplicar chaflanes y múltiples bordes a rectángulos, frames y capas vectoriales.

## Uso

```bash
npm install
npm run build
```

En Figma, importa `manifest.json` desde **Plugins → Development → Import plugin from manifest…**.

Selecciona una capa compatible, activa Bevel y/o Borders y añade los bordes que necesites. El bevel funciona en rectángulos, frames y vectores cerrados de segmentos rectos; Borders también funciona por separado en círculos, paths y boolean operations. Cuando ambos estén activos, **Bevel spread angle** (5°–175°, 90° por defecto) define las dos guías que conectan las esquinas equivalentes del chaflán entre los anillos.

Guarda cualquier configuración como **Preset** para reutilizarla en otras capas del mismo archivo de Figma.

## Desarrollo

```bash
npm run dev
```
