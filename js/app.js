    (function() {
const SECRET_KEY = 'ZeroSagara89.*';
const API_BASE = window.location.origin;
const LS_KEY = 'cv-cursos-backup';

// ---- TEMAS ----
const themeToggle = document.getElementById('themeToggle');
const body = document.body;

function setTheme(mode) {
    body.classList.toggle('dark', mode === 'dark');
    themeToggle.textContent = mode === 'dark' ? '☀️ Modo Claro' : '🌙 Modo Oscuro';
    localStorage.setItem('cv-theme', mode);
}

const saved = localStorage.getItem('cv-theme');
if (saved) setTheme(saved);
else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) setTheme('dark');

themeToggle.addEventListener('click', () => setTheme(body.classList.contains('dark') ? 'light' : 'dark'));

// ---- CURSOS ----
const fileInput = document.getElementById('fileInput');
const uploadBtn = document.getElementById('uploadBtn');
const container = document.getElementById('coursesContainer');
const lightbox = document.getElementById('lightbox');
const lightboxContent = document.getElementById('lightboxContent');
const lightboxClose = document.getElementById('lightboxClose');

const delOverlay = document.getElementById('modalOverlay');
const delInput = document.getElementById('passwordInput');
const delConfirm = document.getElementById('modalConfirm');
const delCancel = document.getElementById('modalCancel');
const delError = document.getElementById('modalError');

const upKeyOverlay = document.getElementById('uploadKeyOverlay');
const upKeyInput = document.getElementById('uploadKeyInput');
const upKeyConfirm = document.getElementById('uploadKeyConfirm');
const upKeyCancel = document.getElementById('uploadKeyCancel');
const upKeyError = document.getElementById('uploadKeyError');

const instOverlay = document.getElementById('institutionOverlay');
const instInput = document.getElementById('institutionInput');
const instConfirm = document.getElementById('institutionConfirm');
const instCancel = document.getElementById('institutionCancel');

let folders = [];
let pendingFile = null;
let useServer = false;
let source = 'local';

// ---- CARRUSEL: AUTOPLAY ----
const certAutoplayTimers = new Map();
const CERT_AUTOPLAY_MS = 5000;
const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- PERSISTENCIA ----
function loadFromLS() {
    try { const d = localStorage.getItem(LS_KEY); return d ? JSON.parse(d) : []; } catch { return []; }
}
function saveToLS(data) { localStorage.setItem(LS_KEY, JSON.stringify(data)); }

async function fetchJSON(url, timeout) {
    const opts = { cache: 'no-store' };
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) opts.signal = AbortSignal.timeout(timeout);
    const r = await fetch(url, opts);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
}

async function loadFolders() {
    source = 'local';
    useServer = false;

    const sources = [
        { mode: 'protected', url: API_BASE + '/cursos/fotos.php' },
        { mode: 'manifest', url: API_BASE + '/cursos/manifest.json' },
        { mode: 'server', url: API_BASE + '/api/cursos' }
    ];

    for (const item of sources) {
        try {
            const data = await fetchJSON(item.url, 2000);
            if (Array.isArray(data)) {
                folders = data;
                source = item.mode;
                useServer = item.mode === 'server';
                renderCourses();
                return;
            }
        } catch (e) { /* probar la siguiente fuente */ }
    }

    folders = loadFromLS();
    renderCourses();
}

function fileSrc(file) {
    if (file.url) return file.url;
    return 'data:' + file.type + ';base64,' + file.data;
}

async function uploadToServer(institution, b64, file) {
    const r = await fetch(API_BASE + '/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: SECRET_KEY, institution, fileName: file.name, type: file.type, data: b64 })
    });
    return r.json();
}

function addToLS(institution, dataUrl, file) {
    const list = loadFromLS();
    let folder = list.find(f => f.institution === institution);
    if (!folder) { folder = { institution, files: [] }; list.push(folder); }
    if (!folder.files.some(f => f.fileName === file.name))
        folder.files.push({ fileName: file.name, type: file.type, data: dataUrl.split(',')[1] });
    saveToLS(list);
    return list;
}

function deleteFromLS(institution) {
    const list = loadFromLS().filter(f => f.institution !== institution);
    saveToLS(list);
    return list;
}

