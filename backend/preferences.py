"""Trip options the user sets in the app (dates, travellers, budget...), validated and described for the agent."""

from datetime import date, timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Interest = Literal["culture", "food", "nature", "beaches", "adventure", "nightlife", "shopping", "wellness", "family"]
INTEREST_LABELS = {"culture": "culture and heritage", "food": "food", "nature": "nature and hills", "beaches": "beaches",
                   "adventure": "adventure", "nightlife": "nightlife", "shopping": "shopping", "wellness": "wellness and spa",
                   "family": "family and kid-friendly"}


class TripPreferences(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    start_date: date | None = None
    end_date: date | None = None
    adults: int = Field(default=2, ge=1, le=16)
    children: int = Field(default=0, ge=0, le=10)
    rooms: int = Field(default=1, ge=1, le=8)
    budget: Literal["budget", "mid-range", "luxury"] | None = None
    pace: Literal["relaxed", "balanced", "packed"] | None = None
    interests: list[Interest] = Field(default_factory=list, max_length=9)
    origin: str | None = Field(default=None, max_length=80, pattern=r"^[^\n\r<>{}\[\]]*$")
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")

    @model_validator(mode="after")
    def _dates(self):
        if (self.start_date is None) != (self.end_date is None):
            raise ValueError("Give both trip dates or neither")
        if self.start_date and self.end_date:
            today = date.today()
            if not (today - timedelta(days=1) <= self.start_date <= self.end_date <= today + timedelta(days=730)):
                raise ValueError("Trip dates are out of range")
            if (self.end_date - self.start_date).days > 60:
                raise ValueError("Trips are limited to 60 days")
        return self


def describe(preferences: TripPreferences | None) -> str:
    """A short note appended to the user's message; empty when nothing was set."""
    if preferences is None:
        return ""
    p = preferences
    parts = []
    if p.start_date and p.end_date:
        nights = (p.end_date - p.start_date).days
        parts.append(f"dates {p.start_date:%a %d %b %Y} to {p.end_date:%a %d %b %Y} "
                     f"({nights + 1} days, {nights} nights)")
    group = f"{p.adults} adult{'s' if p.adults != 1 else ''}"
    if p.children:
        group += f", {p.children} child{'ren' if p.children != 1 else ''}"
    parts.append(f"{group}, {p.rooms} room{'s' if p.rooms != 1 else ''}")
    if p.budget:
        parts.append(f"{p.budget} budget")
    if p.pace:
        parts.append(f"{p.pace} pace")
    if p.interests:
        parts.append("interests: " + ", ".join(INTEREST_LABELS[i] for i in p.interests))
    if p.origin:
        parts.append(f"travelling from {p.origin}")
    if p.currency:
        parts.append(f"show prices in {p.currency}")
    return "\n\n[Trip preferences set in the app: " + "; ".join(parts) + ". Follow these unless my message says otherwise.]"
