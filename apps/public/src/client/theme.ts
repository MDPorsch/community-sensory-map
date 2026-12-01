// Appearance control (progressive enhancement). Only the appearance choice is stored, in localStorage,
// and storage being blocked is handled silently. No analytics, no preference logging.
const KEY = 'sm-theme';
const VALID = ['light', 'dark', 'contrast'] as const;
type Theme = (typeof VALID)[number];

function stored(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return (VALID as readonly string[]).includes(v ?? '') ? (v as Theme) : null;
  } catch {
    return null;
  }
}

function apply(value: string): void {
  const root = document.documentElement;
  if ((VALID as readonly string[]).includes(value)) root.setAttribute('data-theme', value);
  else root.removeAttribute('data-theme');
  try {
    if (value === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, value);
  } catch {
    /* storage unavailable: the choice still applies for this page view */
  }
}

const select = document.getElementById('theme');
if (select instanceof HTMLSelectElement) {
  select.value = stored() ?? 'system';
  select.addEventListener('change', () => apply(select.value));
}
