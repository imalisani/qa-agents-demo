package lab.refund;

import java.nio.file.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.*;
import org.openqa.selenium.*;
import org.openqa.selenium.chrome.*;
import static org.junit.jupiter.api.Assertions.*;

@Tag("ui")
class RefundUiTest {
    private final RefundClient client = new RefundClient();
    private ChromeDriver driver;
    private RefundPage page;

    @RegisterExtension final AfterTestExecutionCallback diagnostics = context -> {
        if (context.getExecutionException().isPresent() && driver != null) {
            Path out = Files.createDirectories(Path.of("target", "diagnostics"));
            String test = context.getRequiredTestMethod().getName();
            Files.write(out.resolve(test + ".png"), driver.getScreenshotAs(OutputType.BYTES));
            Files.writeString(out.resolve(test + ".log"), driver.manage().logs().get("browser").toString());
        }
    };

    @BeforeEach void prepare() {
        client.reset();
        driver = new ChromeDriver(new ChromeOptions().addArguments("--headless=new", "--window-size=1280,900"));
        var capabilities = driver.getCapabilities();
        var chrome = (java.util.Map<?, ?>) capabilities.getCapability("chrome");
        System.out.printf("Chrome %s, driver %s%n", capabilities.getBrowserVersion(), chrome.get("chromedriverVersion"));
        page = new RefundPage(driver);
        page.open();
    }

    @AfterEach void clean() {
        try { if (driver != null) driver.quit(); } finally { client.reset(); }
    }

    @Test @DisplayName("RF-T20 over-refund preserves balance and history")
    void overRefund() {
        page.partial("120.01");
        page.expectText(By.id("result"), "Refund total cannot exceed the amount actually paid.");
        page.expectText(By.id("refunds"), "No refunds requested.");
        page.expectText(By.cssSelector("[data-testid='remaining']"), "$120.00");
        page.expectText(By.cssSelector("[data-testid='refunded']"), "$0.00");
        assertEquals(0, client.order().refunded());
        assertEquals(0, client.historySize());
    }

    @Test @DisplayName("RF-T22 partial refund survives reload")
    void reload() {
        page.partial("40");
        By remaining = By.cssSelector("[data-testid='remaining']");
        page.expectText(remaining, "$80.00");
        driver.navigate().refresh();
        page.expectText(remaining, "$80.00");
        page.expectText(By.id("refunds"), "$40.00 · PENDING · card $30.00 · credit $10.00");
        page.expectText(By.cssSelector("[data-testid='refunded']"), "$40.00");
        assertEquals(4000, client.order().refunded());
        assertEquals(1, client.historySize());
    }
}