// ---- KEY MODALS ----
if (uploadBtn) {
    uploadBtn.addEventListener('click', () => {
        upKeyError.classList.remove('show');
        upKeyInput.value = '';
        upKeyOverlay.classList.add('active');
        setTimeout(() => upKeyInput.focus(), 100);
    });
}
function closeUpKey() { upKeyOverlay.classList.remove('active'); }
function confirmUpKey() {
    if (upKeyInput.value !== SECRET_KEY) { upKeyError.classList.add('show'); upKeyInput.value = ''; upKeyInput.focus(); return; }
    closeUpKey(); fileInput.click();
}
upKeyConfirm.addEventListener('click', confirmUpKey);
upKeyCancel.addEventListener('click', closeUpKey);
upKeyOverlay.addEventListener('click', (e) => { if (e.target === upKeyOverlay) closeUpKey(); });
upKeyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirmUpKey(); if (e.key === 'Escape') closeUpKey(); });

fileInput.addEventListener('change', function(e) {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    const f = files[0];
    if (f.type !== 'image/png' && f.type !== 'application/pdf') return;
    pendingFile = f;
    instInput.value = '';
    instOverlay.classList.add('active');
    setTimeout(() => instInput.focus(), 100);
    fileInput.value = '';
});
function closeInst() { instOverlay.classList.remove('active'); pendingFile = null; }
function confirmInst() {
    const institution = instInput.value.trim();
    if (!institution) { instInput.style.borderColor = 'var(--danger)'; setTimeout(() => instInput.style.borderColor = '', 1500); instInput.focus(); return; }
    const reader = new FileReader();
    reader.onload = async function(ev) {
        const dataUrl = ev.target.result;
        const b64 = dataUrl.split(',')[1];
        if (useServer) {
            const resp = await uploadToServer(institution, b64, pendingFile);
            if (!resp.ok) { alert('Error: ' + (resp.error || '')); pendingFile = null; instOverlay.classList.remove('active'); return; }
        } else { addToLS(institution, dataUrl, pendingFile); }
        await loadFolders();
        pendingFile = null;
        instOverlay.classList.remove('active');
    };
    reader.readAsDataURL(pendingFile);
}
instConfirm.addEventListener('click', confirmInst);
instCancel.addEventListener('click', closeInst);
instOverlay.addEventListener('click', (e) => { if (e.target === instOverlay) closeInst(); });
instInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirmInst(); if (e.key === 'Escape') closeInst(); });

// ---- DELETE MODAL ----
let deleteTarget = null;
function openDelModal(inst) {
    deleteTarget = inst;
    delError.classList.remove('show');
    delInput.value = '';
    delOverlay.classList.add('active');
    setTimeout(() => delInput.focus(), 100);
}
function closeDel() { delOverlay.classList.remove('active'); deleteTarget = null; }
async function confirmDelete() {
    if (delInput.value !== SECRET_KEY) { delError.classList.add('show'); delInput.value = ''; delInput.focus(); return; }
    if (useServer) {
        const r = await fetch(API_BASE + '/api/delete-folder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: SECRET_KEY, institution: deleteTarget })
        });
        const resp = await r.json();
        if (!resp.ok) { alert('Error: ' + (resp.error || '')); closeDel(); return; }
    } else { deleteFromLS(deleteTarget); }
    await loadFolders();
    closeDel();
}
delConfirm.addEventListener('click', confirmDelete);
delCancel.addEventListener('click', closeDel);
delOverlay.addEventListener('click', (e) => { if (e.target === delOverlay) closeDel(); });
delInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirmDelete(); if (e.key === 'Escape') closeDel(); });

// ---- LIGHTBOX ----
function openLightbox(src, type) {
    lightboxContent.innerHTML = '';
    if (type && type.indexOf('image/') === 0) {
        const img = document.createElement('img');
        img.src = src;
        lightboxContent.appendChild(img);
    } else {
        const embed = document.createElement('embed');
        embed.src = src + '#toolbar=0';
        embed.type = 'application/pdf';
        lightboxContent.appendChild(embed);
    }
    lightbox.classList.add('active');
    document.body.style.overflow = 'hidden';
}
function closeLightbox() {
    lightbox.classList.remove('active');
    lightboxContent.innerHTML = '';
    document.body.style.overflow = '';
}
lightboxClose.addEventListener('click', closeLightbox);
lightbox.addEventListener('click', (e) => { if (e.target === lightbox) closeLightbox(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && lightbox.classList.contains('active')) closeLightbox(); });

