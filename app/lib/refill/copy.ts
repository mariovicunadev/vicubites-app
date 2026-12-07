/**
 * Every string staff see on the Refill Radar page, in English and Spanish.
 * Client-safe: no `.server` imports. Both locales are checked against the
 * same `RefillCopy` interface, so a missing key fails the typecheck.
 */

import type { RowProblem } from "./row-outcome";

export type RefillLocale = "en" | "es";

/** One channel's run as a short line: only the counters that are not zero. */
function runSummary(channel: string, parts: [number, string][], none: string): string {
  const shown = parts.filter(([count]) => count > 0).map(([count, label]) => `${count} ${label}`);
  return `${channel}: ${shown.length > 0 ? shown.join(" · ") : none}.`;
}

/** Maps any `es*` language tag to Spanish and everything else to English. */
export function resolveRefillLocale(value: string | null | undefined): RefillLocale {
  return /^es(?:[-_]|$)/i.test(value?.trim() ?? "") ? "es" : "en";
}

/** First tag of an `Accept-Language` header that names a supported language, else `en`. */
export function localeFromAcceptLanguage(header: string | null | undefined): RefillLocale {
  const first = header?.split(",")[0]?.split(";")[0];
  return resolveRefillLocale(first);
}

const INTL_TAGS: Record<RefillLocale, string> = { en: "en-US", es: "es-ES" };

