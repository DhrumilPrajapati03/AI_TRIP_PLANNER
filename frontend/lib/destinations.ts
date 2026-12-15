export const MOODS = ["Beaches", "Mountains", "Culture", "Food", "Nature"] as const;
export type Mood = (typeof MOODS)[number];
export type Destination = { key: string; name: string; country: string; image: string; source: string; days: number; stops: string[]; season: string; moods: Mood[]; line: string };

const pexels = (id: number) => `https://www.pexels.com/photo/${id}/`;

/** Route ideas we wrote. Photos are free Pexels images, linked from the credits under the grid. */
export const DESTINATIONS: Destination[] = [
  { key: "kerala", name: "Kerala", country: "India", image: "/hero/kerala.jpg", source: "https://www.pexels.com/video/34742689/", days: 7, stops: ["Kochi", "Munnar", "Alappuzha", "Varkala"], season: "September to March", moods: ["Nature", "Beaches", "Food"], line: "Tea hills, a night on the backwaters, then cliffs over the sea." },
  { key: "ladakh", name: "Ladakh", country: "India", image: "/explore/ladakh.webp", source: pexels(14477905), days: 7, stops: ["Leh", "Nubra Valley", "Pangong Lake"], season: "June to September", moods: ["Mountains", "Nature"], line: "High passes and a lake that changes colour. Take the first days slowly." },
  { key: "rajasthan", name: "Rajasthan", country: "India", image: "/hero/rajasthan.jpg", source: "https://www.pexels.com/video/18983874/", days: 6, stops: ["Jaipur", "Jodhpur", "Udaipur"], season: "October to March", moods: ["Culture", "Food"], line: "Forts, old-city markets and a lake palace at dusk." },
  { key: "goa", name: "Goa", country: "India", image: "/explore/goa.webp", source: pexels(32262472), days: 5, stops: ["Anjuna", "Panjim", "Palolem"], season: "November to February", moods: ["Beaches", "Food"], line: "Lively north, quiet south, and Portuguese lanes in between." },
  { key: "varanasi", name: "Varanasi", country: "India", image: "/explore/varanasi.webp", source: pexels(16747080), days: 3, stops: ["Varanasi", "Sarnath"], season: "October to March", moods: ["Culture", "Food"], line: "Sunrise from a boat, lamps on the river at night." },
  { key: "himachal", name: "Himachal", country: "India", image: "/hero/himachal.jpg", source: "https://www.pexels.com/video/26607782/", days: 6, stops: ["Shimla", "Manali", "Kasol"], season: "March to June", moods: ["Mountains", "Nature"], line: "Pine forests, river valleys and slow mornings with a view." },
  { key: "bali", name: "Bali", country: "Indonesia", image: "/explore/bali.webp", source: pexels(35428411), days: 8, stops: ["Ubud", "Sidemen", "Uluwatu"], season: "April to October", moods: ["Nature", "Beaches", "Culture"], line: "Rice terraces first, surf and sea temples after." },
  { key: "srilanka", name: "Sri Lanka", country: "South and hill country", image: "/explore/srilanka.webp", source: pexels(12147639), days: 8, stops: ["Kandy", "Ella", "Mirissa"], season: "December to March", moods: ["Nature", "Beaches", "Mountains"], line: "The hill-country train, then straight down to the beach." },
  { key: "vietnam", name: "Northern Vietnam", country: "Vietnam", image: "/explore/vietnam.webp", source: pexels(38627602), days: 7, stops: ["Hanoi", "Ha Long Bay", "Ninh Binh"], season: "October to April", moods: ["Nature", "Food"], line: "Limestone islands by boat and noodle soup for breakfast." },
  { key: "japan", name: "Japan", country: "Tokyo to Osaka", image: "/hero/japan.jpg", source: "https://www.pexels.com/video/10709690/", days: 8, stops: ["Tokyo", "Kyoto", "Osaka"], season: "March to May, October to November", moods: ["Culture", "Food"], line: "Big-city nights, temple mornings, fast trains between them." },
  { key: "bangkok", name: "Bangkok", country: "Thailand", image: "/explore/bangkok.webp", source: pexels(4318371), days: 4, stops: ["Bangkok", "Ayutthaya"], season: "November to February", moods: ["Food", "Culture"], line: "Night markets, river boats and a day among old ruins." },
  { key: "amalfi", name: "Amalfi Coast", country: "Italy", image: "/explore/amalfi.webp", source: pexels(36756314), days: 6, stops: ["Naples", "Positano", "Ravello"], season: "May, June and September", moods: ["Beaches", "Food", "Culture"], line: "Pizza in Naples, then ferries along the cliffs." },
];

export const destinationPrompt = (d: Destination) =>
  `Plan a ${d.days}-day trip to ${d.name}${d.name === d.country || !/^(India|Indonesia|Italy|Thailand)$/.test(d.country) ? "" : `, ${d.country}`}, through ${d.stops.slice(0, -1).join(", ")} and ${d.stops.at(-1)}`;
