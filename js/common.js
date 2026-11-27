/* Gedeelde HASS dashboard logica: inklapbare secties met localStorage-persistentie */
(function () {
  function getCardKey(card, idx) {
    const id = card.id || `card-${idx}`;
    return `hass_collapse:${window.location.pathname}:${id}`;
  }

  function bindCollapsible() {
    document.querySelectorAll('.card > .card-title, .card > .card-head').forEach((title, idx) => {
      if (title.dataset.collapseBound) return;
      title.dataset.collapseBound = '1';
      const card = title.closest('.card');
      if (!card) return;

      const toggle = document.createElement('span');
      toggle.className = 'collapse-toggle';
      toggle.setAttribute('role', 'button');
      toggle.setAttribute('tabindex', '0');
      toggle.setAttribute('aria-label', 'Sectie in- of uitklappen');
      title.appendChild(toggle);

      const key = getCardKey(card, idx);
      const saved = localStorage.getItem(key);
      if (saved === '1') card.classList.add('collapsed');
      else if (saved === '0') card.classList.remove('collapsed');

      toggle.setAttribute('aria-expanded', String(!card.classList.contains('collapsed')));

      const toggleCollapse = (e) => {
        e.stopPropagation();
        card.classList.toggle('collapsed');
        const isCollapsed = card.classList.contains('collapsed');
        toggle.setAttribute('aria-expanded', String(!isCollapsed));
        localStorage.setItem(key, isCollapsed ? '1' : '0');
      };

      toggle.addEventListener('click', toggleCollapse);
      toggle.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleCollapse(e);
        }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindCollapsible();
    const obs = new MutationObserver(bindCollapsible);
    obs.observe(document.body, { childList: true, subtree: true });
  });
})();
