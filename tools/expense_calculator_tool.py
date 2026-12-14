from utils.expense_calculator import Calculator
from utils import trip_map
from typing import Annotated, List, Optional
from pydantic import Field
from langchain.tools import tool

Currency = Annotated[Optional[str], Field(default=None, pattern=r"^[A-Za-z]{3}$", description="ISO code of the amounts, e.g. INR")]


class CalculatorTool:
    def __init__(self):
        self.calculator = Calculator()
        self.calculator_tool_list = self._setup_tools()

    def _setup_tools(self) -> List:
        """Setup all tools for the calculator tool"""
        @tool
        def estimate_total_hotel_cost(
            price_per_night: Annotated[float, Field(ge=0, le=10000000, allow_inf_nan=False)],
            total_days: Annotated[int, Field(ge=1, le=365)],
            currency: Currency = None,
        ) -> float:
            """Calculate total hotel cost"""
            result = self.calculator.multiply(price_per_night, total_days)
            trip_map.collector.set_cost("hotel", result, currency and currency.upper())
            return result

        @tool
        def calculate_total_expense(
            costs: Annotated[List[Annotated[float, Field(ge=0, allow_inf_nan=False)]], Field(min_length=1, max_length=100)],
            currency: Currency = None,
        ) -> float:
            """Calculate total expense of the trip from a list of individual costs"""
            result = self.calculator.calculate_total(*costs)
            trip_map.collector.set_cost("total", result, currency and currency.upper())
            return result

        @tool
        def calculate_daily_expense_budget(
            total_cost: Annotated[float, Field(ge=0, allow_inf_nan=False)],
            days: Annotated[int, Field(ge=1, le=365)],
            currency: Currency = None,
        ) -> float:
            """Calculate daily expense"""
            result = self.calculator.calculate_daily_budget(total_cost, days)
            trip_map.collector.set_cost("daily", result, currency and currency.upper())
            return result

        return [estimate_total_hotel_cost, calculate_total_expense, calculate_daily_expense_budget]
