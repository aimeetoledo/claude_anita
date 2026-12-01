"""Build dashboard data from INEGI PIBT workbooks.
Usage: python -I build_data.py <data_dir> <out_js>

Reads the 'Tabulado' sheet of PIBT_2 (constant 2018 prices) and PIBT_3
(current prices). Each sheet stacks four blocks: levels, annual % change,
percentage structure and contribution to national variation.
"""
import json
import os
import re
import sys

from openpyxl import load_workbook

BLOCKS = [
    ("levels", "Millones de pesos"),
    ("yoy", "Variación porcentual anual"),
    ("structure", "Estructura porcentual"),
    ("contrib", "Contribución a la variación nacional"),
]
GROUP_NAMES = {"Actividades primarias": "Primarias",
               "Actividades secundarias": "Secundarias",
               "Actividades terciarias": "Terciarias"}


def num(v):
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str):
        s = v.strip()
        if not s or s.upper() == "NA":
            return None
        try:
            return float(s.replace(",", ""))
        except ValueError:
            return None
    return None


def parse_label(raw):
    raw = str(raw)
    indent = len(raw) - len(raw.lstrip(" "))
    s = raw.strip()
    m = re.match(r"^(?:____)?([A-Za-z0-9][A-Za-z0-9.\-]*) - (.*)$", s)
    if m:
        return indent, m.group(1), m.group(2)
    return indent, None, s


def load_sheet(path):
    wb = load_workbook(path, read_only=True, data_only=True)
    rows = list(wb["Tabulado"].iter_rows(values_only=True))
    wb.close()
    return rows


def header_years(rows):
    years = []
    for i, v in enumerate(rows[4]):
        if v is None:
            continue
        m = re.match(r"^(\d{4})[RP]?$", str(v).strip())
        if m:
            years.append((int(m.group(1)), i))  # i = 0-based start column
    return years


def find_blocks(rows):
    found = {}
    for i, r in enumerate(rows):
        if r[0] is None:
            continue
        s = str(r[0])
        indent = len(s) - len(s.lstrip(" "))
        if indent != 5:
            continue
        for key, title in BLOCKS:
            if s.strip().startswith(title):
                found[key] = i
    bounds = {}
    order = sorted(found.items(), key=lambda kv: kv[1])
    for n, (key, start) in enumerate(order):
        end = order[n + 1][1] if n + 1 < len(order) else len(rows)
        bounds[key] = (start + 1, end)
    return bounds


def quarter_value(row, start_col, q):
    return num(row[start_col + q])


