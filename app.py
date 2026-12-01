from pathlib import Path
import streamlit as st

st.set_page_config(page_title="Panel PIB México - INEGI", layout="wide")

html_path = Path("panel de control/index.html")
if html_path.exists():
    html_content = html_path.read_text(encoding="utf-8")
    st.components.v1.html(html_content, height=950, scrolling=True)
else:
    st.error("No se encontró panel de control/index.html en el repositorio.")
