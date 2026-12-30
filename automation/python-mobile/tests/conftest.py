import os

import pytest


@pytest.fixture(scope="session", autouse=True)
def invocation_provenance(record_testsuite_property):
    record_testsuite_property("lab.invocation", os.environ["LAB_INVOCATION"])


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    report = (yield).get_result()
    driver = item.funcargs.get("android")
    if driver is not None and report.when == "call" and report.failed:
        driver.get_screenshot_as_file(os.path.join(os.environ["LAB_OUTPUT"], "mobile-failure.png"))