def main():
    data_dir, out_path = sys.argv[1], sys.argv[2]
    src_real = load_sheet(os.path.join(data_dir, "PIBT_2.xlsx"))
    src_nom = load_sheet(os.path.join(data_dir, "PIBT_3.xlsx"))
    years = header_years(src_real)
    assert years == header_years(src_nom), "year headers differ between workbooks"
    assert len(years) == 34, years

    def extract(rows):
        """Return {block: {concept_key: data}} and parsed concepts."""
        bounds = find_blocks(rows)
        blocks = {}
        concepts = []
        for key, (a, b) in bounds.items():
            series = {}
            for row in rows[a:b]:
                if not row or row[0] is None:
                    continue
                indent, code, name = parse_label(row[0])
                if indent not in (0, 10, 15):
                    continue
                # Ignore the per-block unit line (indent 5 handled above).
                vals = {}
                any_value = False
                for (year, start) in years:
                    for q in range(4):
                        v = quarter_value(row, start, q)
                        if v is not None:
                            vals[(year, q + 1)] = v
                            any_value = True
                if not any_value:
                    continue
                # annual column (offset 6) for the yoy block
                annual = {}
                if key == "yoy":
                    for (year, start) in years:
                        v = num(row[start + 6])
                        if v is not None:
                            annual[year] = v
                rec = {"indent": indent, "code": code, "name": name,
                       "vals": vals, "annual": annual}
                series[(indent, code, name)] = rec
                concepts.append(rec)
            blocks[key] = series
        return blocks, concepts

    real_blocks, real_concepts = extract(src_real)
    nom_blocks, _ = extract(src_nom)

    # Locate the key concepts.
    def find(blocks, indent, code=None, name=None):
        hits = [r for r in blocks["levels"].values()
                if r["indent"] == indent
                and (code is None or r["code"] == code)
                and (name is None or r["name"].startswith(name))]
        assert len(hits) == 1, (indent, code, name, len(hits))
        return hits[0]

    total = find(real_blocks, 0, None, "Producto interno bruto")
    groups = {}
    sectors = []
    current_group = None
    for rec in real_blocks["levels"].values():
        if rec["indent"] == 10 and rec["code"] is None and rec["name"] in GROUP_NAMES:
            current_group = rec["name"]
            groups[current_group] = rec
        elif rec["indent"] == 15 and rec["code"] and re.match(r"^\d{2}(-\d{2})?$", rec["code"]):
            assert current_group is not None
            sectors.append((rec, current_group))
    assert len(sectors) == 20, len(sectors)
    taxes = find(real_blocks, 10, "D.21-D.31")

    # Latest period from the real total series.
    latest = max(total["vals"])  # (year, quarter)
    periods = [(y, q) for (y, _) in years for q in (1, 2, 3, 4) if (y, q) <= latest]
    labels = [f"{y} T{q}" for y, q in periods]

    def lookup(blocks, indent, code, name, key, period):
        rec = find(blocks, indent, code, name)
        return blocks[key].get((rec["indent"], rec["code"], rec["name"]), {}).get("vals", {}).get(period)

    def concept_values(rows, rec, key):
        """Value of a concept for the latest period from a given block."""
        src = rows[key]
        r = src[(rec["indent"], rec["code"], rec["name"])]
        return r["vals"].get(latest)

    # Series aligned to periods
    def series_of(blocks, rec, key):
        r = blocks[key][(rec["indent"], rec["code"], rec["name"])]
        return [r["vals"].get(p) for p in periods]

    real_level = series_of(real_blocks, total, "levels")
    real_yoy = series_of(real_blocks, total, "yoy")
    nom_total = find(nom_blocks, 0, None, "Producto interno bruto")
    nom_level = series_of(nom_blocks, nom_total, "levels")
    nom_yoy = series_of(nom_blocks, nom_total, "yoy")

    prev = periods[-2]
    real_latest_level = real_level[-1]
    real_prev_level = real_level[-2]
    def qoq(cur, prev):
        return (cur / prev - 1) * 100 if cur and prev else None

    kpis = {
        "period": labels[-1],
        "real": {
            "level": real_latest_level,
            "yoy": real_yoy[-1],
            "qoq": qoq(real_latest_level, real_prev_level),
        },
        "nominal": {
            "level": nom_level[-1],
            "yoy": nom_yoy[-1],
            "qoq": qoq(nom_level[-1], nom_level[-2]),
        },
    }

    annual = {}
    for key, blocks, recname in (("real", real_blocks, total), ("nominal", nom_blocks, nom_total)):
        r = blocks["yoy"][(recname["indent"], recname["code"], recname["name"])]["annual"]
        annual[key] = [{"year": y, "value": v} for y, v in sorted(r.items()) if y < latest[0]]

    # Sector table rows (real and nominal metrics for the latest quarter).
    def metrics(blocks, rec):
        share = concept_values(blocks, rec, "structure")
        yoy = concept_values(blocks, rec, "yoy")
        contrib = concept_values(blocks, rec, "contrib")
        level = concept_values(blocks, rec, "levels")
        return {"share": share, "yoy": yoy, "contribution": contrib, "level": level}

    group_rows = []
    for gname in ("Actividades primarias", "Actividades secundarias", "Actividades terciarias"):
        rec = groups[gname]
        group_rows.append({
            "kind": "group", "name": GROUP_NAMES[gname], "code": None,
            "real": metrics(real_blocks, rec), "nominal": metrics(nom_blocks, rec),
        })

    sector_rows = []
    group_of = {}
    for rec, gname in sectors:
        group_of.setdefault(gname, []).append({
            "kind": "sector", "code": rec["code"], "name": rec["name"],
            "group": GROUP_NAMES[gname],
            "real": metrics(real_blocks, rec), "nominal": metrics(nom_blocks, rec),
        })
    table = []
    for g in group_rows:
        table.append(g)
        key = "Actividades " + g["name"].lower()
        # group names map: Primarias -> actividades primarias
        table.extend(group_of[key])
    table.append({
        "kind": "tax", "code": "D.21-D.31", "name": "Impuestos sobre los productos, netos",
        "real": metrics(real_blocks, taxes), "nominal": metrics(nom_blocks, find(nom_blocks, 10, "D.21-D.31")),
    })
    nom_taxes = find(nom_blocks, 10, "D.21-D.31")
    table[-1]["nominal"] = metrics(nom_blocks, nom_taxes)
    table.append({
        "kind": "total", "code": None, "name": "Producto interno bruto",
        "real": metrics(real_blocks, total), "nominal": metrics(nom_blocks, nom_total),
    })

    # Validation prints.
    print(f"latest period: {labels[-1]}  periods: {len(periods)}")
    print(f"real level latest: {real_latest_level:,.1f} millones = {real_latest_level/1e6:.2f} billones")
    print(f"nominal level latest: {nom_level[-1]:,.1f} millones = {nom_level[-1]/1e6:.2f} billones")
    print(f"real yoy {real_yoy[-1]:.2f}%  qoq {kpis['real']['qoq']:.2f}%")
    print(f"nominal yoy {nom_yoy[-1]:.2f}%  qoq {kpis['nominal']['qoq']:.2f}%")
    for ds in ("real", "nominal"):
        shares = sum(r[ds]["share"] for r in table if r["kind"] == "sector")
        contribs = sum(r[ds]["contribution"] for r in table if r["kind"] == "sector")
        group_shares = sum(r[ds]["share"] for r in table if r["kind"] == "group")
        print(f"{ds}: sector shares sum {shares:.2f} | group shares {group_shares:.2f} "
              f"| taxes {table[-2][ds]['share']:.2f} | total {table[-1][ds]['share']:.2f}")
        print(f"{ds}: sector contribs sum {contribs:.2f} | total yoy {real_yoy[-1] if ds == 'real' else nom_yoy[-1]:.2f}")
    print("annual real:", len(annual["real"]), annual["real"][-1], "| annual nominal:", len(annual["nominal"]), annual["nominal"][-1])
    print("sectors:", len(sectors), "| table rows:", len(table))

    data = {
        "meta": {
            "title": "Producto Interno Bruto Trimestral",
            "source": "INEGI. Sistema de Cuentas Nacionales de México. Producto Interno Bruto Trimestral.",
            "updated": "2026-11-23",
            "base": 2018,
            "coverage": f"1993 T1 – {labels[-1]}",
            "latest": {"year": latest[0], "quarter": latest[1], "label": labels[-1]},
            "note": "Cifras revisadas para 2024 y 2025; 2026 preliminar. Series originales, millones de pesos anualizados.",
        },
        "periods": labels,
        "series": {
            "real": {"level": real_level, "yoy": real_yoy},
            "nominal": {"level": nom_level, "yoy": nom_yoy},
        },
        "annual": annual,
        "kpis": kpis,
        "table": table,
    }
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("window.PIB_DATA = ")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print("wrote", out_path, os.path.getsize(out_path), "bytes")


if __name__ == "__main__":
    main()
