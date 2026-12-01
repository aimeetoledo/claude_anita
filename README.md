# Dashboard PIB México (INEGI)

Dashboard estático del **Producto Interno Bruto trimestral de México**, con diseño
editorial inspirado en el Financial Times. Construido a partir de los tabulados PIBT
del INEGI (base 2018).

**Abrir la app:** [dashboard/index.html](dashboard/index.html)

- Serie original trimestral, 1993 T1 – 2026 T3.
- Precios de 2018 y precios corrientes.
- Crecimiento anual y contribución por actividad económica.
- Sin dependencias ni servidor: HTML, CSS, JS y SVG.

## Contenido

| Carpeta | Descripción |
|---|---|
| `dashboard/` | Aplicación. Abre `index.html` en el navegador. |
| `data/pibt/` | Tabulados PIBT del INEGI en Excel. |
| `tools/build_data.py` | Genera `dashboard/data.js` a partir de los Excel. |
| `tabulados_PIBT.zip` | Archivo original de origen. |

Instrucciones detalladas en [dashboard/README.md](dashboard/README.md).

## Fuente

INEGI. Sistema de Cuentas Nacionales de México. Producto Interno Bruto Trimestral,
tabulados PIBT, base 2018. Serie del primer trimestre de 1993 al tercer trimestre de 2026.
Actualización de los datos: 23 de noviembre de 2026. 2024 y 2025 revisados; 2026 preliminar.
