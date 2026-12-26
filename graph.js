/* ==================== ANGOLATOR GRAPH STUDIO ==================== */
(function () {
  const section = document.getElementById('graphSection');
  const canvas = document.getElementById('graphCanvas');
  if (!section || !canvas) return;

  const ctx = canvas.getContext('2d');
  const exprListEl = document.getElementById('graphExprList');
  const addBtn = document.getElementById('graphAddBtn');
  const presetsEl = document.getElementById('graphPresets');
  const paramsEl = document.getElementById('graphParams');
  const keyPointsEl = document.getElementById('graphKeyPoints');
  const themeSel = document.getElementById('graphTheme');
  const piAxisChk = document.getElementById('graphPiAxis');
  const tangentChk = document.getElementById('graphTangent');
  const traceChk = document.getElementById('graphTraceMode');
  const keyPtsChk = document.getElementById('graphShowKeyPts');
  const zoomInBtn = document.getElementById('graphZoomIn');
  const zoomOutBtn = document.getElementById('graphZoomOut');
  const resetViewBtn = document.getElementById('graphResetView');
  const exportBtn = document.getElementById('graphExport');
  const fullscreenBtn = document.getElementById('graphFullscreenBtn');
  const zoomBadge = document.getElementById('graphZoomBadge');
  const evalXInput = document.getElementById('graphEvalX');
  const evalResultsEl = document.getElementById('graphEvalResults');
  const hudCursor = document.getElementById('graphHudCursor');
  const hudCurve = document.getElementById('graphHudCurve');
  const hudDeriv = document.getElementById('graphHudDeriv');
  const kbdWrap = document.getElementById('graphKeyboard');
  const kbdToggleBtn = document.getElementById('graphKbdToggleBtn');
  const kbdCloseBtn = document.getElementById('graphKbdCloseBtn');
  const kbdGrid = document.getElementById('graphKbdGrid');
  const kbdTargetLabel = document.getElementById('graphKbdTargetLabel');
  const KBD_VIS_KEY = 'angolator_graph_kbd_open_v1';

  const STORAGE_KEY = 'angolator_graph_v1';
  const PALETTE = ['#6ee7b7', '#60a5fa', '#f472b6', '#fbbf24', '#a78bfa', '#fb923c', '#34d399', '#38bdf8'];
  const FN_NAMES = ['f', 'g', 'h', 'p', 'q', 'r', 's', 'u'];
  const KNOWN_FUNCS = new Set([
    'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
    'sinh', 'cosh', 'tanh', 'sqrt', 'cbrt', 'abs',
    'log', 'ln', 'exp', 'floor', 'ceil', 'round', 'sign'
  ]);
  const PARAM_CHARS = new Set(['a', 'b', 'c', 'k', 'm', 'n', 'p', 'q', 'r', 't']);

  const PRESETS = [
    { label: 'x² − 2', expr: 'x^2 - 2' },
    { label: 'sin(x)', expr: 'sin(x)' },
    { label: 'cos(x)', expr: 'cos(x)' },
    { label: 'tan(x)', expr: 'tan(x)' },
    { label: '1/x', expr: '1/x' },
    { label: 'eˣ', expr: 'exp(x)' },
    { label: 'ln(x)', expr: 'ln(x)' },
    { label: '|x|', expr: 'abs(x)' },
    { label: 'a·sin(b·x)+c', expr: 'a*sin(b*x)+c' }
  ];

  // State
  let funcs = [
    { id: 1, expr: 'sin(x)', color: PALETTE[0], visible: true },
    { id: 2, expr: '0.25*x^2 - 1', color: PALETTE[1], visible: true }
  ];
  let nextId = 3;
  let params = { a: 1, b: 1, c: 0, k: 1, m: 1, n: 1, p: 1, q: 1, r: 1, t: 0 };
  let animatingParam = null;
  let animDir = 1;
  let animFrame = null;
  let animLastTs = 0;

  // Viewport in world units
  let view = { cx: 0, cy: 0, scale: 62 }; // pixels per world unit
  let cssW = 700, cssH = 460, dpr = window.devicePixelRatio || 1;
  let hoverInfo = null; // { x, y, fnIdx, slope, px, py }
  let activePointers = new Map();
  let lastPinchDist = null;
  let dragging = false;
  let dragStart = null;
  let lastKeyPoints = [];
  let activeFuncId = null;
  let activeKbdTab = 'num';
  const editorsById = new Map();

  function pickUnusedColor() {
    const used = new Set(funcs.map((f) => (f.color || '').toLowerCase()));
    const free = PALETTE.find((c) => !used.has(c.toLowerCase()));
    return free || PALETTE[funcs.length % PALETTE.length];
  }

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && Array.isArray(saved.funcs) && saved.funcs.length) {
      funcs = saved.funcs;
      nextId = funcs.reduce((m, f) => Math.max(m, f.id || 0), 0) + 1;
    }
    if (saved && saved.params) params = { ...params, ...saved.params };
  } catch (e) {}

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ funcs, params }));
    } catch (e) {}
  }

  /* ==================== SAFE MATH PARSER ==================== */
  function tokenize(raw) {
    const s = raw.replace(/\s+/g, '').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/,/g, '.').replace(/·/g, '*');
    const tokens = [];
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if ((ch >= '0' && ch <= '9') || ch === '.') {
        let num = '', dots = 0;
        while (i < s.length && ((s[i] >= '0' && s[i] <= '9') || s[i] === '.')) {
          if (s[i] === '.') dots++;
          if (dots > 1) throw new Error('Numero non valido');
          num += s[i++];
        }
        tokens.push({ type: 'num', val: parseFloat(num) });
      } else if (ch === 'π') {
        tokens.push({ type: 'num', val: Math.PI });
        i++;
      } else if (ch === '√') {
        tokens.push({ type: 'func', val: 'sqrt' });
        i++;
      } else if (/[a-zA-Z]/.test(ch)) {
        let id = '';
        while (i < s.length && /[a-zA-Z]/.test(s[i])) id += s[i++];
        const low = id.toLowerCase();
        if (KNOWN_FUNCS.has(low)) {
          tokens.push({ type: 'func', val: low });
        } else if (low === 'pi') {
          tokens.push({ type: 'num', val: Math.PI });
        } else if (low === 'e') {
          tokens.push({ type: 'num', val: Math.E });
        } else if (low === 'x') {
          tokens.push({ type: 'var', val: 'x' });
        } else if (low.length === 1 && PARAM_CHARS.has(low)) {
          tokens.push({ type: 'param', val: low });
        } else {
          // Support compact products like "2ax" or "bx"
          for (let j = 0; j < low.length; j++) {
            const c = low[j];
            if (c === 'x') tokens.push({ type: 'var', val: 'x' });
            else if (c === 'e') tokens.push({ type: 'num', val: Math.E });
            else if (PARAM_CHARS.has(c)) tokens.push({ type: 'param', val: c });
            else throw new Error(`Simbolo sconosciuto: "${id}"`);
          }
        }
      } else if ('+-*/^!()'.includes(ch)) {
        if (ch === '(' || ch === ')') tokens.push({ type: ch, val: ch });
        else tokens.push({ type: 'op', val: ch });
        i++;
      } else {
        throw new Error(`Carattere non valido: "${ch}"`);
      }
    }

    // Insert implicit multiplication
    const out = [];
    for (let k = 0; k < tokens.length; k++) {
      const cur = tokens[k];
      const prev = out[out.length - 1];
      if (prev) {
        const prevVal = prev.type === 'num' || prev.type === 'var' || prev.type === 'param' || prev.type === ')' || (prev.type === 'op' && prev.val === '!');
        const curStart = cur.type === 'num' || cur.type === 'var' || cur.type === 'param' || cur.type === '(' || cur.type === 'func';
        if (prevVal && curStart) out.push({ type: 'op', val: '*' });
      }
      out.push(cur);
    }
    return out;
  }

  function compileExpression(raw) {
    const cleaned = (raw || '').trim().replace(/^([a-zA-Z]\s*\(\s*x\s*\)|y)\s*=\s*/i, '');
    if (!cleaned) return { fn: null, paramsUsed: new Set(), error: null };

    const tokens = tokenize(cleaned);
    const paramsUsed = new Set();
    tokens.forEach((t) => { if (t.type === 'param') paramsUsed.add(t.val); });

    // Auto-close unmatched parentheses
    let bal = 0;
    for (const t of tokens) {
      if (t.type === '(') bal++;
      else if (t.type === ')') bal--;
    }
    if (bal < 0) throw new Error('Parentesi chiusa di troppo');
    while (bal > 0) { tokens.push({ type: ')', val: ')' }); bal--; }

    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseExpr() {
      let node = parseTerm();
      while (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
        const op = consume().val;
        const right = parseTerm();
        const left = node;
        node = op === '+' ? (x, p) => left(x, p) + right(x, p) : (x, p) => left(x, p) - right(x, p);
      }
      return node;
    }

    function parseTerm() {
      let node = parseUnary();
      while (peek() && peek().type === 'op' && (peek().val === '*' || peek().val === '/')) {
        const op = consume().val;
        const right = parseUnary();
        const left = node;
        node = op === '*' ? (x, p) => left(x, p) * right(x, p) : (x, p) => left(x, p) / right(x, p);
      }
      return node;
    }

    function parseUnary() {
      if (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
        const op = consume().val;
        const inner = parseUnary();
        return op === '-' ? (x, p) => -inner(x, p) : inner;
      }
      return parsePower();
    }

    function parsePower() {
      let base = parsePostfix();
      if (peek() && peek().type === 'op' && peek().val === '^') {
        consume();
        const exp = parseUnary();
        const b = base;
        return (x, p) => Math.pow(b(x, p), exp(x, p));
      }
      return base;
    }

    function gammaFact(val) {
      if (val < 0 || !Number.isFinite(val) || val > 170) return NaN;
      const n = Math.round(val);
      if (Math.abs(val - n) < 1e-9) {
        let r = 1;
        for (let i = 2; i <= n; i++) r *= i;
        return r;
      }
      return NaN;
    }

    function parsePostfix() {
      let node = parsePrimary();
      while (peek() && peek().type === 'op' && peek().val === '!') {
        consume();
        const inner = node;
        node = (x, p) => gammaFact(inner(x, p));
      }
      return node;
    }

    function makeFunc(name, arg) {
      switch (name) {
        case 'sin': return (x, p) => Math.sin(arg(x, p));
        case 'cos': return (x, p) => Math.cos(arg(x, p));
        case 'tan': return (x, p) => Math.tan(arg(x, p));
        case 'asin': return (x, p) => Math.asin(arg(x, p));
        case 'acos': return (x, p) => Math.acos(arg(x, p));
        case 'atan': return (x, p) => Math.atan(arg(x, p));
        case 'sinh': return (x, p) => Math.sinh(arg(x, p));
        case 'cosh': return (x, p) => Math.cosh(arg(x, p));
        case 'tanh': return (x, p) => Math.tanh(arg(x, p));
        case 'sqrt': return (x, p) => Math.sqrt(arg(x, p));
        case 'cbrt': return (x, p) => Math.cbrt(arg(x, p));
        case 'abs': return (x, p) => Math.abs(arg(x, p));
        case 'log': return (x, p) => Math.log10(arg(x, p));
        case 'ln': return (x, p) => Math.log(arg(x, p));
        case 'exp': return (x, p) => Math.exp(arg(x, p));
        case 'floor': return (x, p) => Math.floor(arg(x, p));
        case 'ceil': return (x, p) => Math.ceil(arg(x, p));
        case 'round': return (x, p) => Math.round(arg(x, p));
        case 'sign': return (x, p) => Math.sign(arg(x, p));
        default: throw new Error(`Funzione sconosciuta: ${name}`);
      }
    }

    function parsePrimary() {
      const t = peek();
      if (!t) throw new Error('Espressione incompleta');
      if (t.type === 'num') {
        consume();
        const v = t.val;
        return () => v;
      }
      if (t.type === 'var') {
        consume();
        return (x) => x;
      }
      if (t.type === 'param') {
        consume();
        const k = t.val;
        return (_x, p) => (p[k] ?? 0);
      }
      if (t.type === '(') {
        consume();
        const node = parseExpr();
        if (!peek() || peek().type !== ')') throw new Error('Parentesi mancante');
        consume();
        return node;
      }
      if (t.type === 'func') {
        const fn = consume().val;
        let arg;
        if (peek() && peek().type === '(') {
          consume();
          arg = parseExpr();
          if (!peek() || peek().type !== ')') throw new Error('Parentesi mancante');
          consume();
        } else {
          arg = parseUnary();
        }
        return makeFunc(fn, arg);
      }
      throw new Error('Sintassi non valida');
    }

    const fn = parseExpr();
    if (pos < tokens.length) throw new Error('Sintassi non valida');
    return { fn, paramsUsed, error: null };
  }

  function compileAll() {
    const usedParams = new Set();
    funcs.forEach((f) => {
      try {
        const c = compileExpression(f.expr);
        f._fn = c.fn;
        f._error = c.error;
        c.paramsUsed.forEach((p) => usedParams.add(p));
      } catch (err) {
        f._fn = null;
        f._error = err.message || 'Errore';
      }
    });
    renderParams(usedParams);
    updateEvalResults();
  }

  /* ==================== COORDINATE HELPERS ==================== */
  const worldToPx = (wx, wy) => ({
    x: cssW / 2 + (wx - view.cx) * view.scale,
    y: cssH / 2 - (wy - view.cy) * view.scale
  });

  const pxToWorld = (px, py) => ({
    x: view.cx + (px - cssW / 2) / view.scale,
    y: view.cy - (py - cssH / 2) / view.scale
  });

  function formatNum(v, decimals = 3) {
    if (!Number.isFinite(v)) return '—';
    if (Math.abs(v) < 1e-10) return '0';
    if (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-4) return v.toExponential(2);
    return String(Number(v.toFixed(decimals)));
  }

  function formatPiLabel(val) {
    const k = val / Math.PI;
    const rounded2 = Math.round(k * 2) / 2;
    if (Math.abs(k - rounded2) < 1e-6) {
      if (rounded2 === 0) return '0';
      if (rounded2 === 1) return 'π';
      if (rounded2 === -1) return '−π';
      if (Number.isInteger(rounded2)) return rounded2 + 'π';
      const num = Math.round(rounded2 * 2);
      if (num === 1) return 'π/2';
      if (num === -1) return '−π/2';
      return num + 'π/2';
    }
    return formatNum(val, 2);
  }

  function niceStep(rawStep) {
    const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const frac = rawStep / pow;
    if (frac <= 1) return 1 * pow;
    if (frac <= 2) return 2 * pow;
    if (frac <= 5) return 5 * pow;
    return 10 * pow;
  }

  function getTheme() {
    const t = themeSel.value;
    if (t === 'light') {
      return {
        bg: '#ffffff',
        minor: 'rgba(148,163,184,0.22)',
        major: 'rgba(100,116,139,0.42)',
        axis: '#0f172a',
        label: '#334155',
        keyFill: '#0f172a',
        keyStroke: '#ffffff'
      };
    }
    if (t === 'blueprint') {
      return {
        bg: '#081d38',
        minor: 'rgba(96,165,250,0.12)',
        major: 'rgba(96,165,250,0.28)',
        axis: '#93c5fd',
        label: '#bfdbfe',
        keyFill: '#ffffff',
        keyStroke: '#081d38'
      };
    }
    return {
      bg: '#060d1f',
      minor: 'rgba(255,255,255,0.045)',
      major: 'rgba(148,163,184,0.16)',
      axis: 'rgba(230,238,248,0.82)',
      label: 'rgba(230,238,248,0.62)',
      keyFill: '#ffffff',
      keyStroke: '#060d1f'
    };
  }

  /* ==================== KEY POINTS (ROOTS, Y-INT, INTERSECTIONS) ==================== */
  function computeKeyPoints() {
    const pts = [];
    const xMin = view.cx - cssW / (2 * view.scale);
    const xMax = view.cx + cssW / (2 * view.scale);
    const samples = 220;
    const dx = (xMax - xMin) / samples;
    const active = funcs.map((f, idx) => ({ f, idx })).filter(({ f }) => f.visible && f._fn);

    const bisect = (fn, a, b) => {
      let fa = fn(a, params), fb = fn(b, params);
      if (!Number.isFinite(fa) || !Number.isFinite(fb)) return null;
      for (let i = 0; i < 14; i++) {
        const m = (a + b) / 2;
        const fm = fn(m, params);
        if (!Number.isFinite(fm)) return null;
        if (Math.abs(fm) < 1e-8) return m;
        if (fa * fm <= 0) { b = m; fb = fm; } else { a = m; fa = fm; }
      }
      return (a + b) / 2;
    };

    // Roots & y-intercept
    active.forEach(({ f, idx }) => {
      const name = FN_NAMES[idx] || `f${idx + 1}`;
      if (xMin <= 0 && xMax >= 0) {
        const y0 = f._fn(0, params);
        if (Number.isFinite(y0) && Math.abs(y0) < 1e6) {
          pts.push({ x: 0, y: y0, color: f.color, kind: 'y0', label: `${name}(0)=${formatNum(y0, 2)}` });
        }
      }
      let prevX = xMin, prevY = f._fn(prevX, params);
      for (let i = 1; i <= samples; i++) {
        const x = xMin + i * dx;
        const y = f._fn(x, params);
        if (Number.isFinite(prevY) && Number.isFinite(y) && Math.abs(y - prevY) < 120 / Math.max(0.2, view.scale / 50)) {
          if (prevY * y < 0) {
            const rx = bisect(f._fn, prevX, x);
            if (rx !== null) {
              const ry = f._fn(rx, params);
              if (Number.isFinite(ry) && Math.abs(ry) < 0.05) {
                pts.push({ x: rx, y: 0, color: f.color, kind: 'root', label: `(${formatNum(rx, 2)}, 0)` });
              }
            }
          }
        }
        prevX = x; prevY = y;
      }
    });

    // Intersections between pairs (skip identical expressions)
    for (let a = 0; a < active.length; a++) {
      for (let b = a + 1; b < active.length; b++) {
        const exprA = (active[a].f.expr || '').replace(/\s+/g, '').toLowerCase();
        const exprB = (active[b].f.expr || '').replace(/\s+/g, '').toLowerCase();
        if (exprA && exprA === exprB) continue;
        const fa = active[a].f._fn, fb = active[b].f._fn;
        const diff = (x, p) => fa(x, p) - fb(x, p);
        let prevX = xMin, prevD = diff(prevX, params);
        for (let i = 1; i <= samples; i++) {
          const x = xMin + i * dx;
          const d = diff(x, params);
          if (Number.isFinite(prevD) && Number.isFinite(d) && prevD * d < 0 && Math.abs(d - prevD) < 120 / Math.max(0.2, view.scale / 50)) {
            const ix = bisect(diff, prevX, x);
            if (ix !== null) {
              const iy = fa(ix, params);
              if (Number.isFinite(iy)) {
                pts.push({ x: ix, y: iy, color: '#ffffff', kind: 'inter', label: `∩ (${formatNum(ix, 2)}, ${formatNum(iy, 2)})` });
              }
            }
          }
          prevX = x; prevD = d;
        }
      }
    }

    lastKeyPoints = pts.slice(0, 32);
    if (!lastKeyPoints.length) {
      keyPointsEl.innerHTML = '';
    } else {
      const shown = lastKeyPoints.slice(0, 8);
      const rest = lastKeyPoints.length - shown.length;
      keyPointsEl.innerHTML = shown
        .map((p) => `<span class="badge" style="border-color:${p.kind === 'inter' ? 'rgba(255,255,255,0.4)' : p.color}55; color:${p.kind === 'inter' ? '#fff' : p.color}">${p.label}</span>`)
        .join('') + (rest > 0 ? `<span class="badge" style="opacity:0.75">+${rest}</span>` : '');
    }
  }

  /* ==================== DRAW GRAPH ==================== */
  function draw() {
    const th = getTheme();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = th.bg;
    ctx.fillRect(0, 0, cssW, cssH);

    const xMin = view.cx - cssW / (2 * view.scale);
    const xMax = view.cx + cssW / (2 * view.scale);
    const yMin = view.cy - cssH / (2 * view.scale);
    const yMax = view.cy + cssH / (2 * view.scale);

    const xStep = piAxisChk.checked ? Math.PI / 2 : niceStep(85 / view.scale);
    const yStep = niceStep(85 / view.scale);

    // Minor grid
    ctx.lineWidth = 1;
    ctx.strokeStyle = th.minor;
    ctx.beginPath();
    const xMinor = xStep / 4, yMinor = yStep / 4;
    if (xMinor * view.scale >= 12) {
      for (let x = Math.floor(xMin / xMinor) * xMinor; x <= xMax; x += xMinor) {
        const px = Math.round(worldToPx(x, 0).x) + 0.5;
        ctx.moveTo(px, 0); ctx.lineTo(px, cssH);
      }
    }
    if (yMinor * view.scale >= 12) {
      for (let y = Math.floor(yMin / yMinor) * yMinor; y <= yMax; y += yMinor) {
        const py = Math.round(worldToPx(0, y).y) + 0.5;
        ctx.moveTo(0, py); ctx.lineTo(cssW, py);
      }
    }
    ctx.stroke();

    // Major grid
    ctx.strokeStyle = th.major;
    ctx.beginPath();
    for (let x = Math.floor(xMin / xStep) * xStep; x <= xMax; x += xStep) {
      const px = Math.round(worldToPx(x, 0).x) + 0.5;
      ctx.moveTo(px, 0); ctx.lineTo(px, cssH);
    }
    for (let y = Math.floor(yMin / yStep) * yStep; y <= yMax; y += yStep) {
      const py = Math.round(worldToPx(0, y).y) + 0.5;
      ctx.moveTo(0, py); ctx.lineTo(cssW, py);
    }
    ctx.stroke();

    // Axes
    const origin = worldToPx(0, 0);
    ctx.strokeStyle = th.axis;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (origin.y >= 0 && origin.y <= cssH) {
      ctx.moveTo(0, origin.y); ctx.lineTo(cssW, origin.y);
    }
    if (origin.x >= 0 && origin.x <= cssW) {
      ctx.moveTo(origin.x, 0); ctx.lineTo(origin.x, cssH);
    }
    ctx.stroke();

    // Axis ticks & crisp labels with subtle halo so curves don't obscure numbers
    const labelBg = themeSel.value === 'light' ? 'rgba(255,255,255,0.82)' : themeSel.value === 'blueprint' ? 'rgba(8,29,56,0.78)' : 'rgba(6,13,31,0.78)';
    function drawLabelPill(text, x, y, align, baseline) {
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = align;
      ctx.textBaseline = baseline;
      const w = ctx.measureText(text).width + 6;
      const rx = align === 'center' ? x - w / 2 : align === 'right' ? x - w + 3 : x - 3;
      const ry = baseline === 'top' ? y - 1 : baseline === 'middle' ? y - 7 : y - 13;
      ctx.fillStyle = labelBg;
      ctx.fillRect(rx, ry, w, 14);
      ctx.fillStyle = th.label;
      ctx.fillText(text, x, y);
    }

    const xLabelY = Math.min(Math.max(origin.y + 7, 8), cssH - 18);
    for (let x = Math.floor(xMin / xStep) * xStep; x <= xMax; x += xStep) {
      if (Math.abs(x) < xStep * 0.01) continue;
      const px = worldToPx(x, 0).x;
      if (px < 20 || px > cssW - 20) continue;
      const txt = piAxisChk.checked ? formatPiLabel(x) : formatNum(x, 3);
      drawLabelPill(txt, px, xLabelY, 'center', 'top');
    }

    const yLabelX = Math.min(Math.max(origin.x - 8, 38), cssW - 8);
    for (let y = Math.floor(yMin / yStep) * yStep; y <= yMax; y += yStep) {
      if (Math.abs(y) < yStep * 0.01) continue;
      const py = worldToPx(0, y).y;
      if (py < 16 || py > cssH - 16) continue;
      drawLabelPill(formatNum(y, 3), yLabelX, py, 'right', 'middle');
    }

    if (origin.x > 16 && origin.x < cssW - 12 && origin.y > 12 && origin.y < cssH - 18) {
      drawLabelPill('0', origin.x - 8, origin.y + 7, 'right', 'top');
    }

    // Curves
    const pxStep = Math.max(0.75, 1.0 / dpr);
    funcs.forEach((f) => {
      if (!f.visible || !f._fn) return;
      ctx.save();
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (themeSel.value === 'dark' || themeSel.value === 'blueprint') {
        ctx.shadowColor = f.color;
        ctx.shadowBlur = 7;
      }
      ctx.beginPath();
      let started = false;
      let prevPy = null;
      for (let px = 0; px <= cssW; px += pxStep) {
        const wx = view.cx + (px - cssW / 2) / view.scale;
        const wy = f._fn(wx, params);
        if (!Number.isFinite(wy)) {
          started = false; prevPy = null; continue;
        }
        const py = cssH / 2 - (wy - view.cy) * view.scale;
        const jump = prevPy !== null && Math.abs(py - prevPy) > cssH * 0.85;
        if (!started || jump || py < -cssH * 2 || py > cssH * 3) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
        prevPy = py;
      }
      ctx.stroke();
      ctx.restore();
    });

    // Key points (roots, y-intercept, intersections)
    if (keyPtsChk.checked) {
      computeKeyPoints();
      lastKeyPoints.forEach((pt) => {
        const p = worldToPx(pt.x, pt.y);
        if (p.x < -10 || p.x > cssW + 10 || p.y < -10 || p.y > cssH + 10) return;
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, pt.kind === 'inter' ? 5.5 : 4.2, 0, Math.PI * 2);
        ctx.fillStyle = pt.kind === 'inter' ? '#ffffff' : pt.color;
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = th.keyStroke;
        ctx.stroke();
        ctx.restore();
      });
    } else {
      keyPointsEl.innerHTML = '';
    }

    // Hover tracer & tangent line
    if (hoverInfo && hoverInfo.fnIdx !== null) {
      const f = funcs[hoverInfo.fnIdx];
      const p = worldToPx(hoverInfo.x, hoverInfo.y);

      // Dashed projections
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x, origin.y); ctx.lineTo(p.x, p.y);
      ctx.moveTo(origin.x, p.y); ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.restore();

      // Tangent line
      if (tangentChk.checked && Number.isFinite(hoverInfo.slope)) {
        const span = 2.4 * (62 / view.scale);
        const p1 = worldToPx(hoverInfo.x - span, hoverInfo.y - hoverInfo.slope * span);
        const p2 = worldToPx(hoverInfo.x + span, hoverInfo.y + hoverInfo.slope * span);
        ctx.save();
        ctx.strokeStyle = f.color;
        ctx.globalAlpha = 0.72;
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }

      // Highlight dot
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = f.color;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }

    const pct = Math.round((view.scale / 62) * 100) + '%';
    zoomBadge.textContent = pct;
    resetViewBtn.textContent = pct;
  }

  /* ==================== UI RENDERING ==================== */
  function syncRowErrorUI(row, f) {
    if (!row) return;
    row.classList.toggle('has-error', !!f._error);
    let errEl = row.querySelector('.graph-expr-error');
    if (f._error) {
      if (!errEl) { errEl = document.createElement('div'); errEl.className = 'graph-expr-error'; row.appendChild(errEl); }
      errEl.textContent = '⚠ ' + f._error;
    } else if (errEl) {
      errEl.remove();
    }
  }

  function renderExprList() {
    editorsById.clear();
    exprListEl.innerHTML = '';
    funcs.forEach((f, idx) => {
      const name = FN_NAMES[idx] || `f${idx + 1}`;
      const row = document.createElement('div');
      row.className = `graph-expr-row ${f._error ? 'has-error' : ''}`;
      row.dataset.id = String(f.id);

      const top = document.createElement('div');
      top.className = 'graph-expr-top';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = `graph-fn-dot ${f.visible ? '' : 'hidden'}`;
      toggleBtn.dataset.action = 'toggle';
      toggleBtn.style.background = f.color;
      toggleBtn.title = 'Mostra / nascondi';
      toggleBtn.textContent = f.visible ? '✓' : '';

      const lbl = document.createElement('span');
      lbl.className = 'graph-fn-label';
      lbl.textContent = `${name}(x)=`;

      const slotHost = document.createElement('div');
      slotHost.className = 'graph-expr-input';
      slotHost.setAttribute('aria-label', `Espressione ${name}(x)`);

      const colorEl = document.createElement('input');
      colorEl.type = 'color';
      colorEl.dataset.action = 'color';
      colorEl.value = f.color;
      colorEl.title = 'Cambia colore';
      colorEl.style.cssText = 'width:22px;height:22px;border-radius:6px';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'graph-row-btn del';
      delBtn.dataset.action = 'delete';
      delBtn.title = 'Rimuovi curva';
      delBtn.textContent = '✕';

      top.append(toggleBtn, lbl, slotHost, colorEl, delBtn);
      row.appendChild(top);
      exprListEl.appendChild(row);

      if (f._error) syncRowErrorUI(row, f);

      const ed = window.AngolatorSlots.createSlotEditor(slotHost, {
        placeholder: 'es. sin(x)',
        enableKeyboard: true,
        slashCreatesFraction: true,
        onChange: (expr) => {
          f.expr = expr;
          compileAll();
          syncRowErrorUI(row, f);
          saveState();
          draw();
        },
        onEnter: () => addBtn.click()
      });
      ed.setExpression(f.expr || '', true);
      editorsById.set(f.id, ed);

      slotHost.addEventListener('focus', () => {
        activeFuncId = f.id;
        updateKbdTargetLabel();
      });
      slotHost.addEventListener('pointerdown', () => {
        activeFuncId = f.id;
        updateKbdTargetLabel();
      });
    });
  }

  function renderParams(usedSet) {
    const list = Array.from(usedSet).sort();
    if (!list.length) {
      paramsEl.style.display = 'none';
      paramsEl.innerHTML = '';
      if (animatingParam) stopAnim();
      return;
    }
    paramsEl.style.display = 'flex';
    paramsEl.innerHTML = list.map((name) => {
      const val = params[name] ?? 1;
      const isPlaying = animatingParam === name;
      return `<div class="graph-param-row" data-param="${name}">
        <button type="button" class="smallbtn icon-only ${isPlaying ? 'active' : ''}" data-action="anim" title="Anima parametro ${name}">${isPlaying ? '⏸' : '▶'}</button>
        <span class="graph-param-name">${name}</span>
        <input type="range" min="-5" max="5" step="0.1" value="${val}" data-action="slide" />
        <span class="graph-param-val">${formatNum(val, 2)}</span>
      </div>`;
    }).join('');
  }

  function renderPresets() {
    presetsEl.innerHTML = PRESETS.map((p) => `<button type="button" class="preset-chip" data-expr="${p.expr}">${p.label}</button>`).join('');
  }

  function updateEvalResults() {
    const raw = evalXInput.value.trim();
    if (!raw) { evalResultsEl.innerHTML = ''; return; }
    const xVal = parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(xVal)) { evalResultsEl.innerHTML = '<span style="color:var(--danger)">Valore non valido</span>'; return; }
    evalResultsEl.innerHTML = funcs.map((f, idx) => {
      if (!f.visible || !f._fn) return '';
      const y = f._fn(xVal, params);
      return `<span class="badge" style="border-color:${f.color}66; color:${f.color}">${FN_NAMES[idx] || 'f'}(${formatNum(xVal, 2)}) = ${formatNum(y, 4)}</span>`;
    }).join('');
  }

  function stopAnim() {
    animatingParam = null;
    if (animFrame) cancelAnimationFrame(animFrame);
    animFrame = null;
  }

  function stepAnim(ts) {
    if (!animatingParam) return;
    if (!animLastTs) animLastTs = ts;
    const dt = (ts - animLastTs) / 1000;
    animLastTs = ts;
    let v = (params[animatingParam] ?? 0) + animDir * dt * 1.4;
    if (v >= 5) { v = 5; animDir = -1; }
    if (v <= -5) { v = -5; animDir = 1; }
    params[animatingParam] = Number(v.toFixed(2));
    const row = paramsEl.querySelector(`[data-param="${animatingParam}"]`);
    if (row) {
      const r = row.querySelector('input[type="range"]');
      const lbl = row.querySelector('.graph-param-val');
      if (r) r.value = params[animatingParam];
      if (lbl) lbl.textContent = formatNum(params[animatingParam], 2);
    }
    updateEvalResults();
    draw();
    animFrame = requestAnimationFrame(stepAnim);
  }

  /* ==================== EVENTS ==================== */
  exprListEl.addEventListener('input', (e) => {
    const row = e.target.closest('.graph-expr-row');
    if (!row) return;
    const f = funcs.find((item) => item.id === Number(row.dataset.id));
    if (!f) return;
    if (e.target.dataset.action === 'input') {
      f.expr = e.target.value;
      compileAll();
      row.classList.toggle('has-error', !!f._error);
      let errEl = row.querySelector('.graph-expr-error');
      if (f._error) {
        if (!errEl) { errEl = document.createElement('div'); errEl.className = 'graph-expr-error'; row.appendChild(errEl); }
        errEl.textContent = '⚠ ' + f._error;
      } else if (errEl) {
        errEl.remove();
      }
      saveState();
      draw();
    } else if (e.target.dataset.action === 'color') {
      f.color = e.target.value;
      const dot = row.querySelector('.graph-fn-dot');
      if (dot) dot.style.background = f.color;
      updateEvalResults();
      saveState();
      draw();
    }
  });

  exprListEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    const row = e.target.closest('.graph-expr-row');
    if (!btn || !row) return;
    const id = Number(row.dataset.id);
    if (btn.dataset.action === 'toggle') {
      const f = funcs.find((item) => item.id === id);
      if (f) { f.visible = !f.visible; saveState(); renderExprList(); updateEvalResults(); draw(); }
    } else if (btn.dataset.action === 'delete') {
      if (funcs.length <= 1) {
        funcs[0].expr = '';
      } else {
        funcs = funcs.filter((item) => item.id !== id);
      }
      compileAll();
      saveState();
      renderExprList();
      draw();
    }
  });

  addBtn.addEventListener('click', () => {
    const color = pickUnusedColor();
    const nf = { id: nextId++, expr: '', color, visible: true };
    funcs.push(nf);
    activeFuncId = nf.id;
    compileAll();
    saveState();
    renderExprList();
    updateKbdTargetLabel();
    const inputs = exprListEl.querySelectorAll('.graph-expr-input');
    inputs[inputs.length - 1]?.focus();
  });

  presetsEl.addEventListener('click', (e) => {
    const chip = e.target.closest('.preset-chip');
    if (!chip) return;
    const expr = chip.dataset.expr;
    const norm = (s) => (s || '').replace(/\s+/g, '').toLowerCase();
    const existing = funcs.find((f) => norm(f.expr) === norm(expr));
    if (existing) {
      existing.visible = true;
      activeFuncId = existing.id;
      updateKbdTargetLabel();
      renderExprList();
      draw();
      if (typeof showToast === 'function') showToast(`Curva già presente: ${expr}`);
      return;
    }
    const empty = funcs.find((f) => !f.expr.trim());
    if (empty) {
      empty.expr = expr;
      empty.visible = true;
      activeFuncId = empty.id;
    } else {
      const nf = { id: nextId++, expr, color: pickUnusedColor(), visible: true };
      funcs.push(nf);
      activeFuncId = nf.id;
    }
    compileAll();
    saveState();
    renderExprList();
    updateKbdTargetLabel();
    draw();
    if (typeof showToast === 'function') showToast(`Aggiunto: ${expr}`);
  });

  paramsEl.addEventListener('input', (e) => {
    const row = e.target.closest('[data-param]');
    if (!row || e.target.dataset.action !== 'slide') return;
    const name = row.dataset.param;
    params[name] = parseFloat(e.target.value);
    const lbl = row.querySelector('.graph-param-val');
    if (lbl) lbl.textContent = formatNum(params[name], 2);
    saveState();
    updateEvalResults();
    draw();
  });

  paramsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="anim"]');
    const row = e.target.closest('[data-param]');
    if (!btn || !row) return;
    const name = row.dataset.param;
    if (animatingParam === name) {
      stopAnim();
    } else {
      stopAnim();
      animatingParam = name;
      animLastTs = 0;
      animFrame = requestAnimationFrame(stepAnim);
    }
    const used = new Set();
    funcs.forEach((f) => {
      try { compileExpression(f.expr).paramsUsed.forEach((p) => used.add(p)); } catch (err) {}
    });
    renderParams(used);
  });

  evalXInput.addEventListener('input', updateEvalResults);
  themeSel.addEventListener('change', draw);
  piAxisChk.addEventListener('change', draw);
  tangentChk.addEventListener('change', draw);
  keyPtsChk.addEventListener('change', draw);
  traceChk.addEventListener('change', () => {
    canvas.style.cursor = traceChk.checked ? 'crosshair' : 'grab';
    if (!traceChk.checked) {
      hoverInfo = null;
      hudCurve.style.display = 'none';
      hudDeriv.style.display = 'none';
      draw();
    }
  });

  function setZoom(factor, centerPx = cssW / 2, centerPy = cssH / 2) {
    const before = pxToWorld(centerPx, centerPy);
    view.scale = Math.min(800, Math.max(8, view.scale * factor));
    const after = pxToWorld(centerPx, centerPy);
    view.cx += before.x - after.x;
    view.cy += before.y - after.y;
    draw();
  }

  zoomInBtn.addEventListener('click', () => setZoom(1.28));
  zoomOutBtn.addEventListener('click', () => setZoom(1 / 1.28));
  resetViewBtn.addEventListener('click', () => {
    view = { cx: 0, cy: 0, scale: 62 };
    draw();
    if (typeof showToast === 'function') showToast('Vista grafici reimpostata');
  });

  exportBtn.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'angolator_grafico.png';
    a.click();
    if (typeof showToast === 'function') showToast('Grafico esportato in PNG');
  });

  function isFS() {
    return document.fullscreenElement === section || section.classList.contains('is-fullscreen');
  }
  async function toggleFS() {
    if (!isFS()) {
      section.classList.add('is-fullscreen');
      try { if (section.requestFullscreen) await section.requestFullscreen(); } catch (e) {}
    } else {
      section.classList.remove('is-fullscreen');
      try { if (document.fullscreenElement) await document.exitFullscreen(); } catch (e) {}
    }
    fullscreenBtn.textContent = isFS() ? '✕ Esci' : '⛶ Schermo intero';
    setTimeout(fitCanvas, 40);
  }
  fullscreenBtn.addEventListener('click', toggleFS);
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) section.classList.remove('is-fullscreen');
    fullscreenBtn.textContent = isFS() ? '✕ Esci' : '⛶ Schermo intero';
    setTimeout(fitCanvas, 40);
  });

  function updateTrace(px, py) {
    const w = pxToWorld(px, py);
    hudCursor.innerHTML = `x: <strong>${formatNum(w.x, 3)}</strong> · y: <strong>${formatNum(w.y, 3)}</strong>`;

    let bestDist = 42, best = null;
    funcs.forEach((f, idx) => {
      if (!f.visible || !f._fn) return;
      const fy = f._fn(w.x, params);
      if (!Number.isFinite(fy)) return;
      const fp = worldToPx(w.x, fy);
      const d = Math.abs(fp.y - py);
      if (d < bestDist) {
        bestDist = d;
        const h = 1e-4;
        const slope = (f._fn(w.x + h, params) - f._fn(w.x - h, params)) / (2 * h);
        best = { x: w.x, y: fy, fnIdx: idx, slope };
      }
    });

    if (best) {
      hoverInfo = best;
      const nm = FN_NAMES[best.fnIdx] || 'f';
      hudCurve.style.display = 'inline-flex';
      hudCurve.innerHTML = `${nm}(${formatNum(best.x, 2)}) = <strong>${formatNum(best.y, 3)}</strong>`;
      hudDeriv.style.display = tangentChk.checked && Number.isFinite(best.slope) ? 'inline-flex' : 'none';
      hudDeriv.innerHTML = `${nm}'(x) ≈ <strong>${formatNum(best.slope, 3)}</strong>`;
    } else {
      hoverInfo = null;
      hudCurve.style.display = 'none';
      hudDeriv.style.display = 'none';
    }
    draw();
  }

  // Pointer Events (Desktop, Touch, Apple Pencil, Pinch-to-Zoom)
  canvas.addEventListener('pointerdown', (e) => {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);

    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      dragging = false;
      return;
    }

    const r = canvas.getBoundingClientRect();
    if (traceChk.checked) {
      updateTrace(e.clientX - r.left, e.clientY - r.top);
      return;
    }

    dragging = true;
    dragStart = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy };
  });

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;

    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointers.size === 2 && lastPinchDist !== null) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const midX = (pts[0].x + pts[1].x) / 2 - r.left;
      const midY = (pts[0].y + pts[1].y) / 2 - r.top;
      if (lastPinchDist > 10 && dist > 10) {
        setZoom(dist / lastPinchDist, midX, midY);
      }
      lastPinchDist = dist;
      return;
    }

    if (dragging && dragStart && !traceChk.checked) {
      view.cx = dragStart.cx - (e.clientX - dragStart.x) / view.scale;
      view.cy = dragStart.cy + (e.clientY - dragStart.y) / view.scale;
      draw();
    } else {
      updateTrace(px, py);
    }
  });

  const endPointer = (e) => {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = null;
    if (activePointers.size === 0) dragging = false;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', () => {
    if (!dragging && activePointers.size === 0) {
      hoverInfo = null;
      hudCurve.style.display = 'none';
      hudDeriv.style.display = 'none';
      draw();
    }
  });

  canvas.addEventListener('wheel', (e) => {
    // Do NOT hijack normal page scroll! Zoom only with Ctrl/Cmd/Alt or when in fullscreen.
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !isFS()) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    setZoom(e.deltaY < 0 ? 1.14 : 1 / 1.14, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  function fitCanvas() {
    const stage = canvas.parentElement;
    if (!stage) return;
    const nextW = Math.max(280, Math.round(stage.clientWidth));
    const nextH = Math.max(280, Math.round(stage.clientHeight));
    const nextDpr = window.devicePixelRatio || 1;
    if (nextW === cssW && nextH === cssH && nextDpr === dpr && canvas.width > 0 && canvas.height > 0) {
      return;
    }
    cssW = nextW;
    cssH = nextH;
    dpr = nextDpr;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    draw();
  }

  window.addEventListener('resize', fitCanvas);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      requestAnimationFrame(fitCanvas);
    }).observe(canvas.parentElement);
  }

  /* ==================== COLLAPSIBLE MATH KEYBOARD (COMPACT & FUNCTIONAL) ==================== */
  const KBD_TABS = {
    num: [
      { l: '7', ins: '7' }, { l: '8', ins: '8' }, { l: '9', ins: '9' }, { l: '÷', ins: '/', cls: 'op' },
      { l: '<span class="gkey-frac-icon"><span>□</span><span></span><span>□</span></span>', act: 'frac', cls: 'fn', title: 'Frazione a/b' },
      { l: 'x<sup>□</sup>', act: 'pow', cls: 'fn', title: 'Potenza con esponente' },
      { l: '⌫', act: 'back', cls: 'danger', title: 'Cancella' },

      { l: '4', ins: '4' }, { l: '5', ins: '5' }, { l: '6', ins: '6' }, { l: '×', ins: '*', cls: 'op' },
      { l: '√', ins: 'sqrt()', move: -1, cls: 'fn', title: 'Radice quadrata' },
      { l: 'x²', act: 'sq', cls: 'fn', title: 'Al quadrato' },
      { l: '←', act: 'left', cls: 'action', title: 'Cursore sinistra' },

      { l: '1', ins: '1' }, { l: '2', ins: '2' }, { l: '3', ins: '3' }, { l: '−', ins: '-', cls: 'op' },
      { l: '(', ins: '(', cls: 'action' }, { l: ')', ins: ')', cls: 'action' },
      { l: '→', act: 'right', cls: 'action', title: 'Cursore destra' },

      { l: '0', ins: '0' }, { l: '.', ins: '.' }, { l: 'x', ins: 'x', cls: 'var' }, { l: '+', ins: '+', cls: 'op' },
      { l: 'π', ins: 'π', cls: 'var' }, { l: 'e', ins: 'e', cls: 'var' },
      { l: '↵', act: 'new', cls: 'enter', title: 'Nuova funzione' }
    ],
    fn: [
      { l: 'sin', ins: 'sin()', move: -1, cls: 'fn' }, { l: 'cos', ins: 'cos()', move: -1, cls: 'fn' },
      { l: 'tan', ins: 'tan()', move: -1, cls: 'fn' }, { l: 'ln', ins: 'ln()', move: -1, cls: 'fn' },
      { l: 'log', ins: 'log()', move: -1, cls: 'fn' }, { l: 'eˣ', ins: 'exp()', move: -1, cls: 'fn' },

      { l: 'asin', ins: 'asin()', move: -1, cls: 'fn' }, { l: 'acos', ins: 'acos()', move: -1, cls: 'fn' },
      { l: 'atan', ins: 'atan()', move: -1, cls: 'fn' }, { l: '|x|', ins: 'abs()', move: -1, cls: 'fn' },
      { l: '∛', ins: 'cbrt()', move: -1, cls: 'fn' }, { l: 'n!', ins: '!', cls: 'fn' },

      { l: 'a', ins: 'a', cls: 'var' }, { l: 'b', ins: 'b', cls: 'var' },
      { l: 'c', ins: 'c', cls: 'var' }, { l: 'k', ins: 'k', cls: 'var' },
      { l: 'C', act: 'clear', cls: 'danger', title: 'Svuota' }, { l: '⌫', act: 'back', cls: 'danger', title: 'Cancella' }
    ]
  };

  function getActiveEditor() {
    let ed = activeFuncId ? editorsById.get(activeFuncId) : null;
    if (!ed && funcs.length) {
      activeFuncId = funcs[0].id;
      ed = editorsById.get(activeFuncId);
    }
    return ed || null;
  }

  function updateKbdTargetLabel() {
    if (!kbdTargetLabel) return;
    const idx = funcs.findIndex((f) => f.id === activeFuncId);
    const name = FN_NAMES[idx >= 0 ? idx : 0] || 'f';
    kbdTargetLabel.textContent = `${name}(x)`;
  }

  function renderKbdGrid() {
    if (!kbdGrid) return;
    const keys = KBD_TABS[activeKbdTab] || KBD_TABS.num;
    kbdGrid.classList.toggle('is-fn-tab', activeKbdTab === 'fn');
    kbdGrid.innerHTML = keys.map((k, i) => `<button type="button" class="gkey ${k.cls || ''}" data-ki="${i}"${k.title ? ` title="${k.title}"` : ''}>${k.l}</button>`).join('');
  }

  function setKbdOpen(open) {
    if (!kbdWrap || !kbdToggleBtn) return;
    kbdWrap.classList.toggle('is-hidden', !open);
    kbdToggleBtn.classList.toggle('active', open);
    try { localStorage.setItem(KBD_VIS_KEY, open ? '1' : '0'); } catch (e) {}
    if (open) {
      updateKbdTargetLabel();
      renderKbdGrid();
    }
  }

  if (kbdToggleBtn && kbdWrap) {
    let initialOpen = false;
    try { initialOpen = localStorage.getItem(KBD_VIS_KEY) === '1'; } catch (e) {}
    kbdToggleBtn.addEventListener('click', () => setKbdOpen(kbdWrap.classList.contains('is-hidden')));
    kbdCloseBtn?.addEventListener('click', () => setKbdOpen(false));

    kbdWrap.querySelectorAll('.graph-kbd-tab').forEach((tab) => {
      tab.addEventListener('pointerdown', (e) => e.preventDefault());
      tab.addEventListener('click', () => {
        activeKbdTab = tab.dataset.tab;
        kbdWrap.querySelectorAll('.graph-kbd-tab').forEach((t) => t.classList.toggle('active', t === tab));
        renderKbdGrid();
      });
    });

    kbdGrid.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('.gkey');
      if (btn) e.preventDefault();
    });

    kbdGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('.gkey');
      if (!btn) return;
      const key = (KBD_TABS[activeKbdTab] || KBD_TABS.num)[Number(btn.dataset.ki)];
      const ed = getActiveEditor();
      if (!key || !ed) return;

      ed.focus();
      if (key.act === 'frac') ed.insertFraction();
      else if (key.act === 'pow') ed.insertPower();
      else if (key.act === 'sq') ed.insertPower('2');
      else if (key.act === 'back') ed.backspace();
      else if (key.act === 'clear') ed.clear();
      else if (key.act === 'left') ed.moveLeft();
      else if (key.act === 'right') ed.moveRight();
      else if (key.act === 'new') addBtn.click();
      else if (key.ins !== undefined) ed.insertText(key.ins, key.move || 0);
    });

    setKbdOpen(initialOpen);
  }

  // Expose helper for nav / calculator visibility toggle resize
  window.angolatorRefreshGraphs = fitCanvas;

  renderPresets();
  compileAll();
  renderExprList();
  activeFuncId = funcs[0]?.id ?? null;
  updateKbdTargetLabel();
  fitCanvas();
})();