/** `Nov 20, 2026` (en) or `20 nov 2026` (es). Accepts `YYYY-MM-DD` or a Date; always UTC. */
export function formatDate(locale: RefillLocale, value: string | Date): string {
  const date = typeof value === "string" ? new Date(`${value.slice(0, 10)}T00:00:00Z`) : value;
  return new Intl.DateTimeFormat(INTL_TAGS[locale], { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(date)
    .replace(/\./g, "");
}

/** `1,234` (en) or `1.234` (es): Spanish groups from four digits only with `always`. */
export function formatNumber(locale: RefillLocale, value: number): string {
  return new Intl.NumberFormat(INTL_TAGS[locale], { useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(value);
}

/** The app's own validation failures when sending one reminder; the page maps them to text. */
export type SendErrorCode = "invalid_customer" | "invalid_species" | "not_due";

export type ChannelKey = "KLAVIYO" | "FLOW";
export type OutcomeKey = "send" | "already_sent" | "opted_out" | "no_email" | "not_subscribed" | "channel_off" | "not_due";

/** Counters of one channel in a run (same shape as `ReminderRun`). */
export interface RunCounts {
  sent: number;
  alreadySent: number;
  optedOut: number;
  noEmail: number;
  notSubscribed: number;
  failed: number;
}

export interface RefillCopy {
  locale: RefillLocale;
  heading: string;
  actions: { rewrite: string; rebuild: string };
  banners: {
    missingTitle: string;
    missingBody: (definitions: string) => string;
    rewrittenTitle: string;
    rewrittenBody: (count: number) => string;
    errorTitle: string;
    rebuildFailedTitle: string;
    rebuildFailedBody: (code: string) => string;
    rebuildRunningTitle: string;
    rebuildRunningBody: string;
  };
  empty: { title: string; body: string };
  sections: {
    dueHeading: (days: number) => string;
    dueNone: string;
    laterHeading: string;
    laterNone: string;
  };
  table: {
    customer: string;
    pet: string;
    lastOrder: string;
    runsOut: string;
    basis: string;
    reminder: string;
    actions: string;
    customerLink: (adminId: string) => string;
    optedOutBadge: string;
  };
  filter: {
    label: string;
    hide: string;
    show: string;
    only: string;
    /** Below the filter: how many customers turned reminders off and what the current choice does with them. */
    note: (count: number, filter: "hide" | "show" | "only") => string;
  };
  /** Messages for `SendErrorCode`; other errors (Shopify, Klaviyo, Flow) show as raw text. */
  errors: Record<SendErrorCode, string>;
  species: Record<"dog" | "cat", string>;
  basis: Record<"estimate" | "cadence", string>;
  dueLabel: (days: number) => string;
  channels: Record<ChannelKey, string>;
  status: {
    sent: (date: string) => string;
    failed: (error: string) => string;
    skipped: (reason: string) => string;
    notSentYet: string;
    notDue: string;
    line: (channel: string, text: string) => string;
  };
  outcomes: Record<OutcomeKey, string>;
  row: {
    send: string;
    resend: string;
    confirmResend: string;
    cancel: string;
    sendLabel: (adminId: string, pet: string) => string;
    resendLabel: (adminId: string, pet: string) => string;
    confirmLabel: (adminId: string, pet: string) => string;
    cancelLabel: (adminId: string, pet: string) => string;
    /** Announced after a send; the row's badges show the new status. */
    resultSent: string;
    /** Shown when a channel did not deliver. */
    problem: (channel: string, problem: RowProblem) => string;
  };
  preview: {
    button: string;
    close: string;
    heading: string;
    summary: (send: number, skipped: number) => string;
    empty: string;
    columns: { customer: string; pet: string; channel: string; willSend: string; daysLeft: string; outcome: string };
    willSend: Record<ChannelKey, string>;
    daysLeft: (days: number) => string;
  };
  reorders: {
    heading: (days: number) => string;
    repeat: (count: string) => string;
    storefront: (viewed: string, clicked: string, reorders: string) => string;
    pixelOn: string;
    pixelOff: string;
    reconnect: string;
    connect: string;
    note: string;
  };
  reminders: {
    heading: string;
    klaviyoOn: string;
    klaviyoOff: string;
    flowOn: string;
    sendDue: string;
    runLine: (channel: string, counts: RunCounts) => string;
    channelSummary: (channel: string, sent: number, failed: number, lastRun: string | null) => string;
    optedOutCount: (count: number) => string;
    whenTitle: string;
    when: readonly string[];
    oncePerRunOut: string;
    noSchedule: string;
    optedOutRule: string;
    perRowRule: string;
    klaviyoFlowNote: string;
    channelsNote: string;
    setKey: string;
  };
  how: { heading: string; body: (dogKcal: number, catKcal: number, lastRebuild: string) => string };
}

const en: RefillCopy = {
  locale: "en",
  heading: "Refill Radar",
  actions: { rewrite: "Rewrite forecasts", rebuild: "Rebuild from orders" },
  banners: {
    missingTitle: "Customer metafield definitions are missing",
    missingBody: (definitions) =>
      `The store lacks ${definitions}. Reminders, the Reorder button or the refill reward stop working without them. Deploy a new app version that changes those entries in the app configuration, then rewrite forecasts.`,
    rewrittenTitle: "Forecasts rewritten",
    rewrittenBody: (count) => `${count} customers updated from stored purchases. No reminders were sent.`,
    errorTitle: "Refill Radar could not be updated",
    rebuildFailedTitle: "The last rebuild failed",
    rebuildFailedBody: (code) => `Shopify reported ${code}. Rebuild again.`,
    rebuildRunningTitle: "Rebuild in progress",
    rebuildRunningBody: "Reading orders through a bulk operation. Forecasts appear here when it finishes.",
  },
  empty: {
    title: "No forecasts yet",
    body: "Rebuild from orders to forecast when each customer's dry food runs out. New orders update the forecast as they arrive.",
  },
  sections: {
    dueHeading: (days) => `Due within ${days} days`,
    dueNone: "No customer is due soon.",
    laterHeading: "Later",
    laterNone: "Every forecast is due soon.",
  },
  table: {
    customer: "Customer",
    pet: "Pet",
    lastOrder: "Last order",
    runsOut: "Runs out",
    basis: "Basis",
    reminder: "Reminder",
    actions: "Actions",
    customerLink: (adminId) => `Customer ${adminId}`,
    optedOutBadge: "Opted out",
  },
  filter: {
    label: "Customers who turned reminders off",
    hide: "Hide",
    show: "Show",
    only: "Only these",
    note: (count, filter) => {
      if (count === 0) return "No customer has turned reminders off.";
      const customers = `${count} ${count === 1 ? "customer" : "customers"}`;
      if (filter === "hide") return `${customers} turned reminders off: hidden.`;
      if (filter === "only") return `Showing only the ${customers} who turned reminders off.`;
      return `${customers} turned reminders off: shown with the "Opted out" badge.`;
    },
  },
  errors: {
    invalid_customer: "The customer ID is not valid.",
    invalid_species: "The species must be dog or cat.",
    not_due: "No forecast due soon exists for this customer and species.",
  },
  species: { dog: "Dog", cat: "Cat" },
  basis: { estimate: "Estimate (first order)", cadence: "Reorder cadence" },
  dueLabel: (days) => {
    if (days === 0) return "today";
    const unit = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
    return days > 0 ? `in ${unit(days)}` : `${unit(-days)} ago`;
  },
  channels: { KLAVIYO: "Klaviyo", FLOW: "Flow" },
  status: {
    sent: (date) => `Sent (${date})`,
    failed: (error) => `Failed (${error})`,
    skipped: (reason) => `Skipped: ${reason}`,
    notSentYet: "Not sent yet",
    notDue: "Not due",
    line: (channel, text) => `${channel}: ${text}`,
  },
  outcomes: {
    send: "Will send",
    already_sent: "Already sent",
    opted_out: "opted out",
    no_email: "no email address",
    not_subscribed: "not on the email list",
    channel_off: "channel not connected",
    not_due: "Not due",
  },
  row: {
    send: "Send",
    resend: "Resend",
    confirmResend: "Confirm resend",
    cancel: "Cancel",
    sendLabel: (adminId, pet) => `Send reminder to customer ${adminId} for ${pet}`,
    resendLabel: (adminId, pet) => `Resend reminder to customer ${adminId} for ${pet}`,
    confirmLabel: (adminId, pet) => `Confirm resend to customer ${adminId} for ${pet}`,
    cancelLabel: (adminId, pet) => `Cancel resend to customer ${adminId} for ${pet}`,
    resultSent: "Reminder sent.",
    problem: (channel, problem) =>
      ({
        alreadySent: `${channel}: already sent for this run-out date.`,
        optedOut: `${channel}: not sent, the customer turned reminders off.`,
        noEmail: `${channel}: not sent, the customer has no email address.`,
        notSubscribed: `${channel}: not sent, the customer isn't on the email list.`,
        failed: `${channel}: failed. Try again later.`,
      })[problem],
  },
  preview: {
    button: "Preview reminders",
    close: "Close preview",
    heading: "Preview: nothing has been sent",
    summary: (send, skipped) => `${send} would be sent, ${skipped} skipped.`,
    empty: "No reminder is due.",
    columns: {
      customer: "Customer",
      pet: "Pet",
      channel: "Channel",
      willSend: "What would be sent",
      daysLeft: "Days left",
      outcome: "Outcome",
    },
    willSend: { KLAVIYO: 'Klaviyo event "Refill Due"', FLOW: 'Flow trigger "Refill due"' },
    daysLeft: (days) => String(days),
  },
  reorders: {
    heading: (days) => `Reorders, last ${days} days`,
    repeat: (count) => `Dry food reorders from returning customers: ${count}.`,
    storefront: (viewed, clicked, reorders) =>
      `Storefront reminders: browsers that saw one: ${viewed} · clicked Reorder: ${clicked} · reordered after a reminder: ${reorders}.`,
    pixelOn: "Pixel connected",
    pixelOff: "Pixel not connected",
    reconnect: "Reconnect pixel",
    connect: "Connect pixel",
    note: "Reorders come from order webhooks and include every customer. Reminder figures come from the pixel, which loads only for visitors who allow analytics and isn't blocked by their browser, so read them as a minimum. The pixel sends no customer details: views and checkouts are linked by the browser, not by the customer.",
  },
  reminders: {
    heading: "Reminders",
    klaviyoOn: "Klaviyo connected",
    klaviyoOff: "Klaviyo not connected",
    flowOn: "Flow trigger on",
    sendDue: "Send due reminders",
    runLine: (channel, c) =>
      runSummary(channel, [
        [c.sent, "sent"],
        [c.alreadySent, "already sent"],
        [c.optedOut, "turned reminders off"],
        [c.noEmail, "without email"],
        [c.notSubscribed, "not on the email list"],
        [c.failed, "failed"],
      ], "nothing to send"),
    channelSummary: (channel, sent, failed, lastRun) =>
      lastRun
        ? `${channel}: sent ${sent} · failed ${failed} · last run ${lastRun} UTC.`
        : `${channel}: nothing sent yet.`,
    optedOutCount: (count) => `Customers who turned reminders off in checkout: ${count}.`,
    whenTitle: "A reminder goes out in these cases only:",
    when: [
      "A new order of that customer arrives.",
      "A rebuild from orders finishes.",
      'You click "Send due reminders" (every customer due soon).',
      "You click Send or Resend on a row (that customer and pet).",
    ],
    oncePerRunOut: "Each channel sends once per customer, pet and run-out date. Resend sends it again on purpose.",
    noSchedule: "There is no daily schedule yet: nothing is sent unless one of the cases above happens.",
    optedOutRule:
      "Reminders go only to customers on the email list. Refill Radar sends no reminder for customers who turned reminders off, also from the button on a row.",
    perRowRule: "The Send button on a row appears only for customers due within 14 days.",
    klaviyoFlowNote:
      "Klaviyo's flow settings (such as re-entry rules or smart sending) decide whether an email follows the event.",
    channelsNote:
      'Flow: the "Refill due" trigger starts the store\'s own workflows. Klaviyo: one "Refill Due" event, which a Klaviyo flow turns into an email.',
    setKey: " Set KLAVIYO_PRIVATE_KEY (scope events:write) in the app's environment to send Klaviyo events.",
  },
  how: {
    heading: "How forecasts work",
    body: (dog, cat, last) =>
      `With two or more orders, the forecast follows the customer's own reorder cadence (the median days between orders). After a first order it is an estimate from the bag's calories and a reference intake of ${dog} kcal a day for a dog and ${cat} for a cat. Last rebuild: ${last}.`,
  },
};

const es: RefillCopy = {
  locale: "es",
  heading: "Refill Radar",
  actions: { rewrite: "Reescribir previsiones", rebuild: "Reconstruir desde pedidos" },
  banners: {
    missingTitle: "Faltan definiciones de metacampos de cliente",
    missingBody: (definitions) =>
      `A la tienda le faltan ${definitions}. Sin ellas dejan de funcionar los recordatorios, el botón Reordenar o la recompensa de reposición. Despliega una versión nueva de la app que cambie esas entradas en la configuración y reescribe las previsiones.`,
    rewrittenTitle: "Previsiones reescritas",
    rewrittenBody: (count) => `${count} clientes actualizados desde las compras guardadas. No se envió ningún recordatorio.`,
    errorTitle: "No se pudo actualizar Refill Radar",
    rebuildFailedTitle: "La última reconstrucción falló",
    rebuildFailedBody: (code) => `Shopify informó ${code}. Vuelve a reconstruir.`,
    rebuildRunningTitle: "Reconstrucción en curso",
    rebuildRunningBody: "Leyendo los pedidos con una operación masiva. Las previsiones aparecen aquí al terminar.",
  },
  empty: {
    title: "Aún no hay previsiones",
    body: "Reconstruye desde los pedidos para prever cuándo se le acaba el pienso a cada cliente. Los pedidos nuevos actualizan la previsión al llegar.",
  },
  sections: {
    dueHeading: (days) => `Vencen en ${days} días`,
    dueNone: "Ningún cliente vence pronto.",
    laterHeading: "Más adelante",
    laterNone: "Todas las previsiones vencen pronto.",
  },
  table: {
    customer: "Cliente",
    pet: "Mascota",
    lastOrder: "Último pedido",
    runsOut: "Se acaba",
    basis: "Base",
    reminder: "Recordatorio",
    actions: "Acciones",
    customerLink: (adminId) => `Cliente ${adminId}`,
    optedOutBadge: "Sin recordatorios",
  },
  filter: {
    label: "Clientes que desactivaron los recordatorios",
    hide: "Ocultar",
    show: "Mostrar",
    only: "Solo estos",
    note: (count, filter) => {
      if (count === 0) return "Ningún cliente desactivó los recordatorios.";
      const customers = `${count} ${count === 1 ? "cliente desactivó" : "clientes desactivaron"}`;
      if (filter === "hide") return `${customers} los recordatorios: ocultos.`;
      if (filter === "only") return `Solo se muestran los ${count} que desactivaron los recordatorios.`;
      return `${customers} los recordatorios: se muestran con la etiqueta "Sin recordatorios".`;
    },
  },
  errors: {
    invalid_customer: "El ID del cliente no es válido.",
    invalid_species: "La especie debe ser perro o gato.",
    not_due: "No hay ninguna previsión que venza pronto para este cliente y especie.",
  },
  species: { dog: "Perro", cat: "Gato" },
  basis: { estimate: "Estimación (primer pedido)", cadence: "Cadencia de recompra" },
  dueLabel: (days) => {
    if (days === 0) return "hoy";
    const unit = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;
    return days > 0 ? `en ${unit(days)}` : `hace ${unit(-days)}`;
  },
  channels: { KLAVIYO: "Klaviyo", FLOW: "Flow" },
  status: {
    sent: (date) => `Enviado (${date})`,
    failed: (error) => `Falló (${error})`,
    skipped: (reason) => `Omitido: ${reason}`,
    notSentYet: "Aún sin enviar",
    notDue: "No vence",
    line: (channel, text) => `${channel}: ${text}`,
  },
  outcomes: {
    send: "Se enviará",
    already_sent: "Ya enviado",
    opted_out: "sin recordatorios",
    no_email: "sin correo electrónico",
    not_subscribed: "fuera de la lista de email",
    channel_off: "canal no conectado",
    not_due: "No vence",
  },
  row: {
    send: "Enviar",
    resend: "Reenviar",
    confirmResend: "Confirmar reenvío",
    cancel: "Cancelar",
    sendLabel: (adminId, pet) => `Enviar recordatorio al cliente ${adminId} para ${pet}`,
    resendLabel: (adminId, pet) => `Reenviar recordatorio al cliente ${adminId} para ${pet}`,
    confirmLabel: (adminId, pet) => `Confirmar reenvío al cliente ${adminId} para ${pet}`,
    cancelLabel: (adminId, pet) => `Cancelar reenvío al cliente ${adminId} para ${pet}`,
    resultSent: "Recordatorio enviado.",
    problem: (channel, problem) =>
      ({
        alreadySent: `${channel}: ya se envió para esta fecha de agotamiento.`,
        optedOut: `${channel}: no se envió, el cliente desactivó los recordatorios.`,
        noEmail: `${channel}: no se envió, el cliente no tiene correo.`,
        notSubscribed: `${channel}: no se envió, el cliente no está en la lista de email.`,
        failed: `${channel}: falló. Inténtalo de nuevo más tarde.`,
      })[problem],
  },
  preview: {
    button: "Vista previa de recordatorios",
    close: "Cerrar vista previa",
    heading: "Vista previa: no se ha enviado nada",
    summary: (send, skipped) => `Se enviarían ${send}, se omiten ${skipped}.`,
    empty: "No hay ningún recordatorio pendiente.",
    columns: {
      customer: "Cliente",
      pet: "Mascota",
      channel: "Canal",
      willSend: "Qué se enviaría",
      daysLeft: "Días restantes",
      outcome: "Resultado",
    },
    willSend: { KLAVIYO: 'Evento de Klaviyo "Refill Due"', FLOW: 'Disparador de Flow "Refill due"' },
    daysLeft: (days) => String(days),
  },
  reorders: {
    heading: (days) => `Recompras, últimos ${days} días`,
    repeat: (count) => `Recompras de pienso de clientes recurrentes: ${count}.`,
    storefront: (viewed, clicked, reorders) =>
      `Recordatorios en la tienda: navegadores que vieron uno: ${viewed} · pulsaron Reordenar: ${clicked} · recompraron tras un recordatorio: ${reorders}.`,
    pixelOn: "Píxel conectado",
    pixelOff: "Píxel sin conectar",
    reconnect: "Reconectar píxel",
    connect: "Conectar píxel",
    note: "Las recompras vienen de los webhooks de pedidos e incluyen a todos los clientes. Las cifras de recordatorios vienen del píxel, que solo carga para visitantes que permiten analítica y cuyo navegador no lo bloquea, así que léelas como un mínimo. El píxel no envía datos del cliente: las vistas y las compras se enlazan por navegador, no por cliente.",
  },
  reminders: {
    heading: "Recordatorios",
    klaviyoOn: "Klaviyo conectado",
    klaviyoOff: "Klaviyo sin conectar",
    flowOn: "Disparador de Flow activo",
    sendDue: "Enviar recordatorios pendientes",
    runLine: (channel, c) =>
      runSummary(channel, [
        [c.sent, "enviados"],
        [c.alreadySent, "ya enviados"],
        [c.optedOut, "sin recordatorios"],
        [c.noEmail, "sin correo"],
        [c.notSubscribed, "fuera de la lista de email"],
        [c.failed, "fallidos"],
      ], "nada que enviar"),
    channelSummary: (channel, sent, failed, lastRun) =>
      lastRun
        ? `${channel}: enviados ${sent} · fallidos ${failed} · última ejecución ${lastRun} UTC.`
        : `${channel}: aún no se ha enviado nada.`,
    optedOutCount: (count) => `Clientes que desactivaron los recordatorios al pagar: ${count}.`,
    whenTitle: "Un recordatorio sale solo en estos casos:",
    when: [
      "Llega un pedido nuevo de ese cliente.",
      "Termina una reconstrucción desde pedidos.",
      'Pulsas "Enviar recordatorios pendientes" (todos los clientes que vencen pronto).',
      "Pulsas Enviar o Reenviar en una fila (ese cliente y esa mascota).",
    ],
    oncePerRunOut:
      "Cada canal envía una vez por cliente, mascota y fecha de fin del pienso. Reenviar lo envía de nuevo a propósito.",
    noSchedule: "Todavía no hay una programación diaria: no se envía nada salvo que ocurra uno de los casos anteriores.",
    optedOutRule:
      "Los recordatorios van solo a clientes en la lista de email. Refill Radar no envía ninguno a los clientes que los desactivaron, tampoco desde el botón de una fila.",
    perRowRule: "El botón Enviar de una fila aparece solo para clientes que vencen en 14 días o menos.",
    klaviyoFlowNote:
      "La configuración del flow de Klaviyo (como las reglas de reentrada o el envío inteligente) decide si tras el evento sale un correo.",
    channelsNote:
      'Flow: el disparador "Refill due" inicia los flujos de trabajo de la propia tienda. Klaviyo: un evento "Refill Due", que un flow de Klaviyo convierte en un correo.',
    setKey: " Define KLAVIYO_PRIVATE_KEY (ámbito events:write) en el entorno de la app para enviar eventos a Klaviyo.",
  },
  how: {
    heading: "Cómo funcionan las previsiones",
    body: (dog, cat, last) =>
      `Con dos o más pedidos, la previsión sigue la cadencia de recompra del propio cliente (la mediana de días entre pedidos). Tras un primer pedido es una estimación a partir de las calorías de la bolsa y una ingesta de referencia de ${dog} kcal al día para un perro y ${cat} para un gato. Última reconstrucción: ${last}.`,
  },
};

const COPY: Record<RefillLocale, RefillCopy> = { en, es };

export function refillCopy(locale: RefillLocale): RefillCopy {
  return COPY[locale];
}
