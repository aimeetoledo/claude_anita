from pathlib import Path
import streamlit as st

st.set_page_config(page_title="Panel PIB México - INEGI", layout="wide")

base = Path("dashboard")
html_path = base / "index.html"

if html_path.exists():
    html = html_path.read_text(encoding="utf-8")
    css_path = base / "styles.css"
    js_data_path = base / "data.js"
    js_app_path = base / "app.js"

    if css_path.exists():
        html = html.replace(
            '<link rel="stylesheet" href="styles.css">',
            f"<style>{css_path.read_text(encoding='utf-8')}</style>",
        )
    if js_data_path.exists():
        html = html.replace(
            '<script src="data.js"></script>',
            f"<script>{js_data_path.read_text(encoding='utf-8')}</script>",
        )
    if js_app_path.exists():
        html = html.replace(
            '<script src="app.js"></script>',
            f"<script>{js_app_path.read_text(encoding='utf-8')}</script>",
        )

    st.components.v1.html(html, height=1100, scrolling=True)
else:
    st.error("No se encontró dashboard/index.html en el repositorio.")