// ---- RENDER ----
if (container) {
    container.addEventListener('contextmenu', (e) => e.preventDefault());
    container.addEventListener('dragstart', (e) => e.preventDefault());
}

function renderCourses() {
    certAutoplayTimers.forEach((t) => clearInterval(t));
    certAutoplayTimers.clear();
    container.innerHTML = '';

    if (!folders.length) {
        container.innerHTML = '<div class="empty-courses">Todavía no hay certificados disponibles.</div>';
        return;
    }

    folders.forEach((folder, fIdx) => {
        const carouselId = 'ic-' + fIdx;
        const trackId = carouselId + '-t';
        const dotsId = carouselId + '-d';
        const thumbsId = carouselId + '-th';
        const counterId = carouselId + '-c';
        const total = folder.files.length;
        let suppressClick = false;
        let dragStartX = 0;
        let dragDeltaX = 0;
        let dragging = false;
        let baseIndex = 0;

        const card = document.createElement('div');
        card.className = 'institution-card';

        const header = document.createElement('div');
        header.className = 'institution-card-header';

        const title = document.createElement('div');
        title.className = 'inst-title';
        const titleIcon = document.createElement('i');
        titleIcon.className = 'fas fa-certificate';
        const titleText = document.createElement('span');
        titleText.textContent = folder.institution;
        title.append(titleIcon, titleText);

        const counter = document.createElement('span');
        counter.className = 'inst-counter';
        counter.id = counterId;
        counter.textContent = '1 / ' + total;

        header.append(title, counter);
        card.appendChild(header);

        const carDiv = document.createElement('div');
        carDiv.className = 'inst-carousel';
        carDiv.id = carouselId;

        const trackDiv = document.createElement('div');
        trackDiv.className = 'inst-carousel-track';
        trackDiv.id = trackId;

        folder.files.forEach((file) => {
            const slide = document.createElement('div');
            slide.className = 'inst-carousel-slide';
            const src = fileSrc(file);
            slide.dataset.type = file.type;
            slide.dataset.src = src;

            if (file.type && file.type.indexOf('image/') === 0) {
                const frame = document.createElement('div');
                frame.className = 'cert-frame';

                const img = document.createElement('img');
                img.src = src;
                img.alt = file.title || file.fileName;
                img.loading = 'lazy';
                img.draggable = false;
                img.addEventListener('click', () => {
                    if (suppressClick) return;
                    openLightbox(src, file.type);
                });
                frame.appendChild(img);

                const zoom = document.createElement('span');
                zoom.className = 'cert-zoom';
                const zoomIcon = document.createElement('i');
                zoomIcon.className = 'fas fa-expand';
                zoom.appendChild(zoomIcon);
                frame.appendChild(zoom);

                slide.appendChild(frame);
            } else {
                const placeholder = document.createElement('button');
                placeholder.type = 'button';
                placeholder.className = 'pdf-placeholder';
                const icon = document.createElement('i');
                icon.className = 'fas fa-file-pdf';
                const name = document.createElement('span');
                name.textContent = file.title || file.fileName.replace(/\.[^/.]+$/, '');
                placeholder.append(icon, name);
                placeholder.addEventListener('click', () => openLightbox(src, file.type));
                slide.appendChild(placeholder);
            }

            const label = document.createElement('div');
            label.className = 'slide-file-label';
            label.textContent = file.title || file.fileName.replace(/\.[^/.]+$/, '');
            slide.appendChild(label);
            trackDiv.appendChild(slide);
        });

        carDiv.appendChild(trackDiv);

        if (total > 1) {
            const progress = document.createElement('div');
            progress.className = 'inst-carousel-progress';
            const progressBar = document.createElement('div');
            progressBar.className = 'inst-carousel-progress-bar';
            progress.appendChild(progressBar);
            carDiv.appendChild(progress);
        }

        if (total > 1) {
            const prevBtn = document.createElement('button');
            prevBtn.className = 'inst-carousel-btn prev';
            prevBtn.type = 'button';
            prevBtn.setAttribute('aria-label', 'Anterior');
            prevBtn.textContent = '‹';
            prevBtn.addEventListener('click', () => showSlideC(trackId, dotsId, thumbsId, counterId, total, 'prev'));
            carDiv.appendChild(prevBtn);

            const nextBtn = document.createElement('button');
            nextBtn.className = 'inst-carousel-btn next';
            nextBtn.type = 'button';
            nextBtn.setAttribute('aria-label', 'Siguiente');
            nextBtn.textContent = '›';
            nextBtn.addEventListener('click', () => showSlideC(trackId, dotsId, thumbsId, counterId, total, 'next'));
            carDiv.appendChild(nextBtn);
        }

        card.appendChild(carDiv);

        if (total > 1) {
            const dotsDiv = document.createElement('div');
            dotsDiv.className = 'inst-carousel-dots';
            dotsDiv.id = dotsId;
            card.appendChild(dotsDiv);

            for (let i = 0; i < total; i++) {
                const dot = document.createElement('button');
                dot.className = 'inst-carousel-dot' + (i === 0 ? ' active' : '');
                dot.type = 'button';
                dot.setAttribute('aria-label', 'Certificado ' + (i + 1));
                dot.addEventListener('click', () => goToSlide(trackId, dotsId, thumbsId, counterId, i));
                dotsDiv.appendChild(dot);
            }

            const thumbsDiv = document.createElement('div');
            thumbsDiv.className = 'inst-thumbs';
            thumbsDiv.id = thumbsId;
            card.appendChild(thumbsDiv);

            folder.files.forEach((file, i) => {
                const thumbBtn = document.createElement('button');
                thumbBtn.type = 'button';
                thumbBtn.className = 'inst-thumb' + (i === 0 ? ' active' : '');
                thumbBtn.setAttribute('aria-label', 'Certificado ' + (i + 1));
                const thumbSrc = file.thumb || fileSrc(file);
                if (thumbSrc) {
                    const thumbImg = document.createElement('img');
                    thumbImg.src = thumbSrc;
                    thumbImg.alt = '';
                    thumbImg.loading = 'lazy';
                    thumbImg.draggable = false;
                    thumbBtn.appendChild(thumbImg);
                }
                thumbBtn.addEventListener('click', () => goToSlide(trackId, dotsId, thumbsId, counterId, i));
                thumbsDiv.appendChild(thumbBtn);
            });
        }

        if (total > 1) {
            carDiv.tabIndex = 0;
            carDiv.setAttribute('role', 'group');
            carDiv.setAttribute('aria-label', 'Certificados de ' + folder.institution);

            carDiv.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowLeft') {
                    showSlideC(trackId, dotsId, thumbsId, counterId, total, 'prev');
                    e.preventDefault();
                } else if (e.key === 'ArrowRight') {
                    showSlideC(trackId, dotsId, thumbsId, counterId, total, 'next');
                    e.preventDefault();
                }
            });

            carDiv.addEventListener('pointerdown', (e) => {
                if (e.target.closest('button') || e.target.closest('embed')) return;
                dragging = true;
                dragStartX = e.clientX;
                dragDeltaX = 0;
                baseIndex = currentIndexFromTrack(trackDiv);
                carDiv.classList.add('dragging');
                trackDiv.style.transition = 'none';
            });

            carDiv.addEventListener('pointermove', (e) => {
                if (!dragging) return;
                dragDeltaX = e.clientX - dragStartX;
                const moved = (dragDeltaX / carDiv.clientWidth) * 100;
                trackDiv.style.transform = 'translateX(' + (-baseIndex * 100 + moved) + '%)';
            });

            function endCertDrag() {
                if (!dragging) return;
                dragging = false;
                carDiv.classList.remove('dragging');
                trackDiv.style.transition = '';
                const threshold = carDiv.clientWidth * 0.15;
                let idx = baseIndex;
                if (dragDeltaX <= -threshold) idx = baseIndex + 1;
                else if (dragDeltaX >= threshold) idx = baseIndex - 1;
                if (idx < 0) idx = total - 1;
                if (idx >= total) idx = 0;
                goToSlide(trackId, dotsId, thumbsId, counterId, idx);
                if (Math.abs(dragDeltaX) > 6) {
                    suppressClick = true;
                    setTimeout(() => { suppressClick = false; }, 60);
                }
                dragStartX = 0;
                dragDeltaX = 0;
            }

            carDiv.addEventListener('pointerup', endCertDrag);
            carDiv.addEventListener('pointercancel', endCertDrag);
            carDiv.addEventListener('pointerleave', endCertDrag);
        }

        trackDiv.style.transform = 'translateX(0%)';
        activateSlide(trackDiv, 0);
        container.appendChild(card);

        if (total > 1) {
            startCertAutoplay(carouselId, trackId, dotsId, thumbsId, counterId, total);
        }
    });
}

