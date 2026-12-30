from mobile_page import RefundPage, android  # noqa: F401


def test_MOB_C01_deliberate_failure(android):
    page = RefundPage(android)
    page.result("No refund submitted")
    assert page.element("result").text == "DELIBERATE_CONTROL", "MOB_C01_EXPECTED_FAILURE"
