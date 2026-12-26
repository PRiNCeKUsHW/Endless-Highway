/* Menus, garage, settings and the driving display. Talks to the game through the `on` callbacks. */
(function (root) {
  'use strict';
  const G = root.G, $ = id => document.getElementById(id), num = n => Math.round(n).toLocaleString('en-IN');
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
  const SCREENS = ['s-load', 's-menu', 's-garage', 's-set', 's-pause', 's-over'];

  class UI {
    constructor(on) {
      this.on = on; this.cache = {}; const click = (id, fn) => $(id).addEventListener('click', () => { on.sound('click'); if ($(id).classList.contains('icon')) $(id).blur(); fn(); });   // a focused icon would take the space bar away from nitro
      click('m-play', on.play); click('m-garage', () => on.garage()); click('m-set', () => this.settings('menu')); click('g-back', on.menu); click('b-pause', on.pause); click('b-cam', on.camera);
      click('p-go', on.resume); click('p-again', on.play); click('p-set', () => this.settings('pause')); click('p-menu', on.menu); click('o-again', on.play); click('o-garage', () => on.garage()); click('o-menu', on.menu);
      click('set-done', () => this.closeSettings()); for (const id of ['set-full', 'b-full', 'm-full']) click(id, () => this.fullscreen()); $('set-reset').addEventListener('click', () => this.erase()); $('g-buy').addEventListener('click', () => this.buy());
      const d = document, sync = () => { const on = !!(d.fullscreenElement || d.webkitFullscreenElement); d.body.classList.toggle('full-on', on); for (const id of ['b-full', 'm-full']) $(id).setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); $('set-full').textContent = on ? 'Leave full screen' : 'Full screen'; };
      d.addEventListener('fullscreenchange', sync); d.addEventListener('webkitfullscreenchange', sync); if (!(d.fullscreenEnabled || d.webkitFullscreenEnabled)) d.body.classList.add('no-full');   // iPhones, for one
      this.ticks(); this.showcase = null;
    }
    ticks() { const g = $('g-ticks'), NS = 'http://www.w3.org/2000/svg'; g.textContent = ''; for (let i = 0; i <= 8; i++) { const a = (-216 + i / 8 * 252) * Math.PI / 180, l = document.createElementNS(NS, 'line'), c = Math.cos(a), s = Math.sin(a); for (const [k, v] of [['x1', 110 + c * 102], ['y1', 104 + s * 102], ['x2', 110 + c * (i % 2 ? 106 : 109)], ['y2', 104 + s * (i % 2 ? 106 : 109)]]) l.setAttribute(k, v.toFixed(1)); if (i > 6) l.setAttribute('class', 'red'); g.append(l); } }
    show(id) { for (const s of SCREENS) $(s).hidden = s !== id; this.current = id; if (id === 's-menu') this.menu(); const f = id && { 's-menu': 'm-play', 's-pause': 'p-go', 's-over': 'o-again' }[id]; if (f && !document.body.classList.contains('touch')) setTimeout(() => $(f).focus({ preventScroll: true }), 60); }
    hud(on, touch) { $('hud').hidden = !on; $('touch').hidden = !(on && touch); }
    progress(p, t) { $('l-bar').style.width = Math.round(p * 100) + '%'; $('l-bar').parentElement.setAttribute('aria-valuenow', Math.round(p * 100)); if (t) $('l-text').textContent = t; }
    menu() { const s = G.save; $('m-best').textContent = s.best ? 'Best ' + num(s.best) : 'First run'; $('m-cars').textContent = `${s.owned.length} of ${G.CARS.length} cars`; $('m-q').textContent = num(s.coins) + ' coins'; $('m-hint').hidden = document.body.classList.contains('touch'); }
    set(id, v) { if (this.cache[id] !== v) { this.cache[id] = v; $(id).textContent = v; } }

    drive(v) {
      const mi = G.save.settings.units === 'mi', k = mi ? .621371 : 1; this.set('h-score', num(v.score)); this.set('h-dist', (v.dist / 1000 * k).toFixed(2) + (mi ? ' mi' : ' km')); this.set('h-level', 'Stage ' + v.level); this.set('h-coins', num(v.coins)); this.set('h-speed', String(Math.round(v.kmh * k))); this.set('h-unit', mi ? 'mph' : 'km/h'); this.set('h-gear', v.shift ? '–' : String(v.gear + 1)); for (const k of ['speed', 'unit', 'gear']) this.set('f-' + k, this.cache['h-' + k]);
      const c = this.cache, r = Math.round(v.rpm * 200) / 2, n = Math.round(v.nitro * 100); if (c.r !== r) { c.r = r; const e = $('g-rpm'); e.style.strokeDasharray = r + ' 200'; $('f-rpm').style.width = Math.min(100, r) + '%'; const h = r > 88; if (c.hot !== h) { c.hot = h; e.classList.toggle('hot', h); $('f-rpm').classList.toggle('hot', h); } } if (c.n !== n) { c.n = n; $('g-nos').style.strokeDasharray = n + ' 200'; $('f-nos').style.width = n + '%'; }
      const b = Math.max(0, Math.round(v.health * 100)); if (c.b !== b) { c.b = b; $('h-body').style.width = b + '%'; $('h-body').classList.toggle('low', b < 35); } const x = v.combo > 1 ? '×' + v.combo : ''; if (c.x !== x) { c.x = x; if (x) $('combo').textContent = x; $('combo').classList.toggle('on', !!x); }
    }
    toast(t, c) { const b = $('toasts'), e = el('div', 'toast ' + (c || ''), t); while (b.children.length > 2) b.firstChild.remove(); b.append(e); setTimeout(() => e.remove(), 1250); }
    banner(t) { const b = $('banner'); b.textContent = t; b.classList.add('on'); clearTimeout(this.bt); this.bt = setTimeout(() => b.classList.remove('on'), 2300); }
    clearHud() { this.cache = {}; $('toasts').textContent = ''; $('banner').classList.remove('on'); $('combo').classList.remove('on'); }
    over(r) { $('o-tag').textContent = r.record ? 'New best score' : ''; $('o-title').textContent = r.title; $('o-score').textContent = num(r.score); const l = $('o-list'); l.textContent = ''; const mi = G.save.settings.units === 'mi', k = mi ? .621371 : 1; for (const [a, b] of [['Distance', (r.dist / 1000 * k).toFixed(2) + (mi ? ' mi' : ' km')], ['Top speed', Math.round(r.top * k) + (mi ? ' mph' : ' km/h')], ['Close passes', num(r.near)], ['Best combo', '×' + r.combo], ['Coins earned', '+' + num(r.coins)], ['Best score', num(G.save.best)]]) l.append(el('dt', '', a), el('dd', '', b)); this.show('s-over'); }

    /* ---------- garage ---------- */
    garage(id) { this.showcase = id; this.show('s-garage'); this.drawGarage(''); }
    drawGarage(note) {
      const s = G.save, id = this.showcase, c = G.carById(id), own = s.owned.includes(id), up = s.upgrades[id] || {}, t = G.tune(c, own ? up : {}); $('g-coins').textContent = num(s.coins); $('g-class').textContent = c.cls; $('g-name').textContent = c.name; $('g-blurb').textContent = c.blurb; $('g-note').textContent = note || '';
      const mi = s.settings.units === 'mi', st = $('g-stats'); st.textContent = ''; for (const [n, v, x] of [['Top speed', t.top / 440, Math.round(t.top * (mi ? .621371 : 1)) + (mi ? ' mph' : ' km/h')], ['Power', t.power / 1500, Math.round(t.power * 1.341) + ' hp'], ['Grip', (t.grip - .8) / .9, t.grip.toFixed(2) + ' g'], ['Braking', (t.brake - .7) / 1.2, Math.round(t.brake * 70) + ''], ['Body', t.armor / 3, Math.round(t.armor * 100) + '']]) { const m = el('div', 'meter'), i = el('i'); i.style.width = Math.round(G.sat(v) * 100) + '%'; m.append(i); st.append(el('dt', '', n), m, el('dd', '', x)); }
      const p = $('g-paints'), cur = s.paint[id] || c.color; p.textContent = ''; for (const q of G.PAINTS) { const b = el('button'); b.style.background = q; b.setAttribute('aria-pressed', q === cur); b.setAttribute('aria-label', 'Paint ' + q); b.onclick = () => { this.on.sound('click'); if (own) { s.paint[id] = q; G.storeSave(); } this.on.paint(q); [...p.children].forEach(e => e.setAttribute('aria-pressed', e === b)); }; p.append(b); }
      const b = $('g-buy'); b.disabled = false; if (own) { b.textContent = s.car === id ? 'Drive this car' : 'Choose this car'; } else { b.textContent = 'Buy for ' + num(c.price); b.disabled = s.coins < c.price; if (b.disabled && !note) $('g-note').textContent = num(c.price - s.coins) + ' more coins needed'; }
      const u = $('g-ups'); u.textContent = ''; for (const q of G.UPGRADES) { const l = up[q.id] || 0, cost = G.upgradeCost(c, l), e = el('button', 'up'), pip = el('div', 'pips'); for (let i = 0; i < 5; i++) pip.append(el('i', i < l ? 'on' : '')); e.append(el('b', '', q.name), el('em', '', !own ? '' : l >= 5 ? 'Full' : num(cost)), el('small', '', q.note), pip); e.disabled = !own || l >= 5 || s.coins < cost; e.onclick = () => { s.coins -= cost; s.upgrades[id] = Object.assign({}, up, { [q.id]: l + 1 }); G.storeSave(); this.on.sound('buy'); this.drawGarage(q.name + ' upgraded to level ' + (l + 1)); }; u.append(e); }
      const k = $('g-cars'); if (!k.children.length) for (const q of G.CARS) { const e = el('button'); e.append(el('b', '', q.name), el('small')); e.onclick = () => { this.on.sound('click'); this.showcase = q.id; this.on.preview(q.id); this.drawGarage(''); }; k.append(e); } G.CARS.forEach((q, i) => { const e = k.children[i]; e.setAttribute('aria-pressed', q.id === id); e.lastChild.textContent = s.car === q.id ? 'Your car' : s.owned.includes(q.id) ? 'Owned' : num(q.price) + ' coins'; });
    }
    buy() { const s = G.save, id = this.showcase, c = G.carById(id); if (s.owned.includes(id)) { if (s.car === id) { this.on.sound('click'); this.on.play(); return; } s.car = id; G.storeSave(); this.on.sound('click'); this.drawGarage(c.name + ' is ready to drive'); return; } if (s.coins < c.price) return; s.coins -= c.price; s.owned.push(id); s.car = id; G.storeSave(); this.on.sound('buy'); this.drawGarage(c.name + ' is yours'); }

    /* ---------- settings ---------- */
    settings(from) {
      this.from = from; const S = G.save.settings, box = $('set-opts'); box.textContent = ''; $('set-reset').textContent = 'Erase progress'; this.sure = false; this.q0 = S.quality;
      const seg = (k, name, list, fn) => { const r = el('div', 'opt'), g = el('div', 'seg'); r.append(el('div', 'lab', name), g); g.setAttribute('role', 'group'); g.setAttribute('aria-label', name); for (const [v, t] of list) { const b = el('button', '', t); b.setAttribute('aria-pressed', S[k] === v); b.onclick = () => { S[k] = v; G.storeSave(); this.on.sound('click');[...g.children].forEach(e => e.setAttribute('aria-pressed', e === b)); this.on.setting(k); if (fn) fn(); }; g.append(b); } box.append(r); };
      const sl = (k, name) => { const r = el('div', 'opt'), i = el('input'), l = el('label', '', name); i.type = 'range'; i.min = 0; i.max = 1; i.step = .05; i.value = S[k]; i.id = 'o-' + k; l.htmlFor = i.id; i.oninput = () => { S[k] = +i.value; this.on.setting(k); }; i.onchange = () => G.storeSave(); r.append(l, i); box.append(r); };
      seg('quality', 'Graphics', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]); seg('time', 'Time of day', [['dynamic', 'Changing'], ['sunrise', 'Sunrise'], ['day', 'Day'], ['sunset', 'Sunset'], ['night', 'Night']]); seg('weather', 'Weather', [['dynamic', 'Changing'], ['sunny', 'Sunny'], ['cloudy', 'Cloudy'], ['rain', 'Rain'], ['heavy', 'Heavy rain'], ['fog', 'Fog'], ['thunder', 'Storm']]);
      seg('camera', 'Camera', [[0, 'Chase'], [1, 'Far'], [2, 'Bonnet'], [3, 'Cinematic']]); seg('assist', 'Steering help', [[true, 'On'], [false, 'Off']]); seg('sound', 'Sound', [[true, 'On'], [false, 'Off']]); sl('music', 'Music'); sl('sfx', 'Effects'); seg('units', 'Units', [['km', 'km/h'], ['mi', 'mph']]); this.show('s-set');
    }
    closeSettings() { const c = this.q0 !== G.save.settings.quality; if (c) this.on.quality(this.from); else this.show(this.from === 'pause' ? 's-pause' : 's-menu'); }
    erase() { if (!this.sure) { this.sure = true; $('set-reset').textContent = 'Press again to erase cars, coins and scores'; return; } G.resetSave(); this.sure = false; $('set-reset').textContent = 'Progress erased'; this.on.erased(); }
    fullscreen() { const d = document, e = d.documentElement, on = d.fullscreenElement || d.webkitFullscreenElement, f = on ? d.exitFullscreen || d.webkitExitFullscreen : e.requestFullscreen || e.webkitRequestFullscreen; try { const p = f && f.call(on ? d : e, on ? undefined : { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => { }); } catch (x) { /* not allowed here */ } }
  }
  G.UI = UI; G.$ = $;
})(window);
