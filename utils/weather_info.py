import requests


class WeatherForecastTool:
    def __init__(self, api_key: str):
        self.api_key = api_key
        self.base_url = "https://api.openweathermap.org/data/2.5"

    def _get(self, endpoint: str, place: str, **extra):
        try:
            response = requests.get(f"{self.base_url}/{endpoint}", params={
                "q": place, "appid": self.api_key, "units": "metric", **extra,
            }, timeout=(5, 15))
            response.raise_for_status()
            return response.json()
        except (requests.RequestException, ValueError):
            raise RuntimeError("Weather provider is unavailable") from None

    def get_current_weather(self, place: str):
        return self._get("weather", place)

    def get_forecast_weather(self, place: str):
        # The provider returns three-hour intervals over five days, not daily forecasts.
        return self._get("forecast", place)
