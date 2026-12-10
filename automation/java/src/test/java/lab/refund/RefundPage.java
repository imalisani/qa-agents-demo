package lab.refund;

import java.time.Duration;
import org.openqa.selenium.*;
import org.openqa.selenium.support.ui.*;

final class RefundPage {
    private final WebDriver browser;
    private final WebDriverWait wait;

    RefundPage(WebDriver browser) {
        this.browser = browser;
        wait = new WebDriverWait(browser, Duration.ofSeconds(10));
    }

    void open() {
        browser.get(RefundClient.ORIGIN);
        expectText(By.cssSelector("[data-testid='paid']"), "$120.00");
    }

    void partial(String amount) {
        browser.findElement(By.id("amount")).sendKeys(amount);
        browser.findElement(By.cssSelector("#refund-form button[type='submit']")).click();
    }

    void expectText(By locator, String expected) {
        wait.until(driver -> expected.equals(driver.findElement(locator).getText()));
    }
}
