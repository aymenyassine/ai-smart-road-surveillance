(() => {
  const slides = [...document.querySelectorAll('.slide')];
  const previousButton = document.getElementById('previous-button');
  const nextButton = document.getElementById('next-button');
  const currentLabel = document.getElementById('current-slide');
  const totalLabel = document.getElementById('total-slides');
  const progress = document.getElementById('progress-bar');
  const sectionLabel = document.getElementById('section-label');
  const timeLabel = document.getElementById('slide-time');
  const notesButton = document.getElementById('notes-button');
  const notesPanel = document.getElementById('notes-panel');
  const notesContent = document.getElementById('notes-content');
  const fullscreenButton = document.getElementById('fullscreen-button');
  let index = 0;
  let notesOpen = false;
  let touchStartX = 0;

  totalLabel.textContent = String(slides.length).padStart(2, '0');

  function showSlide(nextIndex, { updateHash = true } = {}) {
    const previousIndex = index;
    index = Math.max(0, Math.min(slides.length - 1, nextIndex));
    slides.forEach((slide, slideIndex) => {
      const active = slideIndex === index;
      slide.classList.toggle('active', active);
      slide.classList.remove('enter-forward', 'enter-backward');
      slide.setAttribute('aria-hidden', String(!active));
      if (active) slide.scrollTop = 0;
    });

    const slide = slides[index];
    if (previousIndex !== index) {
      void slide.offsetWidth;
      slide.classList.add(index > previousIndex ? 'enter-forward' : 'enter-backward');
    }
    currentLabel.textContent = String(index + 1).padStart(2, '0');
    sectionLabel.textContent = slide.dataset.title.toLocaleUpperCase('fr-FR');
    timeLabel.textContent = slide.dataset.time || '1:00';
    progress.style.width = `${((index + 1) / slides.length) * 100}%`;
    previousButton.disabled = index === 0;
    nextButton.disabled = index === slides.length - 1;
    notesContent.textContent = slide.querySelector('.speaker-notes')?.textContent.trim() || '';
    if (updateHash && location.hash !== `#slide-${index + 1}`) location.hash = `slide-${index + 1}`;
    document.title = `${slide.dataset.title} · AI Smart Road Surveillance`;
  }

  function toggleNotes(force) {
    notesOpen = typeof force === 'boolean' ? force : !notesOpen;
    notesPanel.hidden = !notesOpen;
    notesButton.classList.toggle('is-active', notesOpen);
    notesButton.setAttribute('aria-pressed', String(notesOpen));
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.();
    }
  }

  previousButton.addEventListener('click', () => showSlide(index - 1));
  nextButton.addEventListener('click', () => showSlide(index + 1));
  notesButton.addEventListener('click', () => toggleNotes());
  fullscreenButton.addEventListener('click', toggleFullscreen);
  window.addEventListener('hashchange', () => {
    const hashIndex = Number(location.hash.match(/^#slide-(\d+)$/)?.[1]);
    if (Number.isFinite(hashIndex) && hashIndex > 0 && hashIndex !== index + 1) showSlide(hashIndex - 1, { updateHash: false });
  });
  document.addEventListener('fullscreenchange', () => {
    fullscreenButton.classList.toggle('is-active', Boolean(document.fullscreenElement));
  });

  document.addEventListener('keydown', (event) => {
    if (document.getElementById('image-viewer')?.open) return;
    const target = event.target;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
    if (event.key === ' ' && target instanceof HTMLElement && target.closest('button, a')) return;

    if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
      event.preventDefault();
      showSlide(index + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      event.preventDefault();
      showSlide(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      showSlide(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      showSlide(slides.length - 1);
    } else if (event.key.toLowerCase() === 'n') {
      toggleNotes();
    } else if (event.key.toLowerCase() === 'f') {
      toggleFullscreen();
    } else if (event.key === 'Escape') {
      toggleNotes(false);
    }
  });

  document.addEventListener('touchstart', (event) => {
    touchStartX = event.changedTouches[0]?.screenX || 0;
  }, { passive: true });
  document.addEventListener('touchend', (event) => {
    if (document.getElementById('image-viewer')?.open) return;
    const distance = (event.changedTouches[0]?.screenX || 0) - touchStartX;
    if (Math.abs(distance) > 70) showSlide(index + (distance < 0 ? 1 : -1));
  }, { passive: true });

  const requestedSlide = Number(location.hash.match(/^#slide-(\d+)$/)?.[1]);
  showSlide(Number.isFinite(requestedSlide) && requestedSlide > 0 ? requestedSlide - 1 : 0, { updateHash: false });
})();

(() => {
 const viewer = document.getElementById('image-viewer');
 const close = document.getElementById('close-image');
 const preview = viewer.querySelector('img');
 document.querySelectorAll('.slide figure img').forEach(img => {
  img.tabIndex = 0;
  img.setAttribute('role', 'button');
  img.setAttribute('aria-label', 'Agrandir : ' + img.alt);
  const open = () => { preview.src = img.src; preview.alt = img.alt; viewer.querySelector('p').textContent = img.alt; viewer.showModal(); };
  img.addEventListener('click', open);
  img.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); open(); } });
 });
 close.addEventListener('click', () => viewer.close());
 viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
})();

// Keep each technology identifiable if its external logo cannot load.
document.querySelectorAll('.tech-logo img').forEach(img => {
 const fallback = () => img.parentElement.classList.add('logo-unavailable');
 img.addEventListener('error', fallback);
 if (img.complete && img.naturalWidth === 0) fallback();
});
