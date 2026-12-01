# PIB México — dashboard

Dashboard estático del **Producto Interno Bruto trimestral de México** (INEGI, base 2018),
con diseño editorial inspirado en el estilo del Financial Times. No necesita servidor,
build ni dependencias: **abre `index.html` en el navegador**.

## Contenido

- `index.html` — estructura y textos.
- `styles.css` — tokens de diseño claro/oscuro y estilos editoriales.
- `app.js` — gráficos SVG, filtros, tooltips, teclado y tabla.
- `data.js` — datos generados desde los tabulados del INEGI (`window.PIB_DATA`).
- `README.md` — este archivo.

## Uso

- **Serie**: precios de 2018 (real) o precios corrientes (nominal). Cambia el gráfico,
  el crecimiento anual y la tabla de actividades.
- **Periodo**: 5 / 10 / 20 años o máximo histórico (1993 T1 – 2026 T3).
- **Gráfico de línea**: pasa el cursor o enfoca el gráfico y usa ←/→, Inicio/Fin.
- **Barras anuales**: cada barra es enfocable con Tab.
- **Ver los datos**: tabla completa de la serie trimestral y del crecimiento anual.
- **Tema oscuro**: automático según el sistema (`prefers-color-scheme`).

## Actualizar los datos

Con los tabulados PIBT en `../data/pibt/` (por ejemplo, `PIBT_2.xlsx` y `PIBT_3.xlsx`):

```powershell
python -I tools/build_data.py data/pibt dashboard/data.js
```

Requiere `openpyxl` (`pip install openpyxl`). Recarga `index.html` después.

## Fuente

INEGI. Sistema de Cuentas Nacionales de México. Producto Interno Bruto Trimestral,
tabulados PIBT, base 2018. Serie del primer trimestre de 1993 al tercer trimestre de 2026.
Actualización de los datos: 23 de noviembre de 2026. 2024 y 2025 revisados; 2026 preliminar.
