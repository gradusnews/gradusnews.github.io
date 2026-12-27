/* ============================================================
   ГРАДУС — script.js
   Подключение: <script src="/js/script.js" defer></script>
   (имя файла любое — главное, чтобы совпадал src в HTML)
   ============================================================ */

(function () {
    'use strict';

    /* ---------- Утилиты ---------- */

    const $  = (sel, ctx = document) => ctx.querySelector(sel);
    const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /** Добавление правила в первый подключённый стиль-лист */
    function addCssRule(rule) {
        const sheet = document.styleSheets[0];
        if (sheet) {
            try { sheet.insertRule(rule, sheet.cssRules.length); }
            catch (e) { /* устаревший браузер — игнорируем */ }
        }
    }


    /* ============================================================
       1. ТЕМА (светлая / тёмная)
       Хранится в localStorage, по умолчанию — системная.
       ============================================================ */

    const THEME_KEY = 'gradus-theme';

    function getPreferredTheme() {
        const saved = localStorage.getItem(THEME_KEY);
        if (saved === 'light' || saved === 'dark') return saved;
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        const btn = $('.theme-toggle');
        if (btn) {
            btn.setAttribute('aria-label',
                theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
        }
    }

    function initTheme() {
        applyTheme(getPreferredTheme());

        // Если пользователь не делал выбор — следим за системными настройками
        window.matchMedia('(prefers-color-scheme: dark)')
            .addEventListener('change', (e) => {
                if (!localStorage.getItem(THEME_KEY)) applyTheme(e.matches ? 'dark' : 'light');
            });

        // Кнопку-переключатель создаём в шапке, чтобы не менять HTML
        const header = $('.header-top');
        if (!header) return;

        const btn = document.createElement('button');
        btn.className = 'theme-toggle';
        btn.type = 'button';
        btn.innerHTML =
            '<svg class="icon-sun" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
                '<circle cx="12" cy="12" r="5"/>' +
                '<path d="M12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>' +
            '</svg>' +
            '<svg class="icon-moon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
                '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>' +
            '</svg>';

        btn.addEventListener('click', () => {
            const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            localStorage.setItem(THEME_KEY, next);
            applyTheme(next);
        });

        header.appendChild(btn);
    }


    /* ============================================================
       2. ДАТА В ШАПКЕ
       Статичный сайт — подставляем реальную дату на клиенте.
       ============================================================ */

    function initDate() {
        const el = $('.header-date time');
        if (!el) return;

        const now = new Date();
        const formatted = new Intl.DateTimeFormat('ru-RU', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        }).format(now);

        el.textContent = formatted;
        // ISO-строка в локальном времени (для атрибута datetime)
        const offset = now.getTimezoneOffset() * 60000;
        el.setAttribute('datetime', new Date(now - offset).toISOString().slice(0, 10));
    }


    /* ============================================================
       3. БУРГЕР-МЕНЮ
       Открытие/закрытие, Escape, клик мимо меню, клик по ссылке.
       ============================================================ */

    function initNav() {
        const burger = $('.burger');
        const menu = $('.nav-menu');
        if (!burger || !menu) return;

        function setOpen(open) {
            burger.setAttribute('aria-expanded', String(open));
            menu.classList.toggle('is-open', open);
            document.body.classList.toggle('nav-locked', open);
        }

        burger.addEventListener('click', () => {
            setOpen(burger.getAttribute('aria-expanded') !== 'true');
        });

        // Закрытие по Escape
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && menu.classList.contains('is-open')) {
                setOpen(false);
                burger.focus();
            }
        });

        // Клик вне шапки закрывает меню
        document.addEventListener('click', (e) => {
            if (menu.classList.contains('is-open') &&
                !e.target.closest('.main-nav')) {
                setOpen(false);
            }
        });

        // Клик по ссылке меню (в т.ч. якорной) закрывает меню
        menu.addEventListener('click', (e) => {
            if (e.target.closest('a')) setOpen(false);
        });

        // При переходе на десктоп-раскладку сбрасываем состояние
        window.matchMedia('(min-width: 768px)')
            .addEventListener('change', () => setOpen(false));
    }


    /* ============================================================
       4. БЕГУЩАЯ СТРОКА
       Дублируем содержимое для бесшовной прокрутки и подбираем
       скорость под ширину ленты (чем длиннее — тем дольше).
       ============================================================ */

    function initTicker() {
        const ticker = $('.ticker');
        const list = $('.ticker-list');
        if (!ticker || !list) return;

        if (prefersReducedMotion) return; // анимацию уже отключил CSS

        // Оборачиваем список в трек
        const track = document.createElement('div');
        track.className = 'ticker-track';
        list.parentNode.insertBefore(track, list);
        track.appendChild(list);

        // Клон списка — вторая половина ленты
        const clone = list.cloneNode(true);
        clone.setAttribute('aria-hidden', 'true'); // скринридер читает список один раз
        track.appendChild(clone);

        addCssRule(
            '@keyframes ticker-seamless { from { transform: translateX(0); } to { transform: translateX(-50%); } }'
        );
        addCssRule('.ticker-track { display: flex; align-items: center; gap: 3rem; padding-left: 1rem; white-space: nowrap; will-change: transform; }');

        // Скорость: 60 пикселей в секунду, минимум 20 секунд на круг
        const speed = 60;
        const width = list.scrollWidth;
        const duration = Math.max(width / speed, 20);

        track.style.animation = `ticker-seamless ${duration.toFixed(1)}s linear infinite`;

        // Пауза при наведении и при уходе вкладки в фон
        ticker.addEventListener('mouseenter', () => { track.style.animationPlayState = 'paused'; });
        ticker.addEventListener('mouseleave', () => { track.style.animationPlayState = 'running'; });
        document.addEventListener('visibilitychange', () => {
            track.style.animationPlayState = document.hidden ? 'paused' : 'running';
        });
    }


    /* ============================================================
       5. ШАПКА ПРИ СКРОЛЛЕ
       Прячем шапку с тикером при прокрутке вниз,
       показываем при прокрутке вверх. + кнопка «Наверх».
       ============================================================ */

    function initScroll() {
        const header = $('.site-header');
        if (!header) return;

        let lastY = window.scrollY;
        let ticking = false;

        function onScroll() {
            const y = window.scrollY;

            header.classList.toggle('is-scrolled', y > 10);
            header.classList.toggle('is-hidden',
                y > 300 && y > lastY && !document.body.classList.contains('nav-locked'));

            lastY = y;
            ticking = false;
        }

        window.addEventListener('scroll', () => {
            if (!ticking) {
                window.requestAnimationFrame(onScroll);
                ticking = true;
            }
        }, { passive: true });

        // Кнопка «Наверх»
        const toTop = document.createElement('button');
        toTop.className = 'to-top';
        toTop.type = 'button';
        toTop.setAttribute('aria-label', 'Наверх');
        toTop.innerHTML =
            '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">' +
                '<path d="M12 19V5M5 12l7-7 7 7"/>' +
            '</svg>';
        document.body.appendChild(toTop);

        toTop.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
        });

        const toggleToTop = () => {
            toTop.classList.toggle('is-visible', window.scrollY > 600);
        };
        window.addEventListener('scroll', toggleToTop, { passive: true });
        toggleToTop();
    }


    /* ============================================================
       6. ПОЯВЛЕНИЕ КАРТОЧЕК ПРИ ПРОКРУТКЕ
       Мягкое проявление секций, без анимации при reduced-motion.
       ============================================================ */

    function initReveal() {
        if (prefersReducedMotion || !('IntersectionObserver' in window)) return;

        addCssRule('.reveal { opacity: 0; transform: translateY(14px); transition: opacity .5s ease, transform .5s ease; }');
        addCssRule('.reveal.is-shown { opacity: 1; transform: none; }');

        const targets = $$('.news-card, .widget, .section-title');
        targets.forEach((el, i) => {
            el.classList.add('reveal');
            el.style.transitionDelay = `${Math.min(i % 4, 3) * 60}ms`;
        });

        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-shown');
                    io.unobserve(entry.target);
                }
            });
        }, { rootMargin: '0px 0px -40px 0px', threshold: 0.05 });

        targets.forEach((el) => io.observe(el));
    }


    /* ============================================================
       7. ФОРМА ПОДПИСКИ
       Фронтенд-валидация + локальное подтверждение.
       Точка интеграции: замените saveSubscriber на fetch()
       к вашему бэкенду или сервису рассылки.
       ============================================================ */

    function saveSubscriber(email) {
        // Заглушка для статичного сайта: дублируем в localStorage.
        // Для боевого режима замените на:
        //   fetch('/api/subscribe', { method: 'POST', body: JSON.stringify({ email }) })
        const key = 'gradus-subscribers';
        try {
            const list = JSON.parse(localStorage.getItem(key) || '[]');
            if (!list.includes(email)) list.push(email);
            localStorage.setItem(key, JSON.stringify(list));
        } catch (e) { /* приватный режим браузера — просто пропускаем */ }
        return Promise.resolve();
    }

    function initSubscribe() {
        const form = $('.subscribe-form');
        if (!form) return;

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const input = form.querySelector('input[type="email"]');
            const email = (input.value || '').trim();

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
                input.setAttribute('aria-invalid', 'true');
                input.focus();
                return;
            }
            input.removeAttribute('aria-invalid');

            saveSubscriber(email).then(() => {
                form.innerHTML =
                    '<p class="subscribe-success" role="status">Готово! Сводки будут приходить на ' +
                    email.replace(/[<>&]/g, '') + '</p>';
            });
        });
    }


    /* ============================================================
       8. ПОИСК — лёгкая защита от пустого запроса
       ============================================================ */

    function initSearch() {
        const form = $('.search-form');
        if (!form) return;

        form.addEventListener('submit', (e) => {
            const q = form.querySelector('input[type="search"]');
            if (!q.value.trim()) {
                e.preventDefault();
                q.focus();
            }
        });
    }

