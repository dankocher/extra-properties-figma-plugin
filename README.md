# Extra Properties

Plugin de Figma para aplicar chaflanes y múltiples bordes a rectángulos, frames y capas vectoriales.

## Uso

```bash
npm install
npm run build
```

En Figma, importa `manifest.json` desde **Plugins → Development → Import plugin from manifest…**.

Selecciona una capa compatible, activa Bevel y/o Borders y añade los bordes que necesites. El bevel funciona en rectángulos, frames y vectores cerrados de segmentos rectos; Borders también funciona por separado en círculos, paths y boolean operations. Los tamaños de **Outer corner bevel** e **Inner corner bevel** se controlan por separado. Activa **Only bevel 90° corners** para conservar intactas las esquinas que no sean rectas. Cuando ambos efectos están activos, sus ángulos de apertura (5°–175°, 90° por defecto) definen las guías del chaflán; las guías internas pueden abrirse hacia fuera o cerrarse hacia dentro.

Guarda cualquier configuración como **Preset** para reutilizarla en otras capas del mismo archivo de Figma.

## Desarrollo

```bash
npm run dev
```
