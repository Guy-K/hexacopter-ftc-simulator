import type { PaperScenario } from "../../sim/paperScenarios";

/** The events of a case, in the order they happen. */
export function schedule({ wind, failure }: PaperScenario): string {
  const events = [
    wind && { at: wind[0], text: `wind from ${wind[0]} to ${wind[1]} s` },
    failure !== null && { at: failure, text: `M1 stops at ${failure} s` },
  ].filter((event) => event !== false && event !== null);
  const text = events
    .sort((a, b) => a.at - b.at)
    .map((event) => event.text)
    .join(", ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
