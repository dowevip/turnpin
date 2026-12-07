if (document.documentElement.lang === 'en' && location.hash === '#zh') {
  location.replace(new URL('./zh/', location.href));
} else {
  const timeline = document.querySelector('.demo-steps');
  const buttons = Array.from(timeline?.querySelectorAll('[data-turn]') ?? []);
  const steps = buttons.map((button) => ({
    button,
    panel: document.getElementById(button.getAttribute('aria-controls')),
  }));

  if (steps.length > 0 && steps.every(({ panel }) => panel)) {
    for (const { button } of steps) {
      button.disabled = false;
      button.addEventListener('click', () => {
        for (const step of steps) {
          const selected = step.button === button;
          step.button.setAttribute('aria-pressed', String(selected));
          step.panel.hidden = !selected;
        }
      });
    }
  }
}
