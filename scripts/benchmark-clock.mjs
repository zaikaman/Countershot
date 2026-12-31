/* global window, document, performance, location, requestAnimationFrame */
export function startClock(element, marker) {
  const clock = window;
  delete clock.measurement;
  performance.clearResourceTimings();
  element.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted) return;
      const start = performance.now();
      const detect = () => {
        if (performance.now() - start > 60000) return;
        const item = Array.from(document.querySelectorAll('.cs-wish-item')).find((row) =>
          row.textContent?.includes(marker),
        );
        const label = item?.querySelector('.cs-wish-state');
        const state = label?.textContent;
        const observed =
          state === 'Waiting for a reply'
            ? 'review'
            : state === "This view isn't available" &&
                Array.from(item.querySelectorAll('button')).some((b) => b.textContent === 'Finish here')
              ? 'miss'
              : /unavailable|access required|different interval|could not complete/i.test(state ?? '')
                ? 'failed'
                : null;
        if (
          !observed ||
          !label?.getClientRects().length ||
          !label.checkVisibility({ visibilityProperty: true, opacityProperty: true })
        ) {
          requestAnimationFrame(detect);
          return;
        }
        requestAnimationFrame(() => {
          const end = performance.now();
          const timing = performance
            .getEntriesByName(location.origin + '/api/wishes', 'resource')
            .filter((entry) => entry.startTime >= start && entry.duration > 0)
            .at(-1);
          clock.measurement = {
            observed,
            elapsedMs: end - start,
            renderMs: timing ? end - timing.responseEnd : -1,
          };
        });
      };
      requestAnimationFrame(detect);
    },
    { capture: true, once: true },
  );
}
