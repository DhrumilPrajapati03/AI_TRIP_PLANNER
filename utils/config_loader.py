import yaml
import os
from pathlib import Path

def load_config(config_path=None) -> dict:
    config_path = config_path or Path(__file__).resolve().parents[1] / "config" / "config.yaml"
    with open(config_path, "r") as file:
        config = yaml.safe_load(file)
        # print(config)
    return config
