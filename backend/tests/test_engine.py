"""Automated unit tests for calculation, 3-way comparison, parsing, duplicate detection,
and evidence-based regression analysis.

Run with either:
  python3 -m unittest backend/tests/test_engine.py -v
  pytest backend/tests/test_engine.py -v
"""

from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.engine.analysis import analyze_regressions
from app.engine.calculations import (
    compare_three_firmwares,
    compute_delta_pct,
    compute_repeatability_cv,
    compute_signed_health_pct,
    detect_configuration_mismatches,
    evaluate_status,
    normalize_direction,
)
from app.engine.parsers import (
    detect_tool_format,
    generate_sample_csv,
    infer_default_column_map,
    normalize_and_validate_rows,
    read_tabular_bytes,
)


class TestCalculationsEngine(unittest.TestCase):
    def test_direction_inference(self):
        self.assertEqual(normalize_direction(None, "Read Throughput", "MB/s"), "higher_is_better")
        self.assertEqual(normalize_direction(None, "clat_p99", "us"), "lower_is_better")
        self.assertEqual(normalize_direction(None, "Active Power", "W"), "lower_is_better")
        self.assertEqual(normalize_direction(None, "Composite Temp", "°C"), "lower_is_better")
        self.assertEqual(normalize_direction("higher_is_better", "Latency override", "ms"), "higher_is_better")

    def test_percentage_delta_and_health_sign(self):
        self.assertAlmostEqual(compute_delta_pct(90.0, 100.0), -10.0)
        self.assertAlmostEqual(compute_signed_health_pct(90.0, 100.0, "higher_is_better"), -10.0)
        # Lower latency is an IMPROVEMENT
        self.assertAlmostEqual(compute_delta_pct(90.0, 100.0), -10.0)
        self.assertAlmostEqual(compute_signed_health_pct(90.0, 100.0, "lower_is_better"), +10.0)
        # Higher latency is a REGRESSION
        self.assertAlmostEqual(compute_signed_health_pct(115.0, 100.0, "lower_is_better"), -15.0)
        self.assertIsNone(compute_delta_pct(10.0, 0.0))

    def test_status_classification(self):
        self.assertEqual(evaluate_status(100, 100, "higher_is_better", 3.0, 7.0), "pass")
        self.assertEqual(evaluate_status(105, 100, "higher_is_better", 3.0, 7.0), "improved")
        self.assertEqual(evaluate_status(95, 100, "higher_is_better", 3.0, 7.0), "warning")
        self.assertEqual(evaluate_status(91, 100, "higher_is_better", 3.0, 7.0), "fail")
        self.assertEqual(evaluate_status(110, 100, "lower_is_better", 3.0, 7.0), "fail")
        self.assertEqual(evaluate_status(None, 100, "higher_is_better"), "missing")

    def test_repeatability_cv(self):
        self.assertAlmostEqual(compute_repeatability_cv([100.0, 100.0, 100.0]), 0.0)
        cv = compute_repeatability_cv([90.0, 100.0, 110.0])
        self.assertIsNotNone(cv)
        self.assertGreater(cv, 9.0)
        self.assertIsNone(compute_repeatability_cv([100.0]))

    def test_mismatch_detection(self):
        mismatches = detect_configuration_mismatches(
            {
                "baseline": {"variant_id": "v1", "host_id": "h1", "pcie_link_speed": "Gen5", "drive_fill_pct": 10},
                "previous": {"variant_id": "v1", "host_id": "h1", "pcie_link_speed": "Gen5", "drive_fill_pct": 12},
                "current": {"variant_id": "v1", "host_id": "h2", "pcie_link_speed": "Gen4", "drive_fill_pct": 85},
            }
        )
        joined = " | ".join(mismatches)
        self.assertIn("Host platform mismatch", joined)
        self.assertIn("PCIe speed mismatch", joined)
        self.assertIn("Drive fill mismatch", joined)

    def test_three_way_comparison_and_analysis(self):
        rows = [
            {"project_id": "p1", "firmware_id": "b", "benchmark_tool": "CrystalDiskMark", "workload_name": "SEQ1MQ8T1", "parameter_name": "Write", "value": 12000, "unit": "MB/s", "direction": "higher_is_better", "temperature_c": 52, "power_w": 15.0, "run_index": 1, "test_date": "2026-10-01", "variant_id": "v1", "host_id": "h1"},
            {"project_id": "p1", "firmware_id": "p", "benchmark_tool": "CrystalDiskMark", "workload_name": "SEQ1MQ8T1", "parameter_name": "Write", "value": 11800, "unit": "MB/s", "direction": "higher_is_better", "temperature_c": 54, "power_w": 14.8, "run_index": 1, "test_date": "2026-11-01", "variant_id": "v1", "host_id": "h1"},
            {"project_id": "p1", "firmware_id": "c", "benchmark_tool": "CrystalDiskMark", "workload_name": "SEQ1MQ8T1", "parameter_name": "Write", "value": 10500, "unit": "MB/s", "direction": "higher_is_better", "temperature_c": 64, "power_w": 13.0, "run_index": 1, "test_date": "2026-12-01", "variant_id": "v1", "host_id": "h1"},
            {"project_id": "p1", "firmware_id": "b", "benchmark_tool": "FIO", "workload_name": "randread_4k", "parameter_name": "clat_p99", "value": 120, "unit": "us", "direction": "lower_is_better", "run_index": 1, "test_date": "2026-10-01", "variant_id": "v1", "host_id": "h1"},
            {"project_id": "p1", "firmware_id": "p", "benchmark_tool": "FIO", "workload_name": "randread_4k", "parameter_name": "clat_p99", "value": 115, "unit": "us", "direction": "lower_is_better", "run_index": 1, "test_date": "2026-11-01", "variant_id": "v1", "host_id": "h1"},
            {"project_id": "p1", "firmware_id": "c", "benchmark_tool": "FIO", "workload_name": "randread_4k", "parameter_name": "clat_p99", "value": 102, "unit": "us", "direction": "lower_is_better", "run_index": 1, "test_date": "2026-12-01", "variant_id": "v1", "host_id": "h1"},
        ]
        cmp_res = compare_three_firmwares(rows, "b", "p", "c", project_id="p1")
        self.assertEqual(cmp_res["summary"]["fail_count"], 1)
        self.assertEqual(cmp_res["summary"]["improved_count"], 1)

        analysis = analyze_regressions(cmp_res, "Apex Gen5", "FW-1", "FW-2", "FW-3")
        self.assertIn("HOLD RELEASE", analysis["gate_recommendation"])
        self.assertEqual(len(analysis["findings"]), 1)
        evidence_text = " ".join(analysis["findings"][0]["evidence"])
        self.assertIn("+12.0°C", evidence_text)
        self.assertIn("-2.00W", evidence_text)