function showSlideC(trackId, dotsId, thumbsId, counterId, total, dir) {
    const track = document.getElementById(trackId);
    if (!track) return;
    const currentTransform = track.style.transform;
    let idx = 0;
    const match = currentTransform.match(/-?(\d+)%/);
    if (match) idx = parseInt(match[1]) / 100;
    if (dir === 'prev') idx--;
    else idx++;
    if (idx < 0) idx = total - 1;
    if (idx >= total) idx = 0;
    goToSlide(trackId, dotsId, thumbsId, counterId, idx);
}

function goToSlide(trackId, dotsId, thumbsId, counterId, idx) {
    const track = document.getElementById(trackId);
    if (!track) return;
    const dots = document.getElementById(dotsId);
    const thumbs = document.getElementById(thumbsId);
    const counter = document.getElementById(counterId);

    track.style.transform = 'translateX(-' + (idx * 100) + '%)';

    if (dots) {
        Array.from(dots.children).forEach((d, i) => {
            d.classList.toggle('active', i === idx);
        });
    }

    if (thumbs) {
        Array.from(thumbs.children).forEach((t, i) => {
            t.classList.toggle('active', i === idx);
        });
        const activeThumb = thumbs.children[idx];
        if (activeThumb) {
            const thumbRect = activeThumb.getBoundingClientRect();
            const thumbsRect = thumbs.getBoundingClientRect();
            const delta = (thumbRect.left - thumbsRect.left) - (thumbs.clientWidth - thumbRect.width) / 2;
            thumbs.scrollTo({
                left: thumbs.scrollLeft + delta,
                behavior: prefersReducedMotion ? 'auto' : 'smooth'
            });
        }
    }

    if (counter) counter.textContent = (idx + 1) + ' / ' + track.children.length;

    activateSlide(track, idx);

    const carousel = track.closest('.inst-carousel');
    if (carousel && carousel.dataset.autoplayOn === '1' && carousel.dataset.paused !== '1') {
        startCertAutoplay(carousel.id, trackId, dotsId, thumbsId, counterId, track.children.length);
    }
}

