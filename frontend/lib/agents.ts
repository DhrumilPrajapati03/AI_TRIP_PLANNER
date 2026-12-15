import { Banknote, CloudRain, Compass, Luggage, TrainFront, UtensilsCrossed, type LucideIcon } from "lucide-react";

export type Agent = { id: string; name: string; does: string; icon: LucideIcon; ask: (where: string) => string };

/** Each agent sends one focused question to the planner, about a trip you have or any place. */
export const AGENTS: Agent[] = [
  { id: "food", name: "Food scout", does: "Finds where to eat near your stops: breakfast to late night, with the dish to order.", icon: UtensilsCrossed,
    ask: (w) => `Where to eat in ${w}: give me six places across breakfast, lunch, dinner and snacks. For each one, the dish to order, the area and a rough price per person.` },
  { id: "budget", name: "Cost checker", does: "Goes through the costs and finds the swaps that save the most.", icon: Banknote,
    ask: (w) => `Cost check for ${w}: list the biggest costs as rough ranges, then the five swaps that save the most, with how much each one saves.` },
  { id: "packing", name: "Packing list", does: "Writes a list for the weather, the places and the people going.", icon: Luggage,
    ask: (w) => `Packing list for ${w}: group it by clothes, documents, health and gear, matched to the season and what I'll be doing. Mark what I can buy there.` },
  { id: "rain", name: "Rain plan", does: "Gives every stop an indoor backup for a wet day.", icon: CloudRain,
    ask: (w) => `Rainy-day plan for ${w}: for each stop, two indoor or covered things to do, and which outdoor plans to move first.` },
  { id: "local", name: "Quiet corners", does: "Looks past the famous sights for places with fewer people.", icon: Compass,
    ask: (w) => `Quieter places in ${w}: five less visited spots close to the usual sights, why each is worth it and the best time of day to go.` },
  { id: "transport", name: "Getting around", does: "Compares cab, bus and train for each leg, with times and rough prices.", icon: TrainFront,
    ask: (w) => `Getting around ${w}: compare the ways to travel between and within the main stops, with rough times and prices, and tell me which to book ahead.` },
];
