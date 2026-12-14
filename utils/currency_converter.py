import math
import re

import requests


class CurrencyConverter:
    def __init__(self, api_key: str):
        self.base_url = f"https://v6.exchangerate-api.com/v6/{api_key}/latest"

    def convert(self, amount: float, from_currency: str, to_currency: str):
        if not math.isfinite(amount) or amount < 0:
            raise ValueError("Amount must be a finite nonnegative number")
        source, target = from_currency.strip().upper(), to_currency.strip().upper()
        if not re.fullmatch(r"[A-Z]{3}", source) or not re.fullmatch(r"[A-Z]{3}", target):
            raise ValueError("Use three-letter currency codes")
        try:
            response = requests.get(f"{self.base_url}/{source}", timeout=(5, 15))
            response.raise_for_status()
            data = response.json()
            rates = data["conversion_rates"]
            if target not in rates:
                raise ValueError("Currency is not supported")
            return round(amount * float(rates[target]), 2)
        except (requests.RequestException, KeyError, TypeError, ValueError):
            raise RuntimeError("Currency conversion is unavailable") from None
