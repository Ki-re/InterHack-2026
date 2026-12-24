// Hooks of styles/design.css: `html.motion` while motion is allowed, `html.live` after the first click.
export function startMotion() {
  const root = document.documentElement;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const apply = () => root.classList.toggle("motion", !reduce.matches);

  apply();
  reduce.addEventListener("change", apply);
  // Capture, so the class is there before any click handler runs.
  document.addEventListener("click", () => root.classList.add("live"), { capture: true, once: true });
}