function currentIndexFromTrack(track) {
    if (!track) return 0;
    const match = track.style.transform.match(/-?(\d+)%/);
    return match ? parseInt(match[1]) / 100 : 0;
}

function activateSlide(track, idx) {
    Array.from(track.children).forEach((slide, i) => {
        slide.classList.toggle('is-active', i === idx);

        if (slide.dataset.type !== 'application/pdf') return;

        const isActive = i === idx;
        const existing = slide.querySelector('embed[data-lazy]');
        const placeholder = slide.querySelector('.pdf-placeholder');

        if (isActive) {
            if (!existing) {
                const embed = document.createElement('embed');
                embed.setAttribute('data-lazy', '1');
                embed.type = 'application/pdf';
                embed.src = slide.dataset.src + '#toolbar=0';
                embed.addEventListener('click', () => openLightbox(slide.dataset.src, 'application/pdf'));
                const label = slide.querySelector('.slide-file-label');
                slide.insertBefore(embed, label || null);
            }
            if (placeholder) placeholder.style.display = 'none';
        } else {
            if (existing) existing.remove();
            if (placeholder) placeholder.style.display = '';
        }
    });
}

function certProgressBar(carousel) {
    return carousel ? carousel.querySelector('.inst-carousel-progress-bar') : null;
}

function runCertProgress(carousel) {
    const bar = certProgressBar(carousel);
    if (!bar) return;
    bar.classList.remove('is-running', 'is-paused');
    bar.style.animationDuration = CERT_AUTOPLAY_MS + 'ms';
    void bar.offsetWidth;
    bar.classList.add('is-running');
}

