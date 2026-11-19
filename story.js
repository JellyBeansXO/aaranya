/* Our Story — scroll reveals, gentle parallax, header state */
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));

  const top = document.querySelector('.top');
  const par = [...document.querySelectorAll('[data-speed]')];
  let ticking = false;
  function update() {
    ticking = false;
    top.classList.toggle('solid', scrollY > 60);
    if (reduce) return;
    const vh = innerHeight;
    for (const img of par) {
      const box = img.parentElement.getBoundingClientRect();
      if (box.bottom < -100 || box.top > vh + 100) continue;
      const p = (box.top + box.height / 2 - vh / 2) / vh;   // -1 … 1 across the viewport
      img.style.transform = `translate3d(0, ${(-p * +img.dataset.speed * 100 - 8).toFixed(2)}%, 0)`;
    }
  }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();
})();
