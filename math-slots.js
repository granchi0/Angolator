/* ==================== ANGOLATOR MATH SLOTS ENGINE ====================
 * Shared visual fillable-slot editor for Fractions (a/b) and Powers (x^□).
 * Zero contenteditable bugs: deterministic AST + exact caret tracking.
 */
(function (global) {
  function makeFrac(num = [], den = []) {
    return { t: 'frac', num, den };
  }

  function makePow(base = [], exp = []) {
    return { t: 'pow', base, exp };
  }

  function isEmpty(list) {
    return !list || list.length === 0;
  }

  function toExpr(list, opts = {}) {
    let out = '';
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      if (n.t === 'ch') {
        out += n.v;
      } else if (n.t === 'frac') {
        const num = toExpr(n.num, opts);
        const den = toExpr(n.den, opts);
        if (!num || !den) {
          if (opts.strict) throw new Error('Completa la frazione');
          out += `(${num || '0'})/(${den || '1'})`;
        } else {
          out += `((${num})/(${den}))`;
        }
      } else if (n.t === 'pow') {
        const base = toExpr(n.base, opts);
        const exp = toExpr(n.exp, opts);
        if (!base || !exp) {
          if (opts.strict) throw new Error('Completa la potenza');
          out += `((${base || '0'})^(${exp || '1'}))`;
        } else {
          out += `((${base})^(${exp}))`;
        }
      }
    }
    return out;
  }

  function toDisplayText(list) {
    let out = '';
    for (const n of list) {
      if (n.t === 'ch') out += n.v;
      else if (n.t === 'frac') {
        const num = toDisplayText(n.num) || '□';
        const den = toDisplayText(n.den) || '□';
        out += `${num}/${den}`;
      } else if (n.t === 'pow') {
        const base = toDisplayText(n.base) || '□';
        const exp = toDisplayText(n.exp) || '□';
        const supMap = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '−': '⁻', '+': '⁺' };
        if (/^[0-9\-−+]+$/.test(exp)) {
          out += base + exp.split('').map((c) => supMap[c] || c).join('');
        } else {
          out += `${base}^${exp}`;
        }
      }
    }
    return out;
  }

  function hasIncompleteSlot(list) {
    for (const n of list) {
      if (n.t === 'frac') {
        if (!n.num.length || !n.den.length || hasIncompleteSlot(n.num) || hasIncompleteSlot(n.den)) return true;
      } else if (n.t === 'pow') {
        if (!n.base.length || !n.exp.length || hasIncompleteSlot(n.base) || hasIncompleteSlot(n.exp)) return true;
      }
    }
    return false;
  }

  function fromString(str) {
    const root = [];
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      root.push({ t: 'ch', v: s[i] });
    }
    return root;
  }

  // Convert simple expressions like "0.25*x^2 - 1" or "1/x" into visual slot AST
  function parseToSlots(str) {
    const s = String(str || '').trim();
    if (!s) return [];
    let i = 0;

    function parseSequence(stopAtClose) {
      const list = [];
      while (i < s.length) {
        const ch = s[i];
        if (stopAtClose && ch === ')') {
          i++;
          break;
        }
        if (ch === '^') {
          i++;
          // Pop preceding simple atom into base
          const base = popPrecedingAtom(list);
          let exp = [];
          if (s[i] === '(') {
            i++;
            exp = parseSequence(true);
          } else {
            while (i < s.length && /[0-9a-zA-Z.]/.test(s[i])) {
              exp.push({ t: 'ch', v: s[i++] });
            }
          }
          list.push(makePow(base, exp));
          continue;
        }
        if (ch === '/' && list.length > 0) {
          // Only auto-slot compact fractions like 1/x or (a+b)/(c+d)
          const next = s[i + 1];
          if (next && (next === '(' || /[0-9a-zA-Zπe.]/.test(next))) {
            i++;
            const num = popPrecedingAtom(list);
            let den = [];
            if (s[i] === '(') {
              i++;
              den = parseSequence(true);
            } else {
              while (i < s.length && /[0-9a-zA-Zπe.]/.test(s[i])) {
                den.push({ t: 'ch', v: s[i++] });
              }
            }
            list.push(makeFrac(num, den));
            continue;
          }
        }
        if (ch === '(') {
          i++;
          const inner = parseSequence(true);
          if (s[i] === '^' || s[i] === '/') {
            // Keep unwrapped so next iteration can attach it cleanly
            list.push({ t: 'ch', v: '(' }, ...inner, { t: 'ch', v: ')' });
          } else {
            list.push({ t: 'ch', v: '(' }, ...inner, { t: 'ch', v: ')' });
          }
          continue;
        }
        list.push({ t: 'ch', v: ch });
        i++;
      }
      return list;
    }

    function popPrecedingAtom(list) {
      const atom = [];
      if (!list.length) return atom;
      const last = list[list.length - 1];
      if (last.t === 'frac' || last.t === 'pow') {
        return [list.pop()];
      }
      if (last.t === 'ch' && last.v === ')') {
        let depth = 0;
        while (list.length) {
          const item = list.pop();
          atom.unshift(item);
          if (item.t === 'ch' && item.v === ')') depth++;
          else if (item.t === 'ch' && item.v === '(') {
            depth--;
            if (depth === 0) break;
          }
        }
        return atom;
      }
      while (list.length) {
        const cur = list[list.length - 1];
        if (cur.t === 'ch' && /[0-9a-zA-Zπe.]/.test(cur.v)) {
          atom.unshift(list.pop());
        } else {
          break;
        }
      }
      return atom;
    }

    return parseSequence(false);
  }

  // Find parent list & slot info for cursor navigation
  function findParent(root, targetList) {
    if (root === targetList) return null;
    for (let i = 0; i < root.length; i++) {
      const n = root[i];
      if (n.t === 'frac') {
        if (n.num === targetList) return { parent: root, idx: i, slot: 'num', node: n };
        if (n.den === targetList) return { parent: root, idx: i, slot: 'den', node: n };
        const r1 = findParent(n.num, targetList); if (r1) return r1;
        const r2 = findParent(n.den, targetList); if (r2) return r2;
      } else if (n.t === 'pow') {
        if (n.base === targetList) return { parent: root, idx: i, slot: 'base', node: n };
        if (n.exp === targetList) return { parent: root, idx: i, slot: 'exp', node: n };
        const r1 = findParent(n.base, targetList); if (r1) return r1;
        const r2 = findParent(n.exp, targetList); if (r2) return r2;
      }
    }
    return null;
  }

  function createSlotEditor(container, options = {}) {
    const onChange = options.onChange || (() => {});
    const onEnter = options.onEnter || (() => {});
    const placeholder = options.placeholder || '';
    const showCaretWhenBlurred = !!options.showCaretWhenBlurred;

    let root = [];
    let caret = { list: root, index: 0 };
    let isFocused = !!options.autoFocus;

    container.classList.add('ms-editor');
    if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '0');

    function setCaret(list, index) {
      caret = { list, index: Math.max(0, Math.min(list.length, index)) };
    }

    function popAtomBeforeCaret() {
      const list = caret.list;
      const atom = [];
      let idx = caret.index;
      if (idx <= 0) return atom;
      const prev = list[idx - 1];
      if (prev.t === 'frac' || prev.t === 'pow') {
        return list.splice(idx - 1, 1);
      }
      if (prev.t === 'ch' && prev.v === ')') {
        let depth = 0;
        let start = idx - 1;
        while (start >= 0) {
          const item = list[start];
          if (item.t === 'ch' && item.v === ')') depth++;
          else if (item.t === 'ch' && item.v === '(') {
            depth--;
            if (depth === 0) break;
          }
          start--;
        }
        return list.splice(Math.max(0, start), idx - Math.max(0, start));
      }
      let start = idx;
      while (start > 0) {
        const c = list[start - 1];
        if (c.t === 'ch' && /[0-9a-zA-Zπe.]/.test(c.v)) start--;
        else break;
      }
      if (start < idx) {
        return list.splice(start, idx - start);
      }
      return [];
    }

    function renderNodeList(list, slotClass = '') {
      const frag = document.createDocumentFragment();
      const showHere = isFocused || showCaretWhenBlurred;
      const isActiveList = showHere && caret.list === list;

      const makeCaretEl = () => {
        const c = document.createElement('span');
        c.className = 'ms-caret';
        return c;
      };

      const makeSlotBox = (arr, extraClass, emptyLabel) => {
        const box = document.createElement('span');
        box.className = `ms-slot ${extraClass}`;
        if (!arr.length) box.classList.add('is-empty');
        if (showHere && caret.list === arr) box.classList.add('is-active');
        box.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          isFocused = true;
          container.focus({ preventScroll: true });
          setCaret(arr, arr.length);
          render();
        });
        if (!arr.length && !(showHere && caret.list === arr)) {
          const ph = document.createElement('span');
          ph.className = 'ms-box-ph';
          ph.textContent = emptyLabel || '□';
          box.appendChild(ph);
        } else {
          box.appendChild(renderNodeList(arr));
        }
        return box;
      };

      if (isActiveList && caret.index === 0) frag.appendChild(makeCaretEl());

      for (let i = 0; i < list.length; i++) {
        const n = list[i];
        if (n.t === 'ch') {
          const sp = document.createElement('span');
          sp.className = 'ms-ch';
          if ('+-−×÷*=^'.includes(n.v)) sp.classList.add('is-op');
          else if (/[a-zA-Zπ]/.test(n.v)) sp.classList.add('is-var');
          sp.textContent = n.v;
          sp.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            isFocused = true;
            container.focus({ preventScroll: true });
            const r = sp.getBoundingClientRect();
            const after = e.clientX > r.left + r.width / 2;
            setCaret(list, after ? i + 1 : i);
            render();
          });
          frag.appendChild(sp);
        } else if (n.t === 'frac') {
          const wrap = document.createElement('span');
          wrap.className = 'ms-frac';
          wrap.appendChild(makeSlotBox(n.num, 'ms-frac-num', '□'));
          const bar = document.createElement('span');
          bar.className = 'ms-frac-bar';
          wrap.appendChild(bar);
          wrap.appendChild(makeSlotBox(n.den, 'ms-frac-den', '□'));
          frag.appendChild(wrap);
        } else if (n.t === 'pow') {
          const wrap = document.createElement('span');
          wrap.className = 'ms-pow';
          wrap.appendChild(makeSlotBox(n.base, 'ms-pow-base', '□'));
          wrap.appendChild(makeSlotBox(n.exp, 'ms-pow-exp', '□'));
          frag.appendChild(wrap);
        }
        if (isActiveList && caret.index === i + 1) frag.appendChild(makeCaretEl());
      }

      if (slotClass) {
        const el = document.createElement('span');
        el.className = slotClass;
        el.appendChild(frag);
        return el;
      }
      return frag;
    }

    function render() {
      container.innerHTML = '';
      if (!root.length && !(isFocused || showCaretWhenBlurred) && placeholder) {
        const ph = document.createElement('span');
        ph.className = 'ms-placeholder';
        ph.textContent = placeholder;
        container.appendChild(ph);
      } else {
        container.appendChild(renderNodeList(root, 'ms-root'));
      }
      container.classList.toggle('is-focused', isFocused);
      container.scrollLeft = container.scrollWidth;
    }

    function notify() {
      render();
      onChange(api.getExpression(), api);
    }

    function insertText(text, moveCursor = 0) {
      const chars = Array.from(String(text));
      const nodes = chars.map((v) => ({ t: 'ch', v }));
      caret.list.splice(caret.index, 0, ...nodes);
      caret.index += nodes.length + moveCursor;
      caret.index = Math.max(0, Math.min(caret.list.length, caret.index));
      notify();
    }

    function insertFraction() {
      const prevAtom = popAtomBeforeCaret();
      const idx = caret.index - prevAtom.length;
      const node = makeFrac(prevAtom, []);
      caret.list.splice(Math.max(0, idx), 0, node);
      if (prevAtom.length) {
        setCaret(node.den, 0);
      } else {
        setCaret(node.num, 0);
      }
      notify();
    }

    function insertPower(defaultExp = null) {
      const prevAtom = popAtomBeforeCaret();
      const idx = caret.index - prevAtom.length;
      const expNodes = defaultExp ? Array.from(String(defaultExp)).map((v) => ({ t: 'ch', v })) : [];
      const node = makePow(prevAtom, expNodes);
      caret.list.splice(Math.max(0, idx), 0, node);
      if (defaultExp) {
        setCaret(caret.list, Math.max(0, idx) + 1);
      } else if (prevAtom.length) {
        setCaret(node.exp, 0);
      } else {
        setCaret(node.base, 0);
      }
      notify();
    }

    function moveLeft() {
      if (caret.index > 0) {
        const prev = caret.list[caret.index - 1];
        if (prev.t === 'frac') { setCaret(prev.den, prev.den.length); render(); return; }
        if (prev.t === 'pow') { setCaret(prev.exp, prev.exp.length); render(); return; }
        caret.index--;
        render();
        return;
      }
      const p = findParent(root, caret.list);
      if (!p) return;
      if (p.node.t === 'frac' && p.slot === 'den') setCaret(p.node.num, p.node.num.length);
      else if (p.node.t === 'pow' && p.slot === 'exp') setCaret(p.node.base, p.node.base.length);
      else setCaret(p.parent, p.idx);
      render();
    }

    function moveRight() {
      if (caret.index < caret.list.length) {
        const next = caret.list[caret.index];
        if (next.t === 'frac') { setCaret(next.num, 0); render(); return; }
        if (next.t === 'pow') { setCaret(next.base, 0); render(); return; }
        caret.index++;
        render();
        return;
      }
      const p = findParent(root, caret.list);
      if (!p) return;
      if (p.node.t === 'frac' && p.slot === 'num') setCaret(p.node.den, 0);
      else if (p.node.t === 'pow' && p.slot === 'base') setCaret(p.node.exp, 0);
      else setCaret(p.parent, p.idx + 1);
      render();
    }

    function backspace() {
      if (caret.index > 0) {
        const prev = caret.list[caret.index - 1];
        if (prev.t === 'frac') {
          if (!prev.num.length && !prev.den.length) {
            caret.list.splice(caret.index - 1, 1);
            caret.index--;
          } else {
            setCaret(prev.den, prev.den.length);
            render();
            return;
          }
        } else if (prev.t === 'pow') {
          if (!prev.base.length && !prev.exp.length) {
            caret.list.splice(caret.index - 1, 1);
            caret.index--;
          } else {
            setCaret(prev.exp, prev.exp.length);
            render();
            return;
          }
        } else {
          caret.list.splice(caret.index - 1, 1);
          caret.index--;
        }
        notify();
        return;
      }
      const p = findParent(root, caret.list);
      if (!p) return;
      // Unwrap empty fraction/power on backspace
      if (p.node.t === 'frac' && !p.node.num.length && !p.node.den.length) {
        p.parent.splice(p.idx, 1);
        setCaret(p.parent, p.idx);
        notify();
      } else if (p.node.t === 'pow' && !p.node.exp.length) {
        const kept = p.node.base;
        p.parent.splice(p.idx, 1, ...kept);
        setCaret(p.parent, p.idx + kept.length);
        notify();
      } else {
        moveLeft();
      }
    }

    function clear() {
      root = [];
      caret = { list: root, index: 0 };
      notify();
    }

    function setExpression(str, smartSlots = true) {
      root = smartSlots ? parseToSlots(str) : fromString(str);
      caret = { list: root, index: root.length };
      render();
    }

    function negate() {
      if (!root.length) return;
      if (root[0].t === 'ch' && (root[0].v === '−' || root[0].v === '-')) {
        root.shift();
        if (caret.list === root && caret.index > 0) caret.index--;
      } else {
        root.unshift({ t: 'ch', v: '−' });
        if (caret.list === root) caret.index++;
      }
      notify();
    }

    container.addEventListener('pointerdown', (e) => {
      if (e.target === container || e.target.classList.contains('ms-root') || e.target.classList.contains('ms-placeholder')) {
        e.preventDefault();
        isFocused = true;
        container.focus({ preventScroll: true });
        setCaret(root, root.length);
        render();
      }
    });

    container.addEventListener('focus', () => {
      isFocused = true;
      render();
    });

    container.addEventListener('blur', () => {
      isFocused = false;
      render();
    });

    if (options.enableKeyboard) {
      container.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); moveLeft(); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); moveRight(); return; }
        if (e.key === 'Tab') {
          e.preventDefault();
          if (e.shiftKey) moveLeft(); else moveRight();
          return;
        }
        if (e.key === 'Backspace') { e.preventDefault(); backspace(); return; }
        if (e.key === 'Escape') { e.preventDefault(); clear(); return; }
        if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); onEnter(api); return; }
        if (e.key === '^') { e.preventDefault(); insertPower(); return; }
        if (e.key === '/' && options.slashCreatesFraction) { e.preventDefault(); insertFraction(); return; }
        if (e.key.length === 1 && /[0-9a-zA-Z+\-*/().,%!=]/.test(e.key)) {
          e.preventDefault();
          insertText(e.key);
        }
      });
    }

    const api = {
      insertText,
      insertFraction,
      insertPower,
      moveLeft,
      moveRight,
      backspace,
      clear,
      negate,
      setExpression,
      focus: () => { isFocused = true; container.focus({ preventScroll: true }); render(); },
      getExpression: () => toExpr(root),
      getStrictExpression: () => toExpr(root, { strict: true }),
      getDisplayText: () => toDisplayText(root),
      hasIncomplete: () => hasIncompleteSlot(root),
      isEmpty: () => root.length === 0,
      render
    };

    render();
    return api;
  }

  global.AngolatorSlots = { createSlotEditor, toExpr, parseToSlots };
})(window);
