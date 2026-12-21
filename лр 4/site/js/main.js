/* «Ложка» – интерактив сайта (ЛР4). Без библиотек. */
(function () {
  'use strict';

  var root = document.documentElement;
  root.classList.add('js');

  /* ---------- localStorage без падений (приватный режим, квоты) ---------- */
  var store = {
    get: function (k, def) {
      try { var v = localStorage.getItem(k); return v === null ? def : JSON.parse(v); }
      catch (e) { return def; }
    },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ---------- Вспомогательные функции ---------- */
  function debounce(fn, ms) {
    var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); };
  }
  function throttle(fn, ms) {
    var last = 0, t;
    return function () {
      var now = Date.now(), a = arguments;
      if (now - last >= ms) { last = now; fn.apply(null, a); }
      else { clearTimeout(t); t = setTimeout(function () { last = Date.now(); fn.apply(null, a); }, ms - (now - last)); }
    };
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }
  function breakpoint(w) { return w >= 1024 ? 'десктоп' : (w >= 768 ? 'планшет' : 'мобильный'); }

  /* ---------- Уведомления (toast) ---------- */
  var toastBox = el('div', 'toasts');
  toastBox.setAttribute('role', 'status');
  toastBox.setAttribute('aria-live', 'polite');
  document.body.appendChild(toastBox);

  function toast(text, type) {
    var t = el('div', 'toast' + (type ? ' ' + type : ''), text);
    toastBox.appendChild(t);
    while (toastBox.children.length > 3) toastBox.removeChild(toastBox.firstChild);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 3200);
  }

  /* ---------- Счётчик событий ---------- */
  var LABELS = {
    click: 'Клики', cart: 'Добавлено в корзину', like: 'Лайки', theme: 'Смена темы',
    menu: 'Открытия меню', scroll: 'Прокрутки', resize: 'Изменения окна', tab: 'Возвраты на вкладку'
  };
  var stats = store.get('lozhka-stats', null) || { counts: {}, log: [] };
  Object.keys(LABELS).forEach(function (k) { if (typeof stats.counts[k] !== 'number') stats.counts[k] = 0; });
  var saveStats = debounce(function () { store.set('lozhka-stats', stats); }, 400);

  function total() {
    return Object.keys(stats.counts).reduce(function (s, k) { return s + stats.counts[k]; }, 0);
  }

  function track(type, note, noLog) {
    stats.counts[type] = (stats.counts[type] || 0) + 1;
    if (noLog) { saveStats(); scheduleRender(); return; }
    var d = new Date();
    stats.log.unshift({ t: d.toTimeString().slice(0, 8), text: LABELS[type] + (note ? ': ' + note : '') });
    if (stats.log.length > 8) stats.log.length = 8;
    saveStats();
    scheduleRender();
  }

  /* Панель активности создаётся скриптом – без JS её нет и она не мешает */
  var actBtn = el('button', 'activity-btn');
  actBtn.type = 'button';
  actBtn.setAttribute('aria-expanded', 'false');
  actBtn.setAttribute('aria-controls', 'activity');
  actBtn.appendChild(el('span', '', 'Активность'));
  var actTotal = el('b', '', '0');
  actBtn.appendChild(actTotal);

  var panel = el('section', 'activity');
  panel.id = 'activity';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Статистика активности');
  panel.appendChild(el('h2', '', 'Ваша активность'));
  var bpLine = el('p', 'bp');
  panel.appendChild(bpLine);
  var dl = el('dl');
  panel.appendChild(dl);
  panel.appendChild(el('h3', '', 'Последние события'));
  var logList = el('ol');
  panel.appendChild(logList);
  var resetBtn = el('button', 'icon-btn reset', 'Сбросить счётчики');
  resetBtn.type = 'button';
  panel.appendChild(resetBtn);
  document.body.appendChild(panel);
  document.body.appendChild(actBtn);

  var renderQueued = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(function () { renderQueued = false; render(); });
  }
  function render() {
    actTotal.textContent = String(total());
    if (panel.hidden) return;
    var w = window.innerWidth;
    bpLine.textContent = 'Ширина окна: ' + w + ' px – ' + breakpoint(w);
    dl.textContent = '';
    Object.keys(LABELS).forEach(function (k) {
      dl.appendChild(el('dt', '', LABELS[k]));
      dl.appendChild(el('dd', '', String(stats.counts[k])));
    });
    logList.textContent = '';
    if (!stats.log.length) logList.appendChild(el('li', '', 'Пока ничего не произошло'));
    stats.log.forEach(function (e) {
      var li = el('li');
      li.appendChild(el('time', '', e.t));
      li.appendChild(document.createTextNode(e.text));
      logList.appendChild(li);
    });
  }
  actBtn.addEventListener('click', function () {
    panel.hidden = !panel.hidden;
    actBtn.setAttribute('aria-expanded', String(!panel.hidden));
    render();
  });
  resetBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    Object.keys(stats.counts).forEach(function (k) { stats.counts[k] = 0; });
    stats.log = [];
    store.set('lozhka-stats', stats);
    render();
    toast('Счётчики сброшены');
  });

  /* ---------- Все клики – одним делегированным обработчиком ---------- */
  var clickTimes = [], lastClickWarn = 0;
  document.addEventListener('click', function (e) {
    var now = Date.now();
    var target = e.target.closest('a, button');
    /* в журнал попадают только переходы по ссылкам: у кнопок есть свои события,
       а клики по пустому месту только считаются */
    if (target && target.tagName === 'A') {
      track('click', 'ссылка «' + target.textContent.trim().replace(/\s+/g, ' ').slice(0, 24) + '»');
    } else {
      track('click', '', true);
    }

    clickTimes.push(now);
    while (clickTimes.length && now - clickTimes[0] > 3000) clickTimes.shift();
    if (clickTimes.length >= 10 && now - lastClickWarn > 5000) {
      lastClickWarn = now;
      toast('Высокая активность: ' + clickTimes.length + ' кликов за 3 секунды', 'warn');
    }
  });

  /* ---------- Тема день/ночь ---------- */
  var themeBtn = document.getElementById('theme-toggle');
  function applyTheme(mode) {
    var dark = mode === 'dark';
    root.classList.toggle('theme-dark', dark);
    if (themeBtn) {
      themeBtn.setAttribute('aria-pressed', String(dark));
      themeBtn.textContent = dark ? '☀' : '☾';
      themeBtn.setAttribute('aria-label', dark ? 'Включить дневную тему' : 'Включить ночную тему');
    }
  }
  applyTheme(root.classList.contains('theme-dark') ? 'dark' : 'light');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = root.classList.contains('theme-dark') ? 'light' : 'dark';
      applyTheme(next);
      store.set('lozhka-theme', next);
      track('theme', next === 'dark' ? 'ночь' : 'день');
    });
  }
  /* если пользователь сам не выбирал – следуем за системой */
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onSys = function (ev) { if (!store.get('lozhka-theme', null)) applyTheme(ev.matches ? 'dark' : 'light'); };
    if (mq.addEventListener) mq.addEventListener('change', onSys);
  }

  /* ---------- Мобильное меню ---------- */
  var nav = document.getElementById('site-nav');
  var navBtn = document.getElementById('nav-toggle');
  function setMenu(open) {
    if (!nav || !navBtn) return;
    nav.classList.toggle('is-open', open);
    navBtn.setAttribute('aria-expanded', String(open));
    navBtn.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    navBtn.textContent = open ? '✕' : '☰';
  }
  if (nav && navBtn) {
    navBtn.addEventListener('click', function () {
      var open = !nav.classList.contains('is-open');
      setMenu(open);
      if (open) track('menu');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (nav.classList.contains('is-open')) { setMenu(false); navBtn.focus(); }
        if (!panel.hidden) { panel.hidden = true; actBtn.setAttribute('aria-expanded', 'false'); }
      }
    });
  }

  /* ---------- Корзина ---------- */
  var cart = store.get('lozhka-cart', null) || { items: 0, sum: 0 };
  var cartCount = document.getElementById('cart-count');
  var cartBtn = document.getElementById('cart-btn');
  function renderCart(bump) {
    if (!cartCount) return;
    cartCount.textContent = String(cart.items);
    if (cartBtn) cartBtn.setAttribute('aria-label', 'Корзина, блюд: ' + cart.items);
    if (bump) {
      cartCount.classList.remove('bump');
      void cartCount.offsetWidth;  // перезапуск анимации
      cartCount.classList.add('bump');
    }
  }
  renderCart(false);
  if (cartBtn) {
    cartBtn.addEventListener('click', function () {
      if (!cart.items) { toast('Корзина пока пуста'); return; }
      toast('В корзине ' + cart.items + ' ' + plural(cart.items, 'блюдо', 'блюда', 'блюд') + ' на ' + cart.sum + ' ₽' +
        (cart.sum >= 1000 ? ' – доставка бесплатная' : ' – до бесплатной доставки ' + (1000 - cart.sum) + ' ₽'));
    });
  }

  /* защита от случайных повторных нажатий «В корзину» */
  var addTimes = {};
  document.querySelectorAll('.product').forEach(function (card) {
    var btn = card.querySelector('.btn');
    if (!btn) return;
    var title = card.querySelector('h3').textContent.trim();
    var price = parseInt(card.querySelector('.price').textContent.replace(/\D/g, ''), 10) || 0;
    btn.addEventListener('click', function () {
      var now = Date.now();
      var list = (addTimes[title] = (addTimes[title] || []).filter(function (t) { return now - t < 2000; }));
      list.push(now);
      if (list.length > 3) {
        btn.disabled = true;
        toast('Похоже на случайные повторные нажатия. «' + title + '» уже в корзине – кнопка снова заработает через 2 секунды', 'warn');
        setTimeout(function () { btn.disabled = false; addTimes[title] = []; }, 2000);
        return;
      }
      cart.items += 1;
      cart.sum += price;
      store.set('lozhka-cart', cart);
      renderCart(true);
      track('cart', title);
      toast('«' + title + '» – в корзине. Всего: ' + cart.items + ' ' + plural(cart.items, 'блюдо', 'блюда', 'блюд') + ', ' + cart.sum + ' ₽');
    });
  });

  /* ---------- Лайки с защитой от «спама» ---------- */
  var likes = store.get('lozhka-likes', {});
  var likeBtns = Array.prototype.slice.call(document.querySelectorAll('.like'));
  var likeTimes = [];
  function renderLike(b) {
    var n = likes[b.dataset.id] || 0;
    b.querySelector('.like-n').textContent = String(n);
    b.setAttribute('aria-pressed', String(n > 0));
    b.setAttribute('aria-label', 'Нравится: ' + n);
  }
  likeBtns.forEach(function (b) {
    renderLike(b);
    b.addEventListener('click', function () {
      var now = Date.now();
      likeTimes.push(now);
      while (likeTimes.length && now - likeTimes[0] > 4000) likeTimes.shift();
      if (likeTimes.length > 6) {
        likeTimes = [];
        likeBtns.forEach(function (x) { x.disabled = true; });
        toast('Слишком много лайков подряд – лайки на паузе 3 секунды', 'warn');
        setTimeout(function () { likeBtns.forEach(function (x) { x.disabled = false; }); }, 3000);
        return;
      }
      var id = b.dataset.id;
      likes[id] = (likes[id] || 0) + 1;
      store.set('lozhka-likes', likes);
      renderLike(b);
      var card = b.closest('.product');
      track('like', (card ? card.querySelector('h3') : document.querySelector('h1')).textContent.trim());
      if (likes[id] === 10) toast('10 лайков! Похоже, это ваше любимое блюдо 🍕');
    });
  });

  /* ---------- Прокрутка, размер окна, вкладка ---------- */
  var toTop = el('button', 'to-top', '↑');
  toTop.type = 'button';
  toTop.setAttribute('aria-label', 'Наверх');
  document.body.appendChild(toTop);
  toTop.addEventListener('click', function () {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  });

  var scrolling = false;
  var endScroll = debounce(function () { scrolling = false; }, 300);
  window.addEventListener('scroll', throttle(function () {
    toTop.classList.toggle('is-visible', window.scrollY > 400);
    if (!scrolling) { scrolling = true; track('scroll'); }  // одна прокрутка = одно событие
    endScroll();
  }, 150), { passive: true });

  window.addEventListener('resize', debounce(function () {
    var w = window.innerWidth;
    if (w >= 768) setMenu(false);
    track('resize', w + ' px, ' + breakpoint(w));
  }, 250), { passive: true });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') track('tab');
  });

  render();
})();
