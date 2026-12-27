/* ============================================================
   ГРАДУС — admin.js
   Логика админ-панели: база статей, генерация индекса
   и статей (со вшитыми стилями и скриптами), бегущая строка,
   черновики, экспорт/импорт.
   Подключение: <script src="js/admin.js" defer></script>
   ============================================================ */

(function () {
    'use strict';

    /* ============================================================
       УТИЛИТЫ
       ============================================================ */

    const $  = (sel, ctx = document) => ctx.querySelector(sel);
    const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

    const LS_ARTICLES = 'gradus-articles';
    const LS_TICKER   = 'gradus-ticker';

    /** Экранирование HTML-текста */
    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
function cleanArticleHtml(raw) {
    let s = String(raw || '').replace(/\r/g, '');
    s = s.replace(/<br\s*\/?>/gi, '\n');
    s = s.replace(/<\/(?:div|p|h[1-6]|li)>/gi, '\n');
    s = s.replace(/<[^>]*>/g, '');
    const ta = document.createElement('textarea');
    ta.innerHTML = s;
    s = ta.value;
    return s.split('\n')
        .map(p => p.trim())
        .filter(Boolean)
        .map(p => '<p>' + esc(p) + '</p>')
        .join('\n');
}

    function uid() {
        return 'art-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
    }

    function nowIso() {
        return new Date().toISOString();
    }

    /** ISO 8601 с часовым поясом +03:00 (Москва/Донецк) */
    function isoWithTz(date) {
        if (!date) return null;
        const d = new Date(date);
        if (isNaN(d)) return null;
        const pad = n => String(n).padStart(2, '0');
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
               'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':00+03:00';
    }

    /** Человекочитаемая дата: «27 декабря, 09:30» */
    function fmtRu(date) {
        const d = new Date(date);
        if (isNaN(d)) return '';
        const months = ['января','февраля','марта','апреля','мая','июня',
                        'июля','августа','сентября','октября','ноября','декабря'];
        const pad = n => String(n).padStart(2, '0');
        const sameDay = new Date().toDateString() === d.toDateString();
        const time = pad(d.getHours()) + ':' + pad(d.getMinutes());
        return sameDay ? time : d.getDate() + ' ' + months[d.getMonth()] + ', ' + time;
    }

    /** Slug из заголовка: транслитерация + дефисы */
    const TRANSLIT = {
        'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'e','ж':'zh','з':'z','и':'i',
        'й':'y','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t',
        'у':'u','ф':'f','х':'h','ц':'c','ч':'ch','ш':'sh','щ':'sch','ъ':'','ы':'y','ь':'',
        'э':'e','ю':'yu','я':'ya'
    };

    function makeSlug(text) {
        return String(text || '').toLowerCase()
            .split('')
            .map(ch => TRANSLIT[ch] !== undefined ? TRANSLIT[ch] : ch)
            .join('')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 80) || 'news-' + Date.now().toString(36);
    }

    /** Категории: value → подпись и путь */
    const CATEGORIES = {
        chp:       { label: 'ЧП',         path: '/category/chp/' },
        kriminal:  { label: 'Криминал',   path: '/category/kriminal/' },
        dtp:       { label: 'ДТП',        path: '/category/dtp/' },
        pozhary:   { label: 'Пожары',     path: '/category/pozhary/' },
        katastrofy:{ label: 'Катастрофы', path: '/category/katastrofy/' }
    };

    const SITE_URL = 'https://gradusnews.github.io';

    /* ============================================================
       ВШИВАНИЕ СТИЛЕЙ И СКРИПТОВ САЙТА В ГЕНЕРИРУЕМЫЙ КОД
       При открытии админки подгружаем css/style.css и js/main.js
       через fetch (работает на сервере). Если админка открыта
       как file:// (Quick Editor и т. п.) — fetch заблокирован,
       тогда файлы грузятся вручную кнопками во вкладке «Индекс».
       Кэш хранится в localStorage.
       ============================================================ */

    let SITE_CSS = localStorage.getItem('gradus-css-cache') || '';
    let SITE_JS  = localStorage.getItem('gradus-js-cache')  || '';

    async function loadAssets() {
        try {
            const resp = await fetch('css/style.css');
            if (resp.ok) {
                const css = await resp.text();
                if (css.includes('{')) {
                    SITE_CSS = css;
                    localStorage.setItem('gradus-css-cache', css);
                }
            }
        } catch (e) { /* file:// — fetch заблокирован, работаем с кэшем */ }

        try {
            const resp = await fetch('js/main.js');
            if (resp.ok) {
                const js = await resp.text();
                if (js.trim().length > 100) {
                    SITE_JS = js;
                    localStorage.setItem('gradus-js-cache', js);
                }
            }
        } catch (e) { /* file:// — работаем с кэшем */ }
    }

    /** <style> вместо <link>, если кэш есть; иначе внешняя ссылка */
    function cssTag() {
        return SITE_CSS
            ? '<style>\n' + SITE_CSS + '\n</style>'
            : '<link rel="stylesheet" href="/css/style.css">';
    }

    /** <script> вместо src, с экранированием закрывающего тега */
    function jsTag() {
        return SITE_JS
            ? '<script>\n' + SITE_JS.replace(/<\/script/gi, '<\\/script') + '\n<\/script>'
            : '<script src="/js/main.js" defer><\/script>';
    }

    /* ============================================================
       РУЧНАЯ ЗАГРУЗКА ФАЙЛОВ (для file:// на Android)
       Достаточно одного раза — кэш живёт в localStorage.
       Повторять после правок style.css / main.js.
       ============================================================ */

    function initAssetLoader() {
        const cssInput = $('#load-css-file');
        const jsInput  = $('#load-js-file');
        const status   = $('#assets-status');

        function refreshStatus() {
            if (!status) return;
            status.textContent =
                'Стили: ' + (SITE_CSS ? 'загружены' : 'не загружены') +
                ' · Скрипт: ' + (SITE_JS ? 'загружен' : 'не загружен');
        }

        function readFile(input, key, apply) {
            if (!input) return;
            input.addEventListener('change', () => {
                const file = input.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                    const text = String(reader.result || '');
                    if (!text.trim()) { flash('Файл пустой', true); return; }
                    localStorage.setItem(key, text);
                    apply(text);
                    refreshStatus();
                    flash('Загружено: ' + file.name);
                };
                reader.readAsText(file, 'utf-8');
                input.value = '';
            });
        }

        readFile(cssInput, 'gradus-css-cache', t => { SITE_CSS = t; });
        readFile(jsInput,  'gradus-js-cache',  t => { SITE_JS = t; });
        refreshStatus();
    }

    /* ============================================================
       Скачивание и копирование
       ============================================================ */

    function download(name, content, mime) {
        const blob = new Blob([content], { type: (mime || 'text/plain') + ';charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            URL.revokeObjectURL(a.href);
            a.remove();
        }, 100);
    }

    function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text);
        }
        return new Promise((resolve, reject) => {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;left:-9999px';
            document.body.appendChild(ta);
            ta.select();
            try {
                document.execCommand('copy');
                resolve();
            } catch (e) {
                reject(e);
            } finally {
                ta.remove();
            }
        });
    }

    /** Короткое сообщение о результате */
    function flash(msg, isError) {
        let el = $('#flash-msg');
        if (!el) {
            el = document.createElement('div');
            el.id = 'flash-msg';
            el.setAttribute('role', 'status');
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.classList.toggle('is-error', !!isError);
        el.classList.add('is-visible');
        clearTimeout(flash._t);
        flash._t = setTimeout(() => el.classList.remove('is-visible'), 3000);
    }


    /* ============================================================
       ВКЛАДКИ
       ============================================================ */

    function initTabs() {
        $$('.admin-tab').forEach(btn => {
            btn.addEventListener('click', () => {
                $$('.admin-tab').forEach(b => b.classList.remove('is-active'));
                $$('.admin-tabpanel').forEach(p => { p.classList.remove('is-active'); p.hidden = true; });
                btn.classList.add('is-active');
                const panel = $('#tab-' + btn.dataset.tab);
                if (panel) {
                    panel.hidden = false;
                    panel.classList.add('is-active');
                }
                localStorage.setItem('gradus-admin-tab', btn.dataset.tab);
            });
        });
        const saved = localStorage.getItem('gradus-admin-tab');
        if (saved) {
            const btn = $(`.admin-tab[data-tab="${saved}"]`);
            if (btn) btn.click();
        }
    }


    /* ============================================================
       БАЗА ДАННЫХ (localStorage)
       Формат статьи:
       { id, slug, category, title, description, excerpt, image,
         html, urgent, date (ISO), draft (bool), created, modified }
       ============================================================ */

    function loadDb() {
        try {
            const arr = JSON.parse(localStorage.getItem(LS_ARTICLES) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }

    function saveDb(list) {
        localStorage.setItem(LS_ARTICLES, JSON.stringify(list));
    }

    function loadTicker() {
        try {
            const arr = JSON.parse(localStorage.getItem(LS_TICKER) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }

    function saveTicker(list) {
        localStorage.setItem(LS_TICKER, JSON.stringify(list));
    }

    let db = loadDb();

    /** Публикуемые статьи, отсортированные по дате (свежие сверху) */
    function published() {
        return db
            .filter(a => !a.draft)
            .sort((a, b) => new Date(b.date) - new Date(a.date));
    }

    function drafts() {
        return db.filter(a => a.draft);
    }


    /* ============================================================
       РЕДАКТОР СТАТЬИ: панель форматирования
       ============================================================ */

    function initToolbar() {
        const editor = $('#article-editor');
        if (!editor) return;

        $$('.editor-toolbar button[data-cmd]').forEach(btn => {
            btn.addEventListener('mousedown', e => e.preventDefault()); // чтобы не терять выделение

            btn.addEventListener('click', () => {
                const cmd = btn.dataset.cmd;
                editor.focus();

                if (cmd === 'createLink') {
                    const url = prompt('Адрес ссылки (https://… или /news/…):', 'https://');
                    if (url && url !== 'https://') document.execCommand('createLink', false, url);
                    return;
                }

                if (cmd === 'insertImage') {
                    const src = prompt('Путь к фото (например img/foto.webp):', 'img/');
                    if (src && src !== 'img/') {
                        document.execCommand('insertImage', false, src.trim());
                        // Атрибуты для адаптивности и SEO
                        const img = $('img[src="' + src.trim() + '"]', editor);
                        if (img) {
                            img.setAttribute('alt', '');
                            img.setAttribute('loading', 'lazy');
                        }
                    }
                    return;
                }

                document.execCommand(cmd, false, btn.dataset.value || null);
            });
        });
    }


    /* ============================================================
       РЕДАКТОР СТАТЬИ: счётчики, slug, форма
       ============================================================ */

    function initCounters() {
        const bind = (inputId, counterId, max) => {
            const input = $(inputId), counter = $(counterId);
            if (!input || !counter) return;
            input.addEventListener('input', () => {
                counter.textContent = Math.min(input.value.length, max);
            });
        };
        bind('#art-title', '#title-counter', 200);
        bind('#art-description', '#desc-counter', 250);
        bind('#art-excerpt', '#excerpt-counter', 300);

        const title = $('#art-title'), slug = $('#art-slug');
        if (title && slug) {
            title.addEventListener('blur', () => {
                if (!slug.value.trim()) slug.value = makeSlug(title.value);
            });
        }
    }


    /* ============================================================
       РЕДАКТОР СТАТЬИ: сохранение черновика и публикация
       ============================================================ */

    function collectForm() {
        const image = $('#art-image').value.trim();
        return {
            id:          $('#art-id').value || uid(),
            slug:        ($('#art-slug').value.trim() || makeSlug($('#art-title').value)),
            category:    $('#art-category').value,
            title:       $('#art-title').value.trim(),
            description: $('#art-description').value.trim(),
            excerpt:     $('#art-excerpt').value.trim(),
            image:       image,
            html:        $('#article-editor').innerHTML,
            urgent:      $('#art-urgent').checked,
            date:        $('#art-date').value
                            ? isoWithTz($('#art-date').value)
                            : isoWithTz(new Date()),
            draft:       false,
            created:     null,
            modified:    nowIso()
        };
    }

    function validate(a) {
        if (!a.title) { flash('Введите заголовок статьи', true); $('#art-title').focus(); return false; }
        if (!a.html || !a.html.replace(/<[^>]*>/g, '').trim()) {
            flash('Основной текст пуст', true); return false;
        }
        if (!a.description) {
            flash('Заполните описание для Яндекса — без него статья хуже индексируется', true);
            $('#art-description').focus();
            return false;
        }
        return true;
    }

    function fillForm(article) {
        $('#art-id').value = article.id;
        $('#art-category').value = article.category;
        $('#art-title').value = article.title;
        $('#art-slug').value = article.slug;
        $('#art-description').value = article.description;
        $('#art-excerpt').value = article.excerpt;
        $('#art-image').value = article.image;
        $('#article-editor').innerHTML = article.html;
        $('#art-urgent').checked = !!article.urgent;
        if (article.date) {
            const d = new Date(article.date);
            if (!isNaN(d)) {
                const pad = n => String(n).padStart(2, '0');
                $('#art-date').value =
                    d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
                    'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
            }
        }
        $('#title-counter').textContent = article.title.length;
        $('#desc-counter').textContent = article.description.length;
        $('#excerpt-counter').textContent = article.excerpt.length;
        $('#editor-heading').textContent = 'Редактирование: ' + article.title;
    }

    function clearForm() {
        $('#article-form').reset();
        $('#art-id').value = '';
        $('#article-editor').innerHTML = '';
        $('#title-counter').textContent = '0';
        $('#desc-counter').textContent = '0';
        $('#excerpt-counter').textContent = '0';
        $('#editor-heading').textContent = 'Новая статья';
        $('#article-output').hidden = true;
    }

    /** Сохранение в базу (обновление или вставка) */
    function upsert(article) {
        const idx = db.findIndex(a => a.id === article.id);
        if (idx >= 0) {
            article.created = db[idx].created || db[idx].modified || nowIso();
            db[idx] = article;
        } else {
            article.created = nowIso();
            db.push(article);
        }
        saveDb(db);
    }

    function initArticleForm() {
        const form = $('#article-form');
        if (!form) return;

        // Публикация
        form.addEventListener('submit', e => {
            e.preventDefault();
            const a = collectForm();
            if (!validate(a)) return;
            a.draft = false;
            upsert(a);
            flash('Статья «' + a.title + '» опубликована в базе');
            clearForm();
            renderBase();
            renderOrder();
            updateDbStats();
        });

        // Черновик
        $('#btn-save-draft').addEventListener('click', () => {
            const a = collectForm();
            if (!a.title) { flash('Для черновика хотя бы заголовок обязателен', true); return; }
            a.draft = true;
            upsert(a);
            flash('Черновик сохранён');
            clearForm();
            renderBase();
            updateDbStats();
        });

        // Генерация кода статьи (ждём загрузку стилей и скрипта)
        $('#btn-gen-article').addEventListener('click', async () => {
            const a = collectForm();
            if (!validate(a)) return;

            const existing = db.find(x => x.id === a.id);
            a.draft = existing ? existing.draft : false;
            upsert(a);

            await loadAssets();
            const code = generateArticleHtml(a);
            $('#article-code').value = code;
            $('#article-output').hidden = false;
            flash('Код статьи сгенерирован');
        });

        $('#btn-clear-form').addEventListener('click', () => {
            clearForm();
            flash('Форма очищена');
        });
    }


    /* ============================================================
       ГЕНЕРАЦИЯ КОДА СТАТЬИ
       ============================================================ */

           /* ----- Блок «Читайте также» для страницы статьи ----- */

    const ARTICLE_CSS = `
    <style>
    .article-related { margin-top: 2.5rem; }
    .article-related__grid { display: grid; gap: 1rem; }
    @media (min-width: 1024px) {
        .article-layout {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 320px;
            gap: 2.5rem;
            align-items: start;
        }
        .article-related { margin-top: 0; position: sticky; top: 80px; }
    }
    </style>`;

    function relatedBlock(currentId) {
        const rel = published().filter(a => a.id !== currentId).slice(0, 5);
        if (!rel.length) return '';

        const cards = rel.map(a => `
                <article class="news-card news-card--row">
                    <a href="/news/${esc(a.slug)}/" class="news-card__link">
                        <figure class="news-card__media">
                            <img src="${esc(a.image || 'img/og-cover.jpg')}" alt="${esc(a.title)}" width="320" height="180" loading="lazy">
                        </figure>
                        <div class="news-card__body">
                            <h3 class="news-card__title">${esc(a.title)}</h3>
                            <footer class="news-card__meta">
                                <time datetime="${esc(a.date)}">${esc(fmtRu(a.date))}</time>
                                <span class="news-card__category">${esc((CATEGORIES[a.category] || CATEGORIES.chp).label)}</span>
                            </footer>
                        </div>
                    </a>
                </article>`).join('');

        return `
        <section class="article-related" aria-label="Читайте также">
            <h2 class="section-title">Читайте также</h2>
            <div class="article-related__grid">
${cards}
            </div>
        </section>`;
    }

    function generateArticleHtml(a) {
        const cat = CATEGORIES[a.category] || CATEGORIES.chp;
        const url = SITE_URL + '/news/' + a.slug + '/';
        const iso = isoWithTz(a.date) || isoWithTz(new Date());
        const img = a.image ? SITE_URL + '/' + a.image.replace(/^\/+/, '') : SITE_URL + '/img/og-cover.jpg';
        const desc = a.description || a.title;
        const excerpt = a.excerpt || desc;
        const dateRu = fmtRu(a.date);
        const relatedHtml = relatedBlock(a.id);


        // Оборачиваем чистый текст в абзацы, если редактор вернул строки без тегов
        let body = (a.html || '').trim();
        if (body && !/<[a-z][^>]*>/i.test(body)) {
            body = body.split(/\n{2,}/).map(p => '<p>' + esc(p.trim()).replace(/\n/g, '<br>') + '</p>').join('\n');
        }

        return `<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${esc(a.title)} — ГРАДУС</title>
    <meta name="description" content="${esc(desc)}">
    <meta name="robots" content="index, follow, max-image-preview:large">
    <meta name="theme-color" content="#c8102e">

    <link rel="canonical" href="${url}">
    <link rel="icon" href="/favicon.ico" sizes="any">
    ${cssTag()}
    ${ARTICLE_CSS}

    <meta property="og:type" content="article">
    <meta property="og:site_name" content="ГРАДУС">
    <meta property="og:locale" content="ru_RU">
    <meta property="og:url" content="${url}">
    <meta property="og:title" content="${esc(a.title)}">
    <meta property="og:description" content="${esc(desc)}">
    <meta property="og:image" content="${img}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="article:published_time" content="${iso}">
    <meta property="article:section" content="${esc(cat.label)}">

    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${esc(a.title)}">
    <meta name="twitter:description" content="${esc(desc)}">
    <meta name="twitter:image" content="${img}">

    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "NewsArticle",
      "headline": ${JSON.stringify(a.title)},
      "description": ${JSON.stringify(desc)},
      "url": "${url}",
      "mainEntityOfPage": "${url}",
      "datePublished": "${iso}",
      "dateModified": "${iso}",
      "inLanguage": "ru-RU",
      "articleSection": "${esc(cat.label)}",
      "image": ["${img}"],
      "author": {
        "@type": "Organization",
        "name": "ГРАДУС",
        "url": "${SITE_URL}/"
      },
      "publisher": {
        "@type": "NewsMediaOrganization",
        "name": "ГРАДУС",
        "url": "${SITE_URL}/",
        "logo": {
          "@type": "ImageObject",
          "url": "${SITE_URL}/img/logo.svg",
          "width": 512,
          "height": 512
        }
      }
    }
    <\/script>
</head>

<body>
    <header class="site-header">
        <div class="header-top container">
            <a href="/" class="logo" aria-label="ГРАДУС — на главную">
                <img src="/img/logo.svg" alt="Логотип ГРАДУС" width="48" height="48">
                <span class="logo-text">ГРАДУС</span>
            </a>
            <nav class="main-nav" aria-label="Основная навигация">
                <button class="burger" type="button" aria-label="Открыть меню" aria-expanded="false" aria-controls="nav-menu">
                    <span class="burger-line"></span>
                    <span class="burger-line"></span>
                    <span class="burger-line"></span>
                </button>
                <ul class="nav-menu" id="nav-menu">
                    <li><a href="/">Главная</a></li>
                    <li><a href="/category/chp/">ЧП</a></li>
                    <li><a href="/category/kriminal/">Криминал</a></li>
                    <li><a href="/category/dtp/">ДТП</a></li>
                    <li><a href="/category/pozhary/">Пожары</a></li>
                </ul>
            </nav>
        </div>
    </header>

    <main id="main-content" class="container">
        <nav class="breadcrumbs" aria-label="Хлебные крошки">
            <ol>
                <li><a href="/">Главная</a></li>
                <li><a href="${cat.path}">${esc(cat.label)}</a></li>
                <li aria-current="page">${esc(a.title)}</li>
            </ol>
        </nav>

        <div class="article-layout">
        <article class="article-full">
            <header class="article-head">
                <span class="news-card__category">${esc(cat.label)}</span>
                ${a.urgent ? '<span class="news-card__badge news-card__badge--urgent">Срочно</span>' : ''}
                <h1 class="article-title">${esc(a.title)}</h1>
                <div class="article-meta">
                    <time datetime="${iso}">${esc(dateRu)}</time>
                    <span>·</span>
                    <span>ГРАДУС</span>
                </div>
            </header>

            ${a.image ? `<figure class="article-photo">
                <img src="/${a.image.replace(/^\/+/, '')}" alt="${esc(a.title)}">
            </figure>` : ''}

            <div class="article-body">
${cleanArticleHtml(body)}
            </div>

            <footer class="article-footer">
                <p>Источник: ГРАДУС. При копировании обязательна ссылка на <a href="${url}">${url}</a>.</p>
            </footer>
        </article>

        ${relatedHtml}
        </div>
    </main>

    <footer class="site-footer">
        <div class="container footer-bottom">
            <p>&copy; 2024–2026 ГРАДУС. Все права защищены.</p>
        </div>
    </footer>

    ${jsTag()}
</body>
</html>`;

    }


    /* ============================================================
       БАЗА НОВОСТЕЙ: список, поиск, правки
       ============================================================ */

    function renderBase() {
        const list = $('#base-list');
        if (!list) return;

        const query = ($('#base-search').value || '').toLowerCase().trim();
        const items = db
            .filter(a => !query || a.title.toLowerCase().includes(query))
            .sort((a, b) => new Date(b.modified) - new Date(a.modified));

        list.innerHTML = '';
        $('#base-empty').hidden = items.length > 0;
        $('#base-count').textContent = 'Статей в базе: ' + db.length +
            (drafts().length ? ' (черновиков: ' + drafts().length + ')' : '');

        items.forEach(a => {
            const cat = CATEGORIES[a.category] || CATEGORIES.chp;
            const li = document.createElement('li');
            li.className = 'base-item' + (a.draft ? ' base-item--draft' : '');
            li.innerHTML =
                '<div class="base-item__info">' +
                    '<span class="base-item__title">' + esc(a.title) + '</span>' +
                    '<span class="base-item__meta">' +
                        esc(cat.label) + ' · ' + esc(fmtRu(a.date)) +
                        (a.draft ? ' · <b>черновик</b>' : '') +
                        (a.urgent ? ' · срочно' : '') +
                    '</span>' +
                '</div>' +
                '<div class="base-item__actions">' +
                    '<button type="button" class="btn btn--small" data-act="edit">Править</button>' +
                    '<button type="button" class="btn btn--small btn--accent" data-act="code">Код</button>' +
                    '<button type="button" class="btn btn--small btn--danger-ghost" data-act="delete">Удалить</button>' +
                '</div>';

            li.querySelector('[data-act="edit"]').addEventListener('click', () => {
                fillForm(a);
                $$('.admin-tab')[0].click();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });

            li.querySelector('[data-act="code"]').addEventListener('click', async () => {
                await loadAssets();
                const code = generateArticleHtml(a);
                $('#article-code').value = code;
                $('#article-output').hidden = false;
                $$('.admin-tab')[0].click();
                flash('Код статьи «' + a.title + '» готов — вкладка «Редактор статьи»');
            });

            li.querySelector('[data-act="delete"]').addEventListener('click', () => {
                if (!confirm('Удалить «' + a.title + '» из базы?')) return;
                db = db.filter(x => x.id !== a.id);
                saveDb(db);
                renderBase();
                renderOrder();
                renderTicker();
                updateDbStats();
                flash('Статья удалена');
            });

            list.appendChild(li);
        });
    }

    function initBase() {
        const search = $('#base-search');
        if (search) search.addEventListener('input', renderBase);
        renderBase();
    }


    /* ============================================================
       БЕГУЩАЯ СТРОКА: сколько угодно элементов, порядок, удаление
       ============================================================ */

    let tickerItems = loadTicker();

    function renderTicker() {
        const list = $('#ticker-list');
        if (!list) return;

        list.innerHTML = '';
        $('#ticker-empty').hidden = tickerItems.length > 0;

        tickerItems.forEach((item, i) => {
            const li = document.createElement('li');
            li.className = 'ticker-admin-item';
            li.innerHTML =
                '<span class="ticker-admin-text">' + esc(item.text) +
                    (item.link ? ' <small>→ ' + esc(item.link) + '</small>' : '') +
                '</span>' +
                '<span class="ticker-admin-actions">' +
                    '<button type="button" class="btn btn--small" data-act="up" title="Выше">↑</button>' +
                    '<button type="button" class="btn btn--small" data-act="down" title="Ниже">↓</button>' +
                    '<button type="button" class="btn btn--small btn--danger-ghost" data-act="del" title="Удалить">✕</button>' +
                '</span>';

            li.querySelector('[data-act="up"]').addEventListener('click', () => {
                if (i === 0) return;
                [tickerItems[i - 1], tickerItems[i]] = [tickerItems[i], tickerItems[i - 1]];
                saveTicker(tickerItems);
                renderTicker();
            });

            li.querySelector('[data-act="down"]').addEventListener('click', () => {
                if (i === tickerItems.length - 1) return;
                [tickerItems[i + 1], tickerItems[i]] = [tickerItems[i], tickerItems[i + 1]];
                saveTicker(tickerItems);
                renderTicker();
            });

            li.querySelector('[data-act="del"]').addEventListener('click', () => {
                tickerItems.splice(i, 1);
                saveTicker(tickerItems);
                renderTicker();
                flash('Удалено из бегущей строки');
            });

            list.appendChild(li);
        });
    }

    function initTicker() {
        const form = $('#ticker-form');
        if (!form) return;

        form.addEventListener('submit', e => {
            e.preventDefault();
            const text = $('#ticker-text').value.trim();
            const link = $('#ticker-link').value.trim();
            if (!text) return;
            tickerItems.push({ text, link });
            saveTicker(tickerItems);
            $('#ticker-text').value = '';
            $('#ticker-link').value = '';
            renderTicker();
        });

        renderTicker();
    }


    /* ============================================================
       ГЕНЕРАЦИЯ ИНДЕКСА
       Распределение: 1 — главная, 2–4 — «Главное», 5–8 — лента,
       остальные — в блоки своих разделов.
       Срочные новости автоматически поднимаются наверх.
       ============================================================ */

    function generateIndexHtml() {
        let list = published();

        // Срочные — в начало
        list.sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) ||
                            (new Date(b.date) - new Date(a.date)));

        const lead    = list[0] || null;
        const hero    = list.slice(1, 4);
        const feed    = list.slice(4, 8);
        const byCat   = {};
        list.slice(8).forEach(a => {
            (byCat[a.category] = byCat[a.category] || []).push(a);
        });

        // ----- Бегущая строка -----
        const tickerHtml = tickerItems.length
            ? tickerItems.map(t =>
                '<li><a href="' + esc(t.link || '/') + '">' + esc(t.text) + '</a></li>'
              ).join('\n            ')
            : '<li><a href="/">Новости на сайте</a></li>';

        // ----- Главная новость -----
        const leadHtml = lead ? `
            <article class="news-card news-card--lead">
                <a href="/news/${esc(lead.slug)}/" class="news-card__link">
                    <figure class="news-card__media">
                        <img src="${esc(lead.image || 'img/og-cover.jpg')}"
                             alt="${esc(lead.title)}" width="1280" height="720" loading="eager" fetchpriority="high">
                    </figure>
                    <div class="news-card__body">
                                            ${lead.urgent ? '<span class="news-card__badge news-card__badge--urgent">Срочно</span>' : ''}
                    <h2 class="news-card__title">${esc(lead.title)}</h2>
                        <p class="news-card__excerpt">${esc(lead.excerpt || lead.description)}</p>
                        <footer class="news-card__meta">
                            <time datetime="${esc(lead.date)}">${esc(fmtRu(lead.date))}</time>
                            <span class="news-card__category">${esc(CATEGORIES[lead.category].label)}</span>
                        </footer>
                    </div>
                </a>
            </article>` : `
            <article class="news-card news-card--lead">
                <div class="news-card__body">
                    <h2 class="news-card__title">Новостей пока нет</h2>
                    <p class="news-card__excerpt">Добавьте первую статью в админ-панели.</p>
                </div>
            </article>`;

        // ----- Блок «Главное» (2–4) -----
        const heroHtml = hero.length ? hero.map(a => `
                <article class="news-card">
                    <a href="/news/${esc(a.slug)}/" class="news-card__link">
                        <figure class="news-card__media">
                            <img src="${esc(a.image || 'img/og-cover.jpg')}" alt="${esc(a.title)}" width="640" height="360" loading="lazy">
                        </figure>
                        <div class="news-card__body">
                            <h2 class="news-card__title">${esc(a.title)}</h2>
                            <footer class="news-card__meta">
                                <time datetime="${esc(a.date)}">${esc(fmtRu(a.date))}</time>
                                <span class="news-card__category">${esc(CATEGORIES[a.category].label)}</span>
                            </footer>
                        </div>
                    </a>
                </article>`).join('') : '';

        // ----- Лента «Последние новости» (5–8) -----
        const feedHtml = feed.length ? feed.map(a => `
                <article class="news-card news-card--row">
                    <a href="/news/${esc(a.slug)}/" class="news-card__link">
                        <figure class="news-card__media">
                            <img src="${esc(a.image || 'img/og-cover.jpg')}" alt="${esc(a.title)}" width="320" height="180" loading="lazy">
                        </figure>
                        <div class="news-card__body">
                            <h3 class="news-card__title">${esc(a.title)}</h3>
                            <p class="news-card__excerpt">${esc(a.excerpt || a.description)}</p>
                            <footer class="news-card__meta">
                                <time datetime="${esc(a.date)}">${esc(fmtRu(a.date))}</time>
                                <span class="news-card__category">${esc(CATEGORIES[a.category].label)}</span>
                            </footer>
                        </div>
                    </a>
                </article>`).join('') : '';

        // ----- Блоки разделов: старые новости уходят сюда -----
        const catBlocks = Object.keys(CATEGORIES)
            .filter(key => byCat[key] && byCat[key].length)
            .map(key => {
                const cat = CATEGORIES[key];
                const cards = byCat[key].map(a => `
                    <article class="news-card news-card--row">
                        <a href="/news/${esc(a.slug)}/" class="news-card__link">
                            <figure class="news-card__media">
                                <img src="${esc(a.image || 'img/og-cover.jpg')}" alt="${esc(a.title)}" width="320" height="180" loading="lazy">
                            </figure>
                            <div class="news-card__body">
                                <h3 class="news-card__title">${esc(a.title)}</h3>
                                <footer class="news-card__meta">
                                    <time datetime="${esc(a.date)}">${esc(fmtRu(a.date))}</time>
                                </footer>
                            </div>
                        </a>
                    </article>`).join('');

                return `
        <section class="section-feed" aria-labelledby="cat-${key}">
            <h2 id="cat-${key}" class="section-title">${esc(cat.label)}</h2>
${cards}
            <a href="${cat.path}" class="button-more">Все новости рубрики «${esc(cat.label)}»</a>
        </section>`;
            }).join('\n');

        // ----- JSON-LD ItemList -----
        const jsonItems = list.slice(0, 8).map((a, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: SITE_URL + '/news/' + a.slug + '/',
            name: a.title
        }));

        const lastModified = list[0] ? isoWithTz(list[0].date) : isoWithTz(new Date());

        return `<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">

    <title>ГРАДУС — новости происшествий и криминала</title>
    <meta name="description" content="ГРАДУС — оперативные новости происшествий: ДТП, пожары, криминал, ЧП. Актуальные сводки и репортажи с мест событий.">
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
    <meta name="theme-color" content="#c8102e">
    <meta name="color-scheme" content="light dark">

    <link rel="canonical" href="${SITE_URL}/">
    <link rel="icon" href="/favicon.ico" sizes="any">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
    <link rel="manifest" href="/manifest.json">

    <meta property="og:type" content="website">
    <meta property="og:site_name" content="ГРАДУС">
    <meta property="og:locale" content="ru_RU">
    <meta property="og:url" content="${SITE_URL}/">
    <meta property="og:title" content="ГРАДУС — новости происшествий и криминала">
    <meta property="og:description" content="Оперативные новости происшествий: ДТП, пожары, криминал, ЧП. Актуальные сводки с мест событий.">
    <meta property="og:image" content="${SITE_URL}/img/og-cover.jpg">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">

    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="ГРАДУС — новости происшествий и криминала">
    <meta name="twitter:description" content="Оперативные новости происшествий и криминала.">
    <meta name="twitter:image" content="${SITE_URL}/img/og-cover.jpg">

     ${cssTag()}
    ${ARTICLE_CSS}

    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "NewsMediaOrganization",
          "@id": "${SITE_URL}/#organization",
          "name": "ГРАДУС",
          "url": "${SITE_URL}/",
          "logo": {
            "@type": "ImageObject",
            "@id": "${SITE_URL}/#logo",
            "url": "${SITE_URL}/img/logo.svg",
            "width": 512,
            "height": 512
          },
          "sameAs": [
            "https://t.me/gradus_news",
            "https://vk.com/gradus_news"
          ]
        },
        {
          "@type": "WebSite",
          "@id": "${SITE_URL}/#website",
          "url": "${SITE_URL}/",
          "name": "ГРАДУС",
          "publisher": { "@id": "${SITE_URL}/#organization" },
          "inLanguage": "ru-RU",
          "potentialAction": {
            "@type": "SearchAction",
            "target": {
              "@type": "EntryPoint",
              "urlTemplate": "${SITE_URL}/search/?q={search_term_string}"
            },
            "query-input": "required name=search_term_string"
          }
        },
        {
          "@type": "WebPage",
          "@id": "${SITE_URL}/#webpage",
          "url": "${SITE_URL}/",
          "name": "ГРАДУС — новости происшествий и криминала",
          "isPartOf": { "@id": "${SITE_URL}/#website" },
          "inLanguage": "ru-RU",
          "dateModified": "${lastModified}"
        },
        {
          "@type": "ItemList",
          "@id": "${SITE_URL}/#newslist",
          "name": "Главные новости происшествий",
          "numberOfItems": ${jsonItems.length},
          "itemListElement": ${JSON.stringify(jsonItems, null, 2).split('\n').join('\n          ')}
        }
      ]
    }
    <\/script>
</head>

<body>
    <a class="skip-link" href="#main-content">Перейти к содержимому</a>

    <header class="site-header" role="banner">
        <div class="header-top container">
            <a href="/" class="logo" aria-label="ГРАДУС — на главную">
                <img src="/img/logo.svg" alt="Логотип ГРАДУС" width="48" height="48">
                <span class="logo-text">ГРАДУС</span>
            </a>

            <div class="header-date" aria-hidden="true">
                <time datetime="2026-12-27">27 декабря 2026</time>
            </div>

            <nav class="main-nav" aria-label="Основная навигация">
                <button class="burger" type="button" aria-label="Открыть меню" aria-expanded="false" aria-controls="nav-menu">
                    <span class="burger-line"></span>
                    <span class="burger-line"></span>
                    <span class="burger-line"></span>
                </button>
                <ul class="nav-menu" id="nav-menu">
                    <li><a href="/" aria-current="page">Главная</a></li>
                    <li><a href="/category/chp/">ЧП</a></li>
                    <li><a href="/category/kriminal/">Криминал</a></li>
                    <li><a href="/category/dtp/">ДТП</a></li>
                    <li><a href="/category/pozhary/">Пожары</a></li>
                    <li><a href="/about/">О нас</a></li>
                    <li><a href="/contacts/">Контакты</a></li>
                </ul>
            </nav>

            <form class="search-form" role="search" action="/search/" method="get">
                <label class="visually-hidden" for="site-search">Поиск по сайту</label>
                <input type="search" id="site-search" name="q" placeholder="Поиск по сайту…">
                <button type="submit" aria-label="Найти">Поиск</button>
            </form>
        </div>
    </header>

    <!-- Бегущая строка: ${tickerItems.length} шт. -->
    <div class="ticker" role="region" aria-label="Экстренные новости">
        <span class="ticker-label">Экстренно</span>
        <ol class="ticker-list">
            ${tickerHtml}
        </ol>
    </div>

    <main id="main-content" class="container">

        <section class="section-hero" aria-labelledby="hero-title">
            <h1 id="hero-title" class="visually-hidden">ГРАДУС — новости происшествий и криминала</h1>

${leadHtml}

            <div class="hero-grid" aria-label="Свежие новости">${heroHtml}
            </div>
        </section>

        <section class="section-categories" aria-labelledby="categories-title">
            <h2 id="categories-title" class="section-title">Рубрики</h2>
            <nav aria-label="Рубрики новостей">
                <ul class="categories-list">
                    <li><a href="/category/chp/">ЧП</a></li>
                    <li><a href="/category/kriminal/">Криминал</a></li>
                    <li><a href="/category/dtp/">ДТП</a></li>
                    <li><a href="/category/pozhary/">Пожары</a></li>
                    <li><a href="/category/katastrofy/">Катастрофы</a></li>
                </ul>
            </nav>
        </section>

        <div class="layout-main">
            <section class="section-feed" aria-labelledby="feed-title">
                <h2 id="feed-title" class="section-title">Последние новости</h2>
${feedHtml || '<p class="empty-note">Свежие новости появятся здесь после публикации.</p>'}

                <a href="/news/all/" class="button-more">Все новости</a>
            </section>

            <aside class="sidebar" aria-label="Боковая колонка">
                <section class="widget" aria-labelledby="widget-popular">
                    <h2 id="widget-popular" class="widget-title">Читают сейчас</h2>
                    <ol class="widget-list">
                        ${list.slice(0, 5).map(a =>
                            '<li><a href="/news/' + esc(a.slug) + '/">' + esc(a.title) + '</a></li>'
                        ).join('\n                        ') || '<li>Скоро здесь появятся популярные материалы</li>'}
                    </ol>
                </section>

                <section class="widget" aria-labelledby="widget-subscribe">
                    <h2 id="widget-subscribe" class="widget-title">Подписка на сводки</h2>
                    <form class="subscribe-form" action="/subscribe/" method="post">
                        <label class="visually-hidden" for="email">Электронная почта</label>
                        <input type="email" id="email" name="email" placeholder="Ваш e-mail" required>
                        <button type="submit">Подписаться</button>
                        <p class="subscribe-note">Нажимая кнопку, вы соглашаетесь с <a href="/privacy/">политикой конфиденциальности</a>.</p>
                    </form>
                </section>

                <section class="widget" aria-labelledby="widget-social">
                    <h2 id="widget-social" class="widget-title">Мы в соцсетях</h2>
                    <ul class="social-list">
                        <li><a href="https://t.me/gradus_news" rel="noopener nofollow" target="_blank">Telegram</a></li>
                        <li><a href="https://vk.com/gradus_news" rel="noopener nofollow" target="_blank">ВКонтакте</a></li>
                    </ul>
                </section>
            </aside>
        </div>
${catBlocks || '<!-- Старые новости появятся здесь, когда их станет больше восьми -->'}
    </main>

    <footer class="site-footer" role="contentinfo">
        <div class="container footer-grid">
            <div class="footer-col">
                <p class="footer-logo">ГРАДУС</p>
                <p>Новостное издание о происшествиях и криминале. Работаем круглосуточно.</p>
            </div>
            <nav class="footer-col" aria-label="Разделы сайта">
                <h3 class="footer-title">Разделы</h3>
                <ul>
                    <li><a href="/category/chp/">ЧП</a></li>
                    <li><a href="/category/kriminal/">Криминал</a></li>
                    <li><a href="/category/dtp/">ДТП</a></li>
                    <li><a href="/category/pozhary/">Пожары</a></li>
                </ul>
            </nav>
            <nav class="footer-col" aria-label="Информация">
                <h3 class="footer-title">Информация</h3>
                <ul>
                    <li><a href="/about/">О редакции</a></li>
                    <li><a href="/contacts/">Контакты</a></li>
                    <li><a href="/privacy/">Политика конфиденциальности</a></li>
                    <li><a href="/rss.xml">RSS</a></li>
                </ul>
            </nav>
            <div class="footer-col">
                <h3 class="footer-title">Редакция</h3>
                <address>
                    <p>E-mail: <a href="mailto:info@gradus-news.ru">info@gradus-news.ru</a></p>
                </address>
            </div>
        </div>
        <div class="footer-bottom container">
            <p>&copy; 2024–2026 ГРАДУС. Все права защищены. При копировании материалов обязательна ссылка на источник.</p>
            <p>18+ Материалы сайта могут содержать информацию, не предназначенную для несовершеннолетних.</p>
        </div>
    </footer>

    ${jsTag()}
</body>
</html>`;
    }


    /* ============================================================
       ПОРЯДОК НОВОСТЕЙ НА ГЛАВНОЙ
       ============================================================ */

    function renderOrder() {
        const list = $('#news-order-list');
        if (!list) return;

        const items = published();
        $('#order-empty').hidden = items.length > 0;

        list.innerHTML = '';
        items.forEach((a, i) => {
            const pos =
                i === 0 ? 'Главная новость' :
                i < 4   ? 'Блок «Главное» №' + i :
                i < 8   ? 'Лента №' + (i - 3) :
                          'В раздел «' + CATEGORIES[a.category].label + '»';

            const li = document.createElement('li');
            li.className = 'order-item' + (a.urgent ? ' order-item--urgent' : '');
            li.innerHTML =
                '<span class="order-item__pos">' + (i + 1) + '</span>' +
                '<span class="order-item__title">' + esc(a.title) + '</span>' +
                '<span class="order-item__zone">' + esc(pos) + '</span>' +
                '<span class="ticker-admin-actions">' +
                    '<button type="button" class="btn btn--small" data-act="up">↑</button>' +
                    '<button type="button" class="btn btn--small" data-act="down">↓</button>' +
                '</span>';

            li.querySelector('[data-act="up"]').addEventListener('click', () => {
                if (i === 0) return;
                [items[i - 1], items[i]] = [items[i], items[i - 1]];
                // Меняем даты местами: сортировка идёт по дате
                const tmp = items[i - 1].date;
                items[i - 1].date = items[i].date;
                items[i].date = tmp;
                saveDb(db);
                renderOrder();
                renderBase();
            });

            li.querySelector('[data-act="down"]').addEventListener('click', () => {
                if (i === items.length - 1) return;
                [items[i + 1], items[i]] = [items[i], items[i + 1]];
                const tmp = items[i + 1].date;
                items[i + 1].date = items[i].date;
                items[i].date = tmp;
                saveDb(db);
                renderOrder();
                renderBase();
            });

            list.appendChild(li);
        });
    }


    /* ============================================================
       ГЕНЕРАЦИЯ ИНДЕКСА: кнопки
       ============================================================ */

    function initIndexGen() {
        const genBtn = $('#btn-gen-index');
        if (!genBtn) return;

        genBtn.addEventListener('click', async () => {
            await loadAssets(); // свежие css/main.js перед каждой генерацией
            $('#index-code').value = generateIndexHtml();
            $('#index-output').hidden = false;
            flash('index.html сгенерирован: ' + published().length + ' новостей в базе');
        });

        $('#btn-copy-index').addEventListener('click', () => {
            copyText($('#index-code').value)
                .then(() => flash('Код index.html скопирован в буфер'))
                .catch(() => flash('Не удалось скопировать — выделите текст вручную', true));
        });

        $('#btn-download-index').addEventListener('click', () => {
            download('index.html', $('#index-code').value, 'text/html');
        });

        $('#btn-preview-index').addEventListener('click', () => {
            openPreview('index-preview', $('#index-code').value);
        });
    }

    /** Предпросмотр: локальный HTML-документ в новом окне */
    function openPreview(name, html) {
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        window.open(url, name, 'width=1100,height=800');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }


    /* ============================================================
       КОПИРОВАНИЕ / СКАЧИВАНИЕ СТАТЬИ
       ============================================================ */

    function initArticleOutput() {
        $('#btn-copy-article').addEventListener('click', () => {
            copyText($('#article-code').value)
                .then(() => flash('Код статьи скопирован'))
                .catch(() => flash('Не удалось скопировать — выделите текст вручную', true));
        });

        $('#btn-download-article').addEventListener('click', () => {
            const slug = makeSlug($('#art-title').value) || 'article';
            download('index.html', $('#article-code').value, 'text/html');
            flash('Скачан index.html — положите его в папку news/' + slug + '/');
        });

        $('#btn-preview-article').addEventListener('click', () => {
            openPreview('article-preview', $('#article-code').value);
        });
    }


    /* ============================================================
       ЭКСПОРТ / ИМПОРТ / ОЧИСТКА БАЗЫ
       ============================================================ */

    function updateDbStats() {
        const stats = $('#db-stats');
        if (!stats) return;
        const pub = published().length, dr = drafts().length;
        stats.innerHTML =
            '<div class="db-stat"><b>' + pub + '</b><span>опубликованных статей</span></div>' +
            '<div class="db-stat"><b>' + dr + '</b><span>черновиков</span></div>' +
            '<div class="db-stat"><b>' + tickerItems.length + '</b><span>заголовков в бегущей строке</span></div>';
    }

    function initDbTools() {
        $('#btn-export-db').addEventListener('click', () => {
            const data = {
                exported: nowIso(),
                site: 'ГРАДУС',
                articles: db,
                ticker: tickerItems
            };
            download('gradus-backup-' + new Date().toISOString().slice(0, 10) + '.json',
                     JSON.stringify(data, null, 2), 'application/json');
            flash('Резервная копия скачана');
        });

        $('#import-file').addEventListener('change', e => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
                try {
                    const data = JSON.parse(reader.result);
                    const arts = Array.isArray(data) ? data : (data.articles || []);
                    const tick = Array.isArray(data.ticker) ? data.ticker : null;

                    if (!Array.isArray(arts)) throw new Error('нет массива статей');

                    const mode = db.length
                        ? confirm('Заменить текущую базу на импортируемую?\n\n«ОК» — заменить полностью,\n«Отмена» — добавить к существующей (без дублей по id)')
                        : true;

                    if (mode) {
                        db = arts;
                        if (tick) tickerItems = tick;
                    } else {
                        arts.forEach(a => {
                            if (!db.some(x => x.id === a.id)) db.push(a);
                        });
                    }

                    saveDb(db);
                    if (tick) saveTicker(tickerItems);

                    renderBase();
                    renderOrder();
                    renderTicker();
                    updateDbStats();
                    $('#db-status').textContent = 'Импортировано статей: ' + arts.length +
                        (tick ? ', заголовков бегущей строки: ' + tick.length : '');
                    flash('Импорт завершён');
                } catch (err) {
                    flash('Файл не подходит: ' + err.message, true);
                }
                e.target.value = '';
            };
            reader.readAsText(file, 'utf-8');
        });

        $('#btn-clear-db').addEventListener('click', () => {
            if (!confirm('Удалить ВСЕ статьи и бегущую строку?\n\nСначала скачайте резервную копию!')) return;
            if (!confirm('Точно? Действие необратимо.')) return;
            db = [];
            tickerItems = [];
            saveDb(db);
            saveTicker(tickerItems);
            renderBase();
            renderOrder();
            renderTicker();
            updateDbStats();
            $('#db-status').textContent = 'База очищена.';
            flash('База полностью очищена');
        });

        updateDbStats();
    }


    /* ============================================================
       ЗАПУСК
       ============================================================ */

    // Порядок новостей: панель могла не существовать — защита
    function initOrderSafe() {
        if ($('#news-order-list')) renderOrder();
    }

    function init() {
        loadAssets();
        initAssetLoader();
        initTabs();
        initToolbar();
        initCounters();
        initArticleForm();
        initBase();
        initTicker();
        initOrderSafe();
        initIndexGen();
        initArticleOutput();
        initDbTools();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();