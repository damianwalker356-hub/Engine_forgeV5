export class Topbar {
  constructor(store) {
    this.store = store;
  }

  bind() {
    const year = document.getElementById("familyYear");
    const family = document.getElementById("familyName");
    const variant = document.getElementById("variantName");
    const updateIdentity = () => {
      this.store.set({
        year: finiteNumber(year.value, 2026),
        familyName: family.value.trim().slice(0, 40) || "Engine Family",
        variantName: variant.value.trim().slice(0, 40) || "Variant 1",
      });
    };
    family.addEventListener("change", updateIdentity);
    variant.addEventListener("change", updateIdentity);
    year.addEventListener("change", updateIdentity);
    document.querySelectorAll("[data-action]").forEach((button) => {
      button.addEventListener("click", () => this.handleAction(button.dataset.action));
    });
  }

  sync(spec) {
    document.getElementById("familyYear").value = spec.year;
    document.getElementById("familyName").value = spec.familyName;
    document.getElementById("variantName").value = spec.variantName;
  }

  handleAction(action) {
    if (action === "year-prev" || action === "year-next") {
      const year = document.getElementById("familyYear");
      year.value = String(finiteNumber(year.value, 2026) + (action === "year-next" ? 1 : -1));
      year.dispatchEvent(new Event("change"));
    } else if (action === "variant-prev" || action === "variant-next") {
      const variant = document.getElementById("variantName");
      const match = variant.value.match(/(.*?)(\d+)$/);
      if (match) {
        const number = Number(match[2]) + (action === "variant-next" ? 1 : -1);
        variant.value = `${match[1]}${Math.max(1, number)}`;
      } else {
        variant.value = action === "variant-next" ? "Variant 2" : "Variant 1";
      }
      variant.dispatchEvent(new Event("change"));
    } else {
      window.dispatchEvent(new CustomEvent("engineforge:action", { detail: { action } }));
    }
  }
}

function finiteNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}
