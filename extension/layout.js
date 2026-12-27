// Try the original, roomy layout first. Measure actual wrapping at each step
// so a long translation or custom limit only takes the space it needs.
export function fitSpacing(height, maximum, measure) {
  if (measure(maximum) <= height) return maximum;
  if (measure(0) >= height) return 0;
  let low = 0, high = maximum;
  for (let i = 0; i < 8; i++) {
    const mid = (low + high) / 2;
    if (measure(mid) <= height) low = mid;
    else high = mid;
  }
  return low;
}

export function fitPanel(popup) {
  const body = document.body;
  let lastWidth, lastHeight, lastLimit, frame;
  function fit() {
    frame = undefined;
    // The popup sizes itself to the content. Using its current innerHeight
    // would prevent it from expanding when a setting adds a row.
    const limit = (popup ? 600 : window.innerHeight) - 1;
    const rect = body.getBoundingClientRect();
    if (rect.width === lastWidth && rect.height === lastHeight && limit === lastLimit) return;

    const apply = space => body.style.setProperty('--space',space+'px');
    const space = fitSpacing(limit, popup ? 3 : 10, value => {
      apply(value);
      return body.getBoundingClientRect().height;
    });
    apply(space);
    const fitted = body.getBoundingClientRect();
    lastHeight = fitted.height;
    lastWidth = fitted.width;
    lastLimit = limit;
  }
  function schedule() {
    if (frame == null) frame = requestAnimationFrame(fit);
  }
  fit();
  new ResizeObserver(schedule).observe(body,{box:'border-box'});
  if (!popup) window.addEventListener('resize',schedule);
}
