# SPDX-FileCopyrightText: 2026 Monica contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Check a fresh report against the reserved run and saved case UUIDs."""
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


def verify(report, scope, run_id, suite):
    assert "<!DOCTYPE" not in report and "<!ENTITY" not in report
    root = ET.fromstring(report)
    props = {p.get("name"): p.get("value") for p in root.findall(".//properties") if p.get("name")}
    assert props["taskId"] == run_id, "Stale or unrelated JUnit"
    assert props["testSuiteId"] == suite
    assert props["siteUrl"] == scope["target"]
    cases = root.findall(".//testcase")
    assert len(cases) == len(scope["ids"])
    ids = []
    for case in cases:
        assert all(case.find(tag) is None for tag in ["failure", "error", "skipped"])
        matching = [p.get("value") for p in case.findall(".//properties") if p.get("name") == "testCaseUuid"]
        assert len(matching) == 1
        ids.extend(matching)
    assert sorted(ids) == sorted(scope["ids"].values()), "JUnit identities differ"


if __name__ == "__main__":
    verify(Path(sys.argv[1]).read_text(), json.loads(Path(sys.argv[2]).read_text()), sys.argv[3], sys.argv[4])
    print("Fresh JUnit reconciled: exact cases, no failures, errors or skips")