/* ============================================================
   9. КНОПКА «ВСЕ НОВОСТИ» — подгрузка партий на главной
   ============================================================ */

// Демо-данные. Потом сюда добавишь реальные новости.
// timeText — как показывать, datetime — для атрибута time.
const MORE_NEWS = [
    { href: '/news/demo-9/',  title: 'Демо-заголовок девятой новости',   excerpt: 'Короткий анонс новости в ленте — до двух строк.', timeText: '26 декабря, 19:40', datetime: '2026-12-26T19:40:00+03:00', category: 'ЧП' },
    { href: '/news/demo-10/', title: 'Демо-заголовок десятой новости',   excerpt: 'Короткий анонс новости в ленты — до двух строк.', timeText: '26 декабря, 18:05', datetime: '2026-12-26T18:05:00+03:00', category: 'Криминал' },
    { href: '/news/demo-11/', title: 'Демо-заголовок одиннадцатой новости', excerpt: 'Короткий анонс новости в ленте — до двух строк.', timeText: '26 декабря, 16:30', datetime: '2026-12-26T16:30:00+03:00', category: 'ДТП' },
    { href: '/news/demo-12/', title: 'Демо-заголовок двенадцатой новости', excerpt: 'Короткий анонс новости в ленте — до двух строк.', timeText: '26 декабря, 14:15', datetime: '2026-12-26T14:15:00+03:00', category: 'Пожары' }
];

