import os

from appium import webdriver
from appium.options.android import UiAutomator2Options
from appium.webdriver.client_config import AppiumClientConfig
from appium.webdriver.common.appiumby import AppiumBy
import pytest
from selenium.webdriver.support import expected_conditions as expected
from selenium.webdriver.support.ui import WebDriverWait


APP_PACKAGE = "lab.refunds.mobile"


@pytest.fixture
def android():
    url = os.environ["LAB_APPIUM_URL"]
    options = UiAutomator2Options().load_capabilities({
        "platformName": "Android",
        "appium:automationName": "UiAutomator2",
        "appium:udid": os.environ["LAB_ANDROID_SERIAL"],
        "appium:app": os.environ["LAB_APK"],
        "appium:appPackage": APP_PACKAGE,
        "appium:appActivity": ".RefundActivity",
        "appium:noReset": False,
        "appium:newCommandTimeout": 45,
        "appium:adbExecTimeout": 20000,
        "appium:uiautomator2ServerInstallTimeout": 60000,
        "appium:uiautomator2ServerLaunchTimeout": 60000,
    })
    config = AppiumClientConfig(remote_server_addr=url, timeout=90)
    driver = webdriver.Remote(options=options, client_config=config)
    try:
        yield driver
    finally:
        driver.quit()


class RefundPage:
    def __init__(self, driver):
        self.driver = driver
        self.wait = WebDriverWait(driver, 10)

    def element(self, selector):
        return self.wait.until(expected.visibility_of_element_located((AppiumBy.ACCESSIBILITY_ID, selector)))

    def result(self, text):
        self.wait.until(expected.text_to_be_present_in_element((AppiumBy.ACCESSIBILITY_ID, "result"), text))
        assert self.element("result").text == text

    def fill(self, cents):
        field = self.element("amount-cents")
        field.clear()
        field.send_keys(cents)

    def confirm(self):
        self.element("confirm-refund").click()

    def restore(self):
        self.element("restore-state").click()
        self.result("No refund submitted")
