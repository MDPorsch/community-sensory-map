// Navigation disclosure for narrow screens (progressive enhancement). Without JavaScript the links are always visible.
// A plain disclosure, not a modal: no focus trap, no overlay. Escape closes it and returns focus to the button.
const header = document.getElementById('site-header');
const toggle = document.getElementById('menu-toggle');

if (header && toggle instanceof HTMLButtonElement) {
  const isOpen = (): boolean => toggle.getAttribute('aria-expanded') === 'true';
  const set = (open: boolean): void => {
    header.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };

  toggle.addEventListener('click', () => set(!isOpen()));

  header.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) {
      set(false);
      toggle.focus();
    }
  });

  // If the window grows wide enough that the links are always shown, reset the state so it never goes stale.
  window.matchMedia('(min-width: 40rem)').addEventListener('change', (m) => {
    if (m.matches) set(false);
  });
}