const BATCH_SIZE = 4; // сколько карточек добавлять за один клик

function renderNewsCard(news) {
    const card = document.createElement('article');
    card.className = 'news-card news-card--row';
    card.innerHTML =
        '<a href="' + news.href + '" class="news-card__link">' +
            '<div class="news-card__body">' +
                '<h3 class="news-card__title">' + news.title + '</h3>' +
                '<p class="news-card__excerpt">' + news.excerpt + '</p>' +
                '<footer class="news-card__meta">' +
                    '<time datetime="' + news.datetime + '">' + news.timeText + '</time>' +
                    '<span class="news-card__category">' + news.category + '</span>' +
                '</footer>' +
            '</div>' +
        '</a>';
    return card;
}

function initLoadMore() {
    const btn = $('#load-more');
    const feed = $('.section-feed');
    if (!btn || !feed) return;

    let cursor = 0;

    btn.addEventListener('click', () => {
        const batch = MORE_NEWS.slice(cursor, cursor + BATCH_SIZE);
        batch.forEach((news) => {
            const card = renderNewsCard(news);
            card.classList.add('reveal', 'is-shown'); // без анимации ожидания
            feed.insertBefore(card, btn);
        });
        cursor += batch.length;

        if (cursor >= MORE_NEWS.length) {
            btn.textContent = 'Больше новостей нет';
            btn.disabled = true;
        }
    });
}

    /* ============================================================
       Запуск
       ============================================================ */

    function init() {
        initTheme();
        initDate();
        initNav();
        initTicker();
        initScroll();
        initReveal();
        initSubscribe();
        initSearch();
        initLoadMore();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
