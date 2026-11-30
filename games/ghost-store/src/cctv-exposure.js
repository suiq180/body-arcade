export function createCctvExposure(duration = 1000) {
  let started = null;
  return {
    reset() { started = null; },
    update(visible, inView, time) {
      if (started === null && visible && inView) started = time;
      return visible && inView && started !== null && time - started < duration;
    },
    remaining(time) {
      return started === null ? 0 : Math.max(0, duration - (time - started));
    }
  };
}
