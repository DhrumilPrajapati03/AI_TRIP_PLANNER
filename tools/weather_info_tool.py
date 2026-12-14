import os
from utils.weather_info import WeatherForecastTool
from langchain.tools import tool
from typing import List
from dotenv import load_dotenv
from utils import trip_map

class WeatherInfoTool:
    def __init__(self):
        load_dotenv()
        self.api_key = os.environ.get("OPENWEATHERMAP_API_KEY")
        self.weather_service = WeatherForecastTool(self.api_key)
        self.weather_tool_list = self._setup_tools()
    
    def _setup_tools(self) -> List:
        """Setup all tools for the weather forecast tool"""
        @tool
        def get_current_weather(city: str) -> str:
            """Get current weather for a city"""
            weather_data = self.weather_service.get_current_weather(city)
            if weather_data:
                temp = weather_data.get('main', {}).get('temp', 'N/A')
                desc = weather_data.get('weather', [{}])[0].get('description', 'N/A')
                return f"Current weather in {city}: {temp}°C, {desc}"
            return f"Could not fetch weather for {city}"
        
        @tool
        def get_weather_forecast(city: str) -> str:
            """Get three-hour weather forecasts for the next five days, not arbitrary future travel dates."""
            forecast_data = self.weather_service.get_forecast_weather(city)
            days = trip_map.daily_weather(forecast_data) if isinstance(forecast_data, dict) else []
            if days:
                trip_map.collector.set_weather(city, days)
                coord = (forecast_data.get("city") or {}).get("coord") or {}
                if isinstance(coord.get("lat"), (int, float)) and isinstance(coord.get("lon"), (int, float)):
                    trip_map.collector.add_stop(city, coord["lat"], coord["lon"])
                return f"Daily weather forecast for {city}:\n" + "\n".join(
                    f"{d['date']}: {d['min']}-{d['max']} °C, mostly {d['summary']}" for d in days)
            return f"Could not fetch forecast for {city}"
    
        return [get_current_weather, get_weather_forecast]
