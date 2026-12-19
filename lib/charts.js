import { normalizeChartIds } from "./chartId";

export const DEFAULT_CHARTS = ["1491", "1534", "1535", "1543", "2052"];

// Accepts whatever a client sends (strings, or plain numbers from older data)
// and returns canonical chart identifiers, de-duplicated and in folio order.
export function validateCharts(input) {
  return normalizeChartIds(input);
}
