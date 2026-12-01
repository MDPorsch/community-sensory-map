/* Runs before first paint (same-origin, no inline script): marks JS as available and restores the saved appearance. */
(function () {
  var root = document.documentElement;
  root.classList.remove('no-js');
  root.classList.add('js');
  try {
    var t = localStorage.getItem('sm-theme');
    if (t === 'light' || t === 'dark' || t === 'contrast') root.setAttribute('data-theme', t);
  } catch (e) { /* storage blocked: follow the system setting */ }
})();