function stopCertAutoplay(carouselId) {
    if (certAutoplayTimers.has(carouselId)) {
        clearInterval(certAutoplayTimers.get(carouselId));
        certAutoplayTimers.delete(carouselId);
    }
}

function pauseCertAutoplay(carouselId) {
    const carousel = document.getElementById(carouselId);
    if (!carousel) return;
    carousel.dataset.paused = '1';
    stopCertAutoplay(carouselId);
    const bar = certProgressBar(carousel);
    if (bar) bar.classList.add('is-paused');
}

function resumeCertAutoplay(carouselId, trackId, dotsId, thumbsId, counterId, total) {
    const carousel = document.getElementById(carouselId);
    if (!carousel) return;
    carousel.dataset.paused = '0';
    startCertAutoplay(carouselId, trackId, dotsId, thumbsId, counterId, total);
}

function startCertAutoplay(carouselId, trackId, dotsId, thumbsId, counterId, total) {
    if (total < 2 || prefersReducedMotion) return;
    const carousel = document.getElementById(carouselId);
    if (!carousel || carousel.dataset.paused === '1') return;

    stopCertAutoplay(carouselId);
    const timer = setInterval(() => {
        if (document.hidden || lightbox.classList.contains('active')) return;
        if (carousel.dataset.paused === '1') return;
        showSlideC(trackId, dotsId, thumbsId, counterId, total, 'next');
    }, CERT_AUTOPLAY_MS);
    certAutoplayTimers.set(carouselId, timer);
    carousel.dataset.autoplayOn = '1';

    if (!carousel.dataset.autoplayBound) {
        carousel.dataset.autoplayBound = '1';
        carousel.addEventListener('mouseenter', () => pauseCertAutoplay(carouselId));
        carousel.addEventListener('mouseleave', () => resumeCertAutoplay(carouselId, trackId, dotsId, thumbsId, counterId, total));
        carousel.addEventListener('focusin', () => pauseCertAutoplay(carouselId));
        carousel.addEventListener('focusout', () => resumeCertAutoplay(carouselId, trackId, dotsId, thumbsId, counterId, total));
        carousel.addEventListener('pointerdown', (e) => {
            carousel.dataset.pointerType = e.pointerType;
            pauseCertAutoplay(carouselId);
        });
        carousel.addEventListener('pointerup', () => {
            if (carousel.dataset.pointerType !== 'mouse') {
                resumeCertAutoplay(carouselId, trackId, dotsId, thumbsId, counterId, total);
            }
        });
        carousel.addEventListener('pointercancel', () => {
            if (carousel.dataset.pointerType !== 'mouse') {
                resumeCertAutoplay(carouselId, trackId, dotsId, thumbsId, counterId, total);
            }
        });
    }

    runCertProgress(carousel);
}

// ---- NAVEGACION / UI ----
const navbar = document.getElementById('navbar');
const navMenu = document.getElementById('navMenu');
const navToggle = document.getElementById('navToggle');
const navLinks = Array.from(document.querySelectorAll('.nav-link'));

if (navbar) {
    const onScroll = () => navbar.classList.toggle('scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
}

if (navToggle && navMenu) {
    const closeMenu = () => {
        navMenu.classList.remove('open');
        navToggle.classList.remove('open');
        navToggle.setAttribute('aria-expanded', 'false');
    };
    navToggle.addEventListener('click', () => {
        const open = navMenu.classList.toggle('open');
        navToggle.classList.toggle('open', open);
        navToggle.setAttribute('aria-expanded', String(open));
    });
    navLinks.forEach((link) => link.addEventListener('click', closeMenu));
    document.addEventListener('click', (e) => {
        if (navMenu.classList.contains('open') && !navMenu.contains(e.target) && !navToggle.contains(e.target)) closeMenu();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
}

// ---- SCROLL REVEAL ----
document.documentElement.classList.add('js');
const revealEls = Array.from(document.querySelectorAll('.reveal'));
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach((el) => el.classList.add('is-visible'));
} else {
    const revealObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                entry.target.classList.add('is-visible');
                revealObserver.unobserve(entry.target);
            }
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach((el) => revealObserver.observe(el));
}

// ---- ENLACE ACTIVO ----
const sections = Array.from(document.querySelectorAll('section[id], header[id]'));
if ('IntersectionObserver' in window && sections.length) {
    const sectionObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const id = entry.target.getAttribute('id');
            navLinks.forEach((link) => {
                link.classList.toggle('active', link.getAttribute('href') === '#' + id);
            });
        });
    }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });
    sections.forEach((section) => sectionObserver.observe(section));
}

