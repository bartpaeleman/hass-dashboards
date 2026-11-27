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

      const key = getCardKey(card, idx);
      const saved = localStorage.getItem(key);
      if (saved === '1') card.classList.add('collapsed');
      else if (saved === '0') card.classList.remove('collapsed');

      title.addEventListener('click', (e) => {
        if (e.target.closest('button, a, input, select')) return;
        card.classList.toggle('collapsed');
        localStorage.setItem(key, card.classList.contains('collapsed') ? '1' : '0');
      });
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindCollapsible();
    const obs = new MutationObserver(bindCollapsible);
    obs.observe(document.body, { childList: true, subtree: true });
  });
})();
