import { STAGES, type Stage } from "./stages";

/** Each text in English and Spanish; the theme's Liquid picks one, so the page follows the store's language. */
type Text = readonly [en: string, es: string];

const STAGE_TEXT: Record<Stage, Text> = {
  confirmed: ["Order confirmed", "Pedido confirmado"],
  shipped: ["Shipped", "Enviado"],
  in_transit: ["In transit", "En camino"],
  out_for_delivery: ["Out for delivery", "En reparto"],
  delivered: ["Delivered", "Entregado"],
};

const text = ([en, es]: Text) => `{% if request.locale.iso_code == 'es' %}${es}{% else %}${en}{% endif %}`;

const STYLE = `<style>
.track { --forest: #0F4229; --ink: #13241A; --rule: #E6DFCF; max-width: 640px; margin: 0 auto; padding: 48px 16px; color: var(--ink); }
.track h1 { color: var(--forest); margin: 0 0 12px; }
.track p { margin: 0 0 24px; }
.track__form { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; margin-bottom: 32px; }
.track__field { flex: 1 1 260px; display: grid; gap: 6px; font-weight: 600; }
.track__field input { box-sizing: border-box; width: 100%; min-height: 48px; padding: 0 14px; border: 1px solid #7D8A82; border-radius: 8px; background: #fff; color: inherit; font: inherit; font-weight: 400; }
.track__form button { min-height: 48px; padding: 0 24px; border: 0; border-radius: 8px; background: var(--forest); color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
.track__steps { list-style: none; margin: 0; padding: 0; }
.track__steps li { position: relative; padding: 0 0 24px 40px; color: #4F5E55; }
.track__steps li::before { content: ''; position: absolute; left: 0; top: 0; box-sizing: border-box; width: 24px; height: 24px; border: 2px solid var(--rule); border-radius: 50%; background: #fff; }
.track__steps li:not(:last-child)::after { content: ''; position: absolute; left: 11px; top: 24px; bottom: 0; width: 2px; background: var(--rule); }
.track__steps .is-done { color: var(--ink); }
.track__steps .is-done::before { border-color: var(--forest); background: var(--forest); }
.track__steps [aria-current] { font-weight: 700; }
.track__steps [aria-current]::before { background: #C6F25E; }
</style>`;

function steps(stage: Stage): string {
  const current = STAGES.indexOf(stage);
  const items = STAGES.map((item, index) => {
    const attributes = `${index <= current ? ' class="is-done"' : ""}${index === current ? ' aria-current="step"' : ""}`;
    return `<li${attributes}>${text(STAGE_TEXT[item])}</li>`;
  });
  return `<ol class="track__steps">${items.join("")}</ol>`;
}

/**
 * Liquid for the public tracking page, rendered inside the store's theme. The visitor's text is never
 * printed back: it could carry HTML or Liquid.
 */
export function trackingPage(result: { searched: boolean; stage: Stage | null }): string {
  let outcome = "";
  if (result.stage) outcome = steps(result.stage);
  else if (result.searched) {
    outcome = `<p role="alert">${text([
      "We can't find that number. Copy it from the shipping email.",
      "No encontramos ese número. Cópialo del correo de envío.",
    ])}</p>`;
  }
  return `${STYLE}
<div class="track">
  <h1>${text(["Track your order", "Sigue tu pedido"])}</h1>
  <p>${text([
    "Demo store: deliveries are simulated and nothing ships.",
    "Tienda de demostración: las entregas son simuladas y no se envía nada.",
  ])}</p>
  <form class="track__form" method="get">
    <label class="track__field">${text(["Tracking number", "Número de seguimiento"])}
      <input name="number" required maxlength="40" autocomplete="off" placeholder="VB1043-9F2C41D07A">
    </label>
    <button type="submit">${text(["Track order", "Seguir pedido"])}</button>
  </form>
  ${outcome}
</div>`;
}
