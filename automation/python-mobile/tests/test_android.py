from mobile_page import APP_PACKAGE, RefundPage, android  # noqa: F401


def test_MOB01_initial_and_valid(android):
    page = RefundPage(android)
    assert page.element("request-id").text == "Request DEMO-09"
    page.result("No refund submitted")
    page.fill("4000")
    page.confirm()
    page.result("Refund confirmed: 4000 cents")


def test_MOB02_invalid_amount(android):
    page = RefundPage(android)
    page.fill("12001")
    page.confirm()
    page.result("Enter 1 through 12000 cents")
    page.fill("1")
    page.confirm()
    page.result("Refund confirmed: 1 cents")


def test_MOB03_restart_and_restore(android):
    page = RefundPage(android)
    page.fill("305")
    assert android.terminate_app(APP_PACKAGE)
    android.activate_app(APP_PACKAGE)
    assert page.element("amount-cents").text == "305"
    page.result("No refund submitted")
    page.confirm()
    page.result("Refund confirmed: 305 cents")
    page.restore()
    assert page.element("amount-cents").text == ""
    assert android.terminate_app(APP_PACKAGE)
    android.activate_app(APP_PACKAGE)
    page.result("No refund submitted")
    assert page.element("amount-cents").text == ""
