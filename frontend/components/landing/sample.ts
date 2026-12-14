// Illustrative content for the product page, built around a real 7-day Kerala plan from the planner.
// Prices are example ranges, the way the planner gives them; nothing here is a quote.

export type Tier = "budget" | "mid-range" | "luxury";
export type Pace = "relaxed" | "balanced" | "packed";
type Range = [number, number];

export const NIGHTS = 6, DAYS = 7;
export const BASES = ["Alappuzha", "Munnar", "Varkala"] as const;
export const BASE_COLORS = ["#3b82f6", "#22c55e", "#06b6d4"];

export const TIERS: Record<Tier, { label: string; night: Range; perPerson: Range; transport: Range; perGroup: boolean; getAround: string; stays: string[] }> = {
  budget: {
    label: "Budget", night: [1500, 2500], perPerson: [800, 1300], transport: [1500, 2500], perGroup: false,
    getAround: "Trains and state buses between towns",
    stays: ["Canal-side homestay", "Guesthouse near the town", "Guesthouse a short walk from the cliff"],
  },
  "mid-range": {
    label: "Mid-range", night: [4500, 7000], perPerson: [1200, 2000], transport: [16000, 22000], perGroup: true,
    getAround: "A car with a driver for the whole route",
    stays: ["Lake resort with a pool", "Hotel facing the tea estates", "Boutique stay on the cliff"],
  },
  luxury: {
    label: "Luxury", night: [14000, 25000], perPerson: [3500, 6000], transport: [22000, 30000], perGroup: true,
    getAround: "A private SUV with a driver, airport transfers included",
    stays: ["Private villa on Vembanad Lake", "Plantation bungalow", "Clifftop spa resort"],
  },
};

export const PACES: Record<Pace, { label: string; rhythm: string }> = {
  relaxed: { label: "Relaxed", rhythm: "Two or three things a day, mornings left free" },
  balanced: { label: "Balanced", rhythm: "A full day with a long lunch and a break" },
  packed: { label: "Packed", rhythm: "Early starts and four or five stops a day" },
};

export const INTERESTS = [
  { value: "nature", label: "Nature & hills", highlight: "Eravikulam National Park and the tea estates above Munnar" },
  { value: "food", label: "Food", highlight: "Karimeen fry and a Kerala sadya on a banana leaf" },
  { value: "beaches", label: "Beaches", highlight: "Papanasam Beach below the Varkala cliff" },
  { value: "culture", label: "Culture & heritage", highlight: "A Kathakali performance and the Tea Museum" },
  { value: "wellness", label: "Wellness & spa", highlight: "An Ayurvedic massage in Varkala" },
  { value: "adventure", label: "Adventure", highlight: "Kayaking the narrow canals of Alappuzha at dawn" },
] as const;
export type Interest = (typeof INTERESTS)[number]["value"];

export const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const round = (value: number) => Math.round(value / 1000) * 1000;

export function estimate(tier: Tier, adults: number, children: number) {
  const t = TIERS[tier];
  const rooms = Math.max(1, Math.ceil(adults / 2));
  const people = adults + children * 0.5; // children eat and pay less
  const total = [0, 1].map((i) => t.night[i] * NIGHTS * rooms + t.perPerson[i] * DAYS * people
    + t.transport[i] * (t.perGroup ? 1 : adults + children)) as Range;
  return {
    rooms, total: total.map(round) as Range, perDay: total.map((v) => round(v / DAYS)) as Range,
    parts: {
      stays: [t.night[0] * NIGHTS * rooms, t.night[1] * NIGHTS * rooms] as Range,
      food: [t.perPerson[0] * DAYS * people, t.perPerson[1] * DAYS * people].map(round) as Range,
      transport: [0, 1].map((i) => t.transport[i] * (t.perGroup ? 1 : adults + children)) as Range,
    },
  };
}

export const range = ([low, high]: Range) => `${inr.format(low)} to ${inr.format(high)}`;

export const ROUTE = [
  { days: "Days 1–2", base: "Alappuzha", focus: "Backwater canals by shikara, a lakeside dinner" },
  { days: "Days 3–5", base: "Munnar", focus: "Tea estates, Eravikulam National Park, the Tea Museum" },
  { days: "Days 6–7", base: "Varkala", focus: "Cliff walk, Papanasam Beach, sunset cafés" },
  { days: "Day 7", base: "Kochi", focus: "Drive to the airport for your flight home" },
];

export const LEGS = [
  { from: "Alappuzha", to: "Munnar", km: 160, time: "2 hr 18 min" },
  { from: "Munnar", to: "Varkala", km: 240, time: "3 hr 30 min" },
  { from: "Varkala", to: "Kochi", km: 184, time: "2 hr 27 min" },
];

export const DAY_THREE = [
  { time: "08:00", what: "Leave Alappuzha for Munnar", detail: "About 3 hours on the road; hill roads can take longer." },
  { time: "13:00", what: "Lunch in Munnar town", detail: "Kerala meals for two, around ₹600 to ₹900." },
  { time: "15:30", what: "Tea Museum", detail: "Small entry fee. See how the leaves are rolled and dried." },
  { time: "18:00", what: "Check in, slow evening", detail: "Watch the mist come down over the estates." },
];

export const IDEAS = [
  { title: "Kerala", days: "7 days", tone: "navy", prompt: "7 days in Kerala for two: backwaters, tea hills and a beach. Mid-range, slow mornings." },
  { title: "Rajasthan", days: "6 days", tone: "olive", prompt: "6 days in Rajasthan: Jaipur, Jodhpur and Udaipur. Forts, lakes and good food, by car." },
  { title: "Himachal", days: "5 days", tone: "sand", prompt: "5 days in Himachal from Delhi: Manali and the Parvati valley, easy walks and cafés." },
  { title: "Japan", days: "8 days", tone: "sage", prompt: "8 days in Japan for first-timers: Tokyo, Hakone and Kyoto by train, mid-range." },
] as const;