class TestParsersAndImport(unittest.TestCase):
    def test_auto_detect_and_sample_templates(self):
        for tool in ["CrystalDiskMark", "PCMark 10", "IOzone", "FIO", "AS SSD", "ATTO", "DiskSpd", "Iometer"]:
            csv_text = generate_sample_csv(tool)
            headers, rows = read_tabular_bytes(csv_text.encode("utf-8"), f"{tool}_report.csv")
            detected, conf = detect_tool_format(headers, f"{tool}_report.csv", rows)
            self.assertEqual(detected, tool)
            self.assertGreaterEqual(conf, 0.5)

    def test_duplicate_detection_and_validation(self):
        csv_data = (
            "workload_name,parameter_name,value,unit,run_index,test_date\n"
            "SEQ1MQ8T1,Read Throughput,14200,MB/s,1,2026-12-20\n"
            "SEQ1MQ8T1,Read Throughput,14200,MB/s,1,2026-12-20\n"
            "SEQ1MQ8T1,Write Throughput,not_a_number,MB/s,1,2026-12-20\n"
        ).encode("utf-8")
        headers, rows = read_tabular_bytes(csv_data, "cdm_export.csv")
        cmap = infer_default_column_map(headers)
        valid, errors, duplicates = normalize_and_validate_rows(rows, cmap, "p1", "fw1", "CrystalDiskMark")
        self.assertEqual(len(valid), 1)
        self.assertEqual(duplicates, 1)
        self.assertEqual(len(errors), 1)


if __name__ == "__main__":
    unittest.main()
