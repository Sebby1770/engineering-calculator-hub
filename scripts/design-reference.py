"""Regenerate the independent decimal answer key with python3 scripts/design-reference.py."""

import json
from decimal import Decimal as D, getcontext
from pathlib import Path

getcontext().prec = 48
PI = D("3.1415926535897932384626433832795028841971693993751")
TARGET = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "design-reference.json"


def verdict(margin):
    if margin < 0:
        return "fail"
    if margin == 0:
        return "limit"
    return "pass"


def reference(case_id, template, inputs, metrics, margins):
    return {
        "id": case_id,
        "template": template,
        "inputs": inputs,
        "metrics": {key: str(value) for key, value in metrics.items()},
        "checks": {
            key: {"margin": str(margin), "status": verdict(margin)}
            for key, margin in margins.items()
        },
    }


def rack(case_id, load, allocation="1.60", air=20, capture=80):
    # Independent energy balance in watts and joules. Residual air duty follows
    # conservation of energy after subtracting the heat transferred to water.
    power = D(load) * 1000
    coolant_capacity = D(4180) * 10
    max_water = D(allocation) * coolant_capacity
    max_air = D(air) * 1000
    split = D(capture) / 100
    liquid = power * split
    residual = power - liquid
    high_water = power * D("0.85")
    high_air = power - power * D("0.75")
    inputs = {
        "powerKw": float(load), "flowKgS": float(allocation), "airKw": air,
        "capturePct": capture, "minCapturePct": 75, "maxCapturePct": 85,
        "cpKjKgK": 4.18, "riseK": 10,
    }
    metrics = {
        "waterHeat": liquid / 1000,
        "airHeat": residual / 1000,
        "waterFlow": liquid / coolant_capacity,
        "peakWaterHeat": high_water / 1000,
        "peakWaterFlow": high_water / coolant_capacity,
        "peakAirHeat": high_air / 1000,
        "waterCapacity": max_water / 1000,
        "nominalCeiling": min(max_water / split, max_air / (1 - split)) / 1000,
        "rangeCeiling": min(max_water * 100 / 85, max_air * 4) / 1000,
        "hardCeiling": (max_air + max_water) / 1000,
        "flowSensitivity": power / 100 / coolant_capacity,
        "airSensitivity": -power / 100000,
    }
    margins = {
        "water": (max_water - liquid) / coolant_capacity,
        "air": (max_air - residual) / 1000,
        "rangeWater": (max_water - high_water) / coolant_capacity,
        "rangeAir": (max_air - high_air) / 1000,
    }
    return reference(case_id, "rack", inputs, metrics, margins)


def drive(driven):
    # Work in N·mm and MPa using the closed forms for a solid circular section.
    torque = D(50000) * driven / 20
    diameter = D(30)
    stress = 16 * torque / (PI * diameter**3)
    twist = 32 * torque * 800 / (PI * 80000 * diameter**4) * 180 / PI
    inputs = {
        "teeth1": 20, "teeth2": driven, "torqueInNm": 50, "rpmIn": 1000,
        "efficiencyPercent": 100, "diameterMm": 30, "lengthM": 0.8,
        "shearModulusGpa": 80, "stressLimitMpa": 25, "twistLimitDeg": 1,
    }
    metrics = {
        "outputTorque": torque / 1000,
        "outputSpeed": D(20000) / driven,
        "shearStress": stress,
        "twistDeg": twist,
    }
    return reference(f"gear-{driven}", "drive", inputs, metrics, {"stress": 25 - stress, "twist": 1 - twist})


def main():
    table = {
        "engineVersion": "1.0.0",
        "method": "Independent Python Decimal calculations at 48 significant digits",
        "humanReview": {"status": "pending", "reviewer": None, "date": None},
        "tolerance": 1e-12,
        "cases": [
            rack("baseline", "60"),
            rack("proposal", "90"),
            rack("more-flow", "90", "1.90"),
            rack("challenge", "90", "1.90", capture=75),
            rack("derated", "78"),
            rack("both-upgrades", "90", "1.90", air=24),
            rack("deceptive-pass", "80"),
            rack("below-limit", "83.599"),
            rack("at-limit", "83.600"),
            rack("above-limit", "83.601"),
            drive(40),
            drive(60),
        ],
    }
    TARGET.write_text(json.dumps(table, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
