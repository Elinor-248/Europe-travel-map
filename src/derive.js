// 費用計算（純函式，不碰畫面）
// 規則見 CLAUDE.md 第 6 節：
// - 總費用 = 去回程交通加總 + dailyCost × (nights + 1)，最低和最高分開算
// - 台幣 = 歐元 × meta.twdRate，四捨五入到百元
// - dailyCostSource 為 null 或任一段交通有 note → 估計值

// 把好幾個 [最低, 最高] 加起來
export function sumRanges(ranges) {
  return ranges.reduce(([lo, hi], [a, b]) => [lo + a, hi + b], [0, 0]);
}

// 一趟行程的費用明細
export function tripCost(trip) {
  const days = trip.nights + 1;
  const transport = sumRanges(trip.segments.map((s) => s.price));
  const stay = [trip.dailyCost[0] * days, trip.dailyCost[1] * days];
  return { days, transport, stay, total: sumRanges([transport, stay]) };
}

// 歐元換台幣，四捨五入到百元
export function toTwd(eur, rate) {
  return Math.round((eur * rate) / 100) * 100;
}
export function rangeToTwd([lo, hi], rate) {
  return [toTwd(lo, rate), toTwd(hi, rate)];
}

// 哪些地方是估計值
export function estimates(trip) {
  const daily = trip.dailyCostSource == null;
  const segments = trip.segments.filter((s) => s.note).map((s) => s.dir);
  return { daily, segments, any: daily || segments.length > 0 };
}

// 顯示用的格式
const num = (n) => n.toLocaleString('en-US');
export function formatEur([lo, hi]) {
  return lo === hi ? `€${num(lo)}` : `€${num(lo)}–${num(hi)}`;
}
export function formatTwd([lo, hi]) {
  return lo === hi ? `NT$${num(lo)}` : `NT$${num(lo)}–${num(hi)}`;
}
export function formatHours(h) {
  const whole = Math.floor(h);
  const min = Math.round((h - whole) * 60);
  if (!min) return `約 ${whole} 小時`;
  if (!whole) return `約 ${min} 分鐘`;
  return `約 ${whole} 小時 ${min} 分`;
}
