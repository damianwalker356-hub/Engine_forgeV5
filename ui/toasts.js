let toastTimer = 0;

export function showToast(message, duration = 2600) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.add("hidden"), duration);
}

export function showBrokenPart(part) {
  const banner = document.getElementById("brokenBanner");
  if (!banner) return;
  const name = part?.name || part?.part || "Component";
  const cylinder = Number.isInteger(part?.cylinderIndex) ? ` in cylinder ${part.cylinderIndex + 1}` : "";
  banner.textContent = `${name}${cylinder} failed. Reduce load or upgrade the affected component.`;
  banner.classList.remove("hidden");
}

export function clearBrokenBanner() {
  document.getElementById("brokenBanner")?.classList.add("hidden");
}