// ---- ANO FOOTER ----
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

// ---- CARRUSEL DE HABILIDADES ----
const skillsCarousel = document.getElementById('skillsCarousel');
const skillsTrack = document.getElementById('skillsTrack');
const skillsDots = document.getElementById('skillsDots');
const skillsPrev = document.getElementById('skillsPrev');
const skillsNext = document.getElementById('skillsNext');

if (skillsCarousel && skillsTrack && skillsDots) {
    const skillsSlides = Array.from(skillsTrack.children);
    const skillsTotal = skillsSlides.length;
    const skillsDelay = 6000;
    const skillsReduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let skillsIndex = 0;
    let skillsTimer = null;
    let skillsHover = false;

    const dots = skillsSlides.map((_, i) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'skills-dot' + (i === 0 ? ' active' : '');
        dot.setAttribute('aria-label', 'Sección ' + (i + 1));
        dot.addEventListener('click', () => {
            goToSkill(i);
            restartSkills();
        });
        skillsDots.appendChild(dot);
        return dot;
    });

    function goToSkill(i) {
        skillsIndex = (i + skillsTotal) % skillsTotal;
        skillsTrack.style.transform = 'translateX(-' + (skillsIndex * 100) + '%)';
        dots.forEach((dot, k) => dot.classList.toggle('active', k === skillsIndex));
    }

    function nextSkill() {
        goToSkill(skillsIndex + 1);
    }

    function prevSkill() {
        goToSkill(skillsIndex - 1);
    }

    function stopSkills() {
        if (skillsTimer) {
            clearInterval(skillsTimer);
            skillsTimer = null;
        }
    }

    function startSkills() {
        stopSkills();
        if (skillsReduce || skillsHover) return;
        skillsTimer = setInterval(nextSkill, skillsDelay);
    }

    function restartSkills() {
        stopSkills();
        startSkills();
    }

    if (skillsPrev) skillsPrev.addEventListener('click', () => { prevSkill(); restartSkills(); });
    if (skillsNext) skillsNext.addEventListener('click', () => { nextSkill(); restartSkills(); });

    skillsCarousel.addEventListener('mouseenter', () => { skillsHover = true; stopSkills(); });
    skillsCarousel.addEventListener('mouseleave', () => { skillsHover = false; startSkills(); });
    skillsCarousel.addEventListener('focusin', stopSkills);
    skillsCarousel.addEventListener('focusout', startSkills);
    document.addEventListener('visibilitychange', () => { document.hidden ? stopSkills() : startSkills(); });

    let dragStartX = 0;
    let dragDeltaX = 0;
    let dragging = false;

    skillsCarousel.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        dragging = true;
        dragStartX = e.clientX;
        dragDeltaX = 0;
        skillsCarousel.classList.add('dragging');
        skillsTrack.style.transition = 'none';
        stopSkills();
        if (skillsCarousel.setPointerCapture) {
            skillsCarousel.setPointerCapture(e.pointerId);
        }
    });

    skillsCarousel.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        dragDeltaX = e.clientX - dragStartX;
        const base = -skillsIndex * 100;
        const moved = (dragDeltaX / skillsCarousel.clientWidth) * 100;
        skillsTrack.style.transform = 'translateX(' + (base + moved) + '%)';
    });

    function endSkillsDrag() {
        if (!dragging) return;
        dragging = false;
        skillsCarousel.classList.remove('dragging');
        skillsTrack.style.transition = '';
        const threshold = skillsCarousel.clientWidth * 0.15;
        if (dragDeltaX <= -threshold) goToSkill(skillsIndex + 1);
        else if (dragDeltaX >= threshold) goToSkill(skillsIndex - 1);
        else goToSkill(skillsIndex);
        dragDeltaX = 0;
        startSkills();
    }

    skillsCarousel.addEventListener('pointerup', endSkillsDrag);
    skillsCarousel.addEventListener('pointercancel', endSkillsDrag);
    skillsCarousel.addEventListener('pointerleave', endSkillsDrag);

    goToSkill(0);
    startSkills();
}

loadFolders();
    })();
