/* PIB México — dashboard estático. Vanilla JS, sin dependencias. */
(function () {
  "use strict";

  var D = window.PIB_DATA;
  if (!D) { return; }

  var NS = "http://www.w3.org/2000/svg";
  var state = { series: "real", range: "10" };
  var latestYear = D.meta.latest.year;

  var SERIES_TEXT = {
    real: {
      lineTitle: "PIB real",
      lineCaption: "Nivel trimestral en billones de pesos de 2018, series anualizadas.",
      growthTitle: "Crecimiento real",
      growthCaption: "Variación porcentual anual del PIB real.",
      tableCaption: "Aportación de cada actividad al crecimiento anual del PIB real, en puntos porcentuales.",
      shareHead: "Peso del PIB real (%)",
      tooltipUnit: "billones de 2018"
    },
    nominal: {
      lineTitle: "PIB nominal",
      lineCaption: "Nivel trimestral en billones de pesos corrientes, series anualizadas.",
      growthTitle: "Crecimiento nominal",
      growthCaption: "Variación porcentual anual del PIB nominal.",
      tableCaption: "Aportación de cada actividad al crecimiento anual del PIB nominal, en puntos porcentuales.",
      shareHead: "Peso del PIB nominal (%)",
      tooltipUnit: "billones corrientes"
    }
  };

  var GROUP_LABELS = {
    Primarias: "Actividades primarias",
    Secundarias: "Actividades secundarias",
    Terciarias: "Actividades terciarias"
  };

  /* ---------- utilidades ---------- */

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "class") { node.className = attrs[k]; }
        else { node.setAttribute(k, attrs[k]); }
      });
    }
    if (text != null) { node.textContent = text; }
    return node;
  }

  function svg(tag, attrs, text) {
    var node = document.createElementNS(NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    }
    if (text != null) { node.textContent = text; }
    return node;
  }

  function clear(node) {
    while (node.firstChild) { node.removeChild(node.firstChild); }
  }

  var nfCache = {};
  function nfFixed(value, digits) {
    var key = "d" + digits;
    if (!nfCache[key]) {
      nfCache[key] = new Intl.NumberFormat("es-MX", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      });
    }
    return nfCache[key].format(value);
  }

  function fmtBillones(v) {
    return v == null || !isFinite(v) ? "—" : nfFixed(v / 1e6, 1);
  }

  function fmtSigned(v, digits) {
    digits = digits == null ? 1 : digits;
    if (v == null || !isFinite(v)) { return "—"; }
    var s = Math.abs(v).toFixed(digits);
    if (v > 0) { return "+" + s; }
    if (v < 0) { return "−" + s; }
    return s;
  }

  function fmtPct(v, digits) {
    if (v == null || !isFinite(v)) { return "—"; }
    return fmtSigned(v, digits == null ? 1 : digits) + "%";
  }

  function formatDate(iso, longMonth) {
    try {
      var d = new Date(iso + "T12:00:00");
      return new Intl.DateTimeFormat("es-MX", {
        day: "numeric",
        month: longMonth ? "long" : "short",
        year: "numeric"
      }).format(d);
    } catch (e) {
      return iso;
    }
  }

  function niceTicks(min, max, count) {
    if (!(max > min)) { max = min + 1; }
    var step0 = (max - min) / Math.max(1, count - 1);
    var mag = Math.pow(10, Math.floor(Math.log10(step0)));
    var norm = step0 / mag;
    var mult = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    var step = mult * mag;
    var ticks = [];
    var start = Math.ceil(min / step) * step;
    for (var v = start; v <= max + step * 1e-9; v += step) { ticks.push(v); }
    if (!ticks.length) { ticks = [min, max]; }
    return ticks;
  }

  function tickDecimals(step) {
    if (step >= 1) { return Math.abs(step - Math.round(step)) < 1e-9 ? 0 : 1; }
    if (step >= 0.1) { return 1; }
    return 2;
  }

  function startIndex() {
    if (state.range === "max") { return 0; }
    var minYear = latestYear - parseInt(state.range, 10) + 1;
    for (var i = 0; i < D.periods.length; i++) {
      if (parseInt(D.periods[i], 10) >= minYear) { return i; }
    }
    return 0;
  }

  function visibleAnnual() {
    var arr = D.annual[state.series];
    if (state.range === "max") { return arr; }
    var minYear = latestYear - parseInt(state.range, 10) + 1;
    return arr.filter(function (d) { return d.year >= minYear; });
  }

  /* ---------- tooltip ---------- */

  function makeTooltip(container) {
    var tip = el("div", {
      "class": "tooltip",
      "data-show": "false",
      "aria-hidden": "true"
    });
    container.appendChild(tip);
    return tip;
  }

  function setTooltip(tip, period, value, unit, sub) {
    clear(tip);
    tip.appendChild(el("div", { "class": "tt-period" }, period));
    var main = el("div", { "class": "tt-main" });
    main.appendChild(el("span", { "class": "tt-value" }, value));
    if (unit) { main.appendChild(el("span", { "class": "tt-unit" }, unit)); }
    tip.appendChild(main);
    if (sub) { tip.appendChild(el("div", { "class": "tt-sub" }, sub)); }
  }

  function positionTooltip(tip, container, x, y) {
    var w = container.clientWidth;
    var tw = tip.offsetWidth || 130;
    var th = tip.offsetHeight || 70;
    var left = x + 14;
    if (left + tw > w - 8) { left = x - tw - 14; }
    left = Math.max(8, Math.min(left, w - tw - 8));
    var top = Math.max(8, Math.min(y - th / 2, container.clientHeight - th - 8));
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }

  /* ---------- gráfico de línea ---------- */

  var lineEl = document.getElementById("line-chart");
  var lineTip = null;

  function renderLine() {
    var width = lineEl.clientWidth;
    if (!width) { return; }
    clear(lineEl);
    lineTip = makeTooltip(lineEl);

    var compact = width < 620;
    var height = compact ? 250 : 330;
    var margin = { top: 20, right: compact ? 62 : 78, bottom: 34, left: compact ? 44 : 58 };
    var plotW = width - margin.left - margin.right;
    var plotH = height - margin.top - margin.bottom;

    var start = startIndex();
    var values = D.series[state.series].level.slice(start);
    var yoys = D.series[state.series].yoy.slice(start);
    var labels = D.periods.slice(start);
    var n = values.length;

    var vMin = Math.min.apply(null, values);
    var vMax = Math.max.apply(null, values);
    var span = vMax - vMin;
    var pad = span ? span * 0.08 : (Math.abs(vMax) * 0.02 || 1);
    var yMin = vMin - pad;
    var yMax = vMax + pad;
    var ticks = niceTicks(yMin, yMax, 5);
    var xStep = ticks.length > 1 ? ticks[1] - ticks[0] : 1;

    function xOf(i) { return margin.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW); }
    function yOf(v) { return margin.top + ((yMax - v) / (yMax - yMin)) * plotH; }

    var root = svg("svg", {
      width: width,
      height: height,
      viewBox: "0 0 " + width + " " + height,
      role: "group",
      "aria-label": SERIES_TEXT[state.series].lineTitle + ", serie trimestral"
    });

    ticks.forEach(function (t) {
      var ty = yOf(t);
      root.appendChild(svg("line", {
        x1: margin.left, x2: width - margin.right, y1: ty, y2: ty, "class": "grid-line"
      }));
      root.appendChild(svg("text", {
        x: margin.left - 10, y: ty + 4, "text-anchor": "end", "class": "tick-text"
      }, nfFixed(t / 1e6, tickDecimals(xStep / 1e6))));
    });

    root.appendChild(svg("line", {
      x1: margin.left, x2: width - margin.right,
      y1: margin.top + plotH, y2: margin.top + plotH, "class": "axis-line"
    }));

    var lineD = values.map(function (v, i) {
      return (i ? "L " : "M ") + xOf(i).toFixed(2) + " " + yOf(v).toFixed(2);
    }).join(" ");
    var areaD = lineD +
      " L " + xOf(n - 1).toFixed(2) + " " + (margin.top + plotH) +
      " L " + xOf(0).toFixed(2) + " " + (margin.top + plotH) + " Z";

    root.appendChild(svg("path", { d: areaD, "class": "area-fill", "aria-hidden": "true" }));
    root.appendChild(svg("path", { d: lineD, "class": "series-line", "aria-hidden": "true" }));

    var firstYear = parseInt(labels[0], 10);
    var lastYear = parseInt(labels[n - 1], 10);
    var spanYears = lastYear - firstYear + 1;
    var yrStep = spanYears <= 6 ? 1 : spanYears <= 12 ? 2 : spanYears <= 24 ? 4 : 5;

    for (var i = 0; i < n; i++) {
      var yr = parseInt(labels[i], 10);
      if (labels[i].slice(5) === "T1" && (yr - firstYear) % yrStep === 0) {
        root.appendChild(svg("text", {
          x: xOf(i), y: height - 12, "text-anchor": "middle", "class": "tick-text"
        }, String(yr)));
      }
    }

    var lastX = xOf(n - 1);
    var lastY = yOf(values[n - 1]);
    root.appendChild(svg("circle", {
      cx: lastX, cy: lastY, r: 4.5, "class": "end-dot", "aria-hidden": "true"
    }));
    root.appendChild(svg("text", {
      x: lastX + 10, y: lastY + 4, "class": "end-label", "aria-hidden": "true"
    }, fmtBillones(values[n - 1])));

    var cross = svg("line", {
      x1: 0, x2: 0, y1: margin.top, y2: margin.top + plotH, "class": "crosshair", "aria-hidden": "true"
    });
    var hoverDot = svg("circle", {
      cx: 0, cy: 0, r: 4.5, "class": "hover-dot", "aria-hidden": "true"
    });
    root.appendChild(cross);
    root.appendChild(hoverDot);

    var overlay = svg("rect", {
      x: margin.left, y: margin.top, width: Math.max(0, plotW), height: plotH,
      "class": "line-hit", tabindex: "0", role: "img",
      "aria-label": "Gráfica de línea: " + SERIES_TEXT[state.series].lineTitle + ". Usa las flechas izquierda y derecha para recorrer los trimestres.",
      "aria-describedby": "line-help"
    });
    var focusRing = svg("rect", {
      x: margin.left - 4, y: margin.top - 4, width: plotW + 8, height: plotH + 8,
      "class": "focus-ring", "aria-hidden": "true"
    });
    root.appendChild(overlay);
    root.appendChild(focusRing);
    lineEl.appendChild(root);

    var active = null;

    function showAt(index) {
      index = Math.max(0, Math.min(n - 1, index));
      active = index;
      var px = xOf(index);
      var py = yOf(values[index]);
      cross.setAttribute("x1", px);
      cross.setAttribute("x2", px);
      cross.classList.add("on");
      hoverDot.setAttribute("cx", px);
      hoverDot.setAttribute("cy", py);
      hoverDot.classList.add("on");
      var sub = yoys[index] == null ? "Variación anual no disponible" : "Var. anual " + fmtPct(yoys[index], 1);
      setTooltip(lineTip, labels[index], fmtBillones(values[index]), SERIES_TEXT[state.series].tooltipUnit, sub);
      lineTip.setAttribute("data-show", "true");
      positionTooltip(lineTip, lineEl, px, py);
      document.getElementById("line-live").textContent =
        labels[index] + ": " + fmtBillones(values[index]) + " " + SERIES_TEXT[state.series].tooltipUnit + ". " + sub + ".";
    }

    function hide() {
      active = null;
      cross.classList.remove("on");
      hoverDot.classList.remove("on");
      lineTip.setAttribute("data-show", "false");
      focusRing.classList.remove("on");
    }

    function nearest(clientX) {
      var rect = root.getBoundingClientRect();
      var rel = clientX - rect.left;
      var t = plotW ? (rel - margin.left) / plotW : 0;
      return Math.round(Math.max(0, Math.min(1, t)) * (n - 1));
    }

    overlay.addEventListener("pointerenter", function (e) { showAt(nearest(e.clientX)); });
    overlay.addEventListener("pointermove", function (e) { showAt(nearest(e.clientX)); });
    overlay.addEventListener("pointerleave", hide);
    overlay.addEventListener("focus", function () {
      focusRing.classList.add("on");
      showAt(active == null ? n - 1 : active);
    });
    overlay.addEventListener("blur", function () {
      focusRing.classList.remove("on");
      hide();
    });
    overlay.addEventListener("keydown", function (e) {
      var cur = active == null ? n - 1 : active;
      if (e.key === "ArrowLeft") { e.preventDefault(); showAt(cur - 1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); showAt(cur + 1); }
      else if (e.key === "Home") { e.preventDefault(); showAt(0); }
      else if (e.key === "End") { e.preventDefault(); showAt(n - 1); }
    });
  }

  /* ---------- gráfico de barras ---------- */

  var growthEl = document.getElementById("growth-chart");
  var growthTip = null;

  function barPath(x, y0, w, y1) {
    var up = y1 <= y0;
    var h = Math.abs(y0 - y1);
    var r = Math.min(4, w / 2, h);
    if (up) {
      return "M " + x + " " + y0 +
        " L " + x + " " + (y1 + r) +
        " Q " + x + " " + y1 + " " + (x + r) + " " + y1 +
        " L " + (x + w - r) + " " + y1 +
        " Q " + (x + w) + " " + y1 + " " + (x + w) + " " + (y1 + r) +
        " L " + (x + w) + " " + y0 + " Z";
    }
    return "M " + x + " " + y0 +
      " L " + x + " " + (y1 - r) +
      " Q " + x + " " + y1 + " " + (x + r) + " " + y1 +
      " L " + (x + w - r) + " " + y1 +
      " Q " + (x + w) + " " + y1 + " " + (x + w) + " " + (y1 - r) +
      " L " + (x + w) + " " + y0 + " Z";
  }

  function renderGrowth() {
    var width = growthEl.clientWidth;
    if (!width) { return; }
    clear(growthEl);
    growthTip = makeTooltip(growthEl);

    var data = visibleAnnual();
    if (!data.length) { return; }

    var compact = width < 620;
    var height = compact ? 200 : 240;
    var margin = { top: 26, right: 10, bottom: 30, left: compact ? 34 : 42 };
    var plotW = width - margin.left - margin.right;
    var plotH = height - margin.top - margin.bottom;

    var vals = data.map(function (d) { return d.value; });
    var vMin = Math.min(0, Math.min.apply(null, vals));
    var vMax = Math.max(0, Math.max.apply(null, vals));
    var pad = (vMax - vMin) * 0.12 || 1;
    var yMin = vMin - (vMin < 0 ? pad : 0);
    var yMax = vMax + (vMax > 0 ? pad : 0);
    var ticks = niceTicks(yMin, yMax, compact ? 4 : 5);
    var tStep = ticks.length > 1 ? ticks[1] - ticks[0] : 1;

    function yOf(v) { return margin.top + ((yMax - v) / (yMax - yMin)) * plotH; }
    var zeroY = yOf(0);

    var n = data.length;
    var band = plotW / n;
    var barW = Math.min(24, Math.max(3, band - 2));

    var root = svg("svg", {
      width: width,
      height: height,
      viewBox: "0 0 " + width + " " + height,
      role: "group",
      "aria-label": SERIES_TEXT[state.series].growthTitle + ", variación anual"
    });

    ticks.forEach(function (t) {
      var ty = yOf(t);
      if (Math.abs(t) > 1e-9) {
        root.appendChild(svg("line", {
          x1: margin.left, x2: width - margin.right, y1: ty, y2: ty, "class": "grid-line"
        }));
      }
      root.appendChild(svg("text", {
        x: margin.left - 8, y: ty + 4, "text-anchor": "end", "class": "tick-text"
      }, nfFixed(t, tickDecimals(tStep)) + "%"));
    });

    root.appendChild(svg("line", {
      x1: margin.left, x2: width - margin.right, y1: zeroY, y2: zeroY, "class": "zero-line"
    }));

    function showGrowthTip(d, cx, yv) {
      setTooltip(growthTip, String(d.year), fmtPct(d.value, 1), "", "Variación anual");
      growthTip.setAttribute("data-show", "true");
      positionTooltip(growthTip, growthEl, cx, yv);
      document.getElementById("growth-live").textContent =
        d.year + ": " + fmtPct(d.value, 1) + " de variación anual.";
    }

    function hideGrowthTip() {
      growthTip.setAttribute("data-show", "false");
    }

    var lastCx = null;
    var lastVal = null;

    data.forEach(function (d, i) {
      var cx = margin.left + band * i + band / 2;
      var bx = cx - barW / 2;
      var yv = yOf(d.value);
      var g = svg("g", {
        "class": "bar", tabindex: "0", role: "img",
        "aria-label": d.year + ": " + fmtPct(d.value, 1) + " de variación anual"
      });
      g.appendChild(svg("rect", {
        x: margin.left + band * i, y: margin.top, width: band, height: plotH, "class": "bar-hit"
      }));
      if (Math.abs(zeroY - yv) > 0.5) {
        g.appendChild(svg("path", {
          d: barPath(bx, zeroY, barW, yv),
          "class": "bar-fill" + (d.value < 0 ? " neg" : "")
        }));
      }
      g.addEventListener("pointerenter", function () { showGrowthTip(d, cx, yv); });
      g.addEventListener("pointerleave", hideGrowthTip);
      g.addEventListener("focus", function () { showGrowthTip(d, cx, yv); });
      g.addEventListener("blur", hideGrowthTip);
      root.appendChild(g);
      lastCx = cx;
      lastVal = d.value;
    });

    if (lastCx != null && Math.abs(lastVal) > 0.05) {
      var ly = yOf(lastVal) + (lastVal >= 0 ? -7 : 14);
      ly = Math.max(12, Math.min(height - 18, ly));
      root.appendChild(svg("text", {
        x: lastCx, y: ly, "text-anchor": "middle", "class": "bar-value"
      }, fmtPct(lastVal, 1)));
    }

    var firstYear = data[0].year;
    var lastAnnualYear = data[n - 1].year;
    var spanY = lastAnnualYear - firstYear + 1;
    var yrStep = spanY <= 6 ? 1 : spanY <= 12 ? 2 : spanY <= 24 ? 4 : 5;
    data.forEach(function (d, i) {
      if ((d.year - firstYear) % yrStep === 0) {
        root.appendChild(svg("text", {
          x: margin.left + band * i + band / 2, y: height - 10,
          "text-anchor": "middle", "class": "tick-text"
        }, String(d.year)));
      }
    });

    growthEl.appendChild(root);
  }

  /* ---------- tabla de actividades ---------- */

  var sectorTable = document.getElementById("sector-table");

  function renderSectorTable() {
    var tbody = sectorTable.tBodies[0];
    clear(tbody);
    var ds = state.series;
    var maxAbs = 0;

    D.table.forEach(function (row) {
      if (row.kind === "sector" && row[ds].contribution != null) {
        maxAbs = Math.max(maxAbs, Math.abs(row[ds].contribution));
      }
    });

    D.table.forEach(function (row) {
      var m = row[ds];
      var tr;
      var name = row.kind === "group" ? GROUP_LABELS[row.name] || row.name : row.name;

      if (row.kind === "group") {
        tr = el("tr", { "class": "row-group" });
        tr.appendChild(el("th", { scope: "rowgroup" }, name));
        tr.appendChild(el("td", { "class": "num col-share" }, nfFixed(m.share, 1)));
        tr.appendChild(el("td", { "class": "num col-yoy" }, fmtPct(m.yoy, 1)));
        tr.appendChild(el("td", { "class": "num" }, fmtSigned(m.contribution, 2)));
      } else if (row.kind === "sector") {
        tr = el("tr", { "class": "row-sector" });
        var th = el("th", { scope: "row" });
        th.appendChild(el("span", { "class": "code" }, row.code));
        th.appendChild(document.createTextNode(name));
        tr.appendChild(th);
        tr.appendChild(el("td", { "class": "num col-share" }, nfFixed(m.share, 1)));
        tr.appendChild(el("td", { "class": "num col-yoy" }, fmtPct(m.yoy, 1)));

        var td = el("td", { "class": "num contrib-cell" });
        var wrap = el("div", { "class": "contrib-wrap" });
        wrap.appendChild(el("span", { "class": "contrib-value" }, fmtSigned(m.contribution, 2)));
        var mini = el("span", { "class": "mini", "aria-hidden": "true" });
        var c = m.contribution;
        if (c != null && maxAbs > 0) {
          var w = Math.min(50, Math.abs(c) / maxAbs * 50);
          var fill = el("span", { "class": "mini-fill" + (c < 0 ? " neg" : "") });
          fill.style.width = w.toFixed(2) + "%";
          fill.style[c < 0 ? "right" : "left"] = "50%";
          mini.appendChild(fill);
        }
        wrap.appendChild(mini);
        td.appendChild(wrap);
        tr.appendChild(td);
      } else {
        tr = el("tr", { "class": row.kind === "tax" ? "row-tax" : "row-total" });
        tr.appendChild(el("th", { scope: "row" }, name));
        tr.appendChild(el("td", { "class": "num col-share" }, nfFixed(m.share, 1)));
        tr.appendChild(el("td", { "class": "num col-yoy" }, fmtPct(m.yoy, 1)));
        tr.appendChild(el("td", { "class": "num" }, fmtSigned(m.contribution, 2)));
      }

      tbody.appendChild(tr);
    });
  }

  /* ---------- tabla de datos ---------- */

  function buildDataTable(headers, rows) {
    var table = el("table", { "class": "data-table" });
    var thead = el("thead");
    var headRow = el("tr");
    headers.forEach(function (h) { headRow.appendChild(el("th", { scope: "col" }, h)); });
    thead.appendChild(headRow);
    var tbody = el("tbody");
    rows.forEach(function (r) {
      var tr = el("tr");
      r.forEach(function (c) { tr.appendChild(el("td", null, c)); });
      tbody.appendChild(tr);
    });
    table.appendChild(thead);
    table.appendChild(tbody);
    return table;
  }

  function renderDataView() {
    var body = document.getElementById("data-view-body");
    clear(body);
    var start = startIndex();
    var rangeText = state.range === "max" ? "máximo histórico" : "últimos " + state.range + " años";

    var block1 = el("div", { "class": "data-block" });
    block1.appendChild(el("p", { "class": "data-heading" }, "Serie trimestral · " + rangeText));
    var scroll1 = el("div", { "class": "data-scroll" });
    var rows = D.periods.map(function (label, i) {
      return [
        label,
        fmtBillones(D.series.real.level[i]),
        fmtPct(D.series.real.yoy[i], 1),
        fmtBillones(D.series.nominal.level[i]),
        fmtPct(D.series.nominal.yoy[i], 1)
      ];
    }).slice(start).reverse();
    scroll1.appendChild(buildDataTable(
      ["Periodo", "PIB real (billones)", "Var. anual real", "PIB nominal (billones)", "Var. anual nominal"],
      rows
    ));
    block1.appendChild(scroll1);
    body.appendChild(block1);

    var minYear = state.range === "max" ? -Infinity : latestYear - parseInt(state.range, 10) + 1;
    var annualRows = D.annual.real
      .filter(function (d) { return d.year >= minYear; })
      .map(function (d) {
        var nom = null;
        D.annual.nominal.forEach(function (x) { if (x.year === d.year) { nom = x; } });
        return [String(d.year), fmtPct(d.value, 1), nom ? fmtPct(nom.value, 1) : "—"];
      })
      .reverse();

    var block2 = el("div", { "class": "data-block" });
    block2.appendChild(el("p", { "class": "data-heading" }, "Crecimiento anual · años completos"));
    var scroll2 = el("div", { "class": "data-scroll" });
    scroll2.appendChild(buildDataTable(["Año", "PIB real", "PIB nominal"], annualRows));
    block2.appendChild(scroll2);
    body.appendChild(block2);
  }

  /* ---------- cifras principales ---------- */

  function setDelta(node, value, suffix) {
    clear(node);
    node.classList.remove("delta-up", "delta-down");
    if (value == null || !isFinite(value)) { node.textContent = "—"; return; }
    var up = value >= 0;
    node.classList.add(up ? "delta-up" : "delta-down");
    var arrow = el("span", { "class": "delta-arrow", "aria-hidden": "true" }, up ? "▲" : "▼");
    node.appendChild(arrow);
    node.appendChild(document.createTextNode(" " + fmtPct(value, 1) + " " + suffix));
  }

  function renderKpis() {
    var k = D.kpis;
    var period = D.meta.latest.label;
    document.getElementById("kpi-period").textContent = period;
    document.getElementById("kpi-period-2").textContent = period;
    document.getElementById("table-period").textContent = period;
    document.getElementById("kpi-real-level").textContent = fmtBillones(k.real.level);
    document.getElementById("kpi-nominal-level").textContent = fmtBillones(k.nominal.level);
    document.getElementById("kpi-qoq").textContent = fmtPct(k.real.qoq, 1);
    setDelta(document.getElementById("kpi-real-yoy"), k.real.yoy, "anual");
    setDelta(document.getElementById("kpi-nominal-yoy"), k.nominal.yoy, "anual");

    var tertiary = null;
    D.table.forEach(function (row) {
      if (row.kind === "group" && row.name === "Terciarias") { tertiary = row; }
    });
    document.getElementById("kpi-tertiary").textContent =
      tertiary ? nfFixed(tertiary.real.share, 1) + "%" : "—";
  }

  /* ---------- estado / arranque ---------- */

  function applyState() {
    var t = SERIES_TEXT[state.series];

    document.querySelectorAll("[data-series]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-series") === state.series ? "true" : "false");
    });
    document.querySelectorAll("[data-range]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-range") === state.range ? "true" : "false");
    });

    document.getElementById("line-title").textContent = t.lineTitle;
    document.getElementById("line-caption").textContent = t.lineCaption;
    document.getElementById("growth-title").textContent = t.growthTitle;
    document.getElementById("growth-caption").textContent = t.growthCaption;
    document.getElementById("sector-caption").textContent = t.tableCaption;
    document.getElementById("th-share").textContent = t.shareHead;
    document.getElementById("line-range").textContent =
      state.range === "max" ? "máximo histórico" : "últimos " + state.range + " años";

    renderLine();
    renderGrowth();
    renderSectorTable();
    renderDataView();
  }

  document.querySelectorAll("[data-series]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var next = btn.getAttribute("data-series");
      if (state.series !== next) { state.series = next; applyState(); }
    });
  });

  document.querySelectorAll("[data-range]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var next = btn.getAttribute("data-range");
      if (state.range !== next) { state.range = next; applyState(); }
    });
  });

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    if (resizeTimer) { clearTimeout(resizeTimer); }
    resizeTimer = setTimeout(function () {
      renderLine();
      renderGrowth();
    }, 120);
  });

  document.getElementById("updated").textContent = formatDate(D.meta.updated, false);
  document.getElementById("footer-updated").textContent = formatDate(D.meta.updated, true);

  renderKpis();
  applyState();
})();
