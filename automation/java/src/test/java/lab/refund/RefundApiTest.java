package lab.refund;

import java.util.UUID;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import static org.junit.jupiter.api.Assertions.*;
import static org.hamcrest.Matchers.equalTo;

@Tag("api")
class RefundApiTest {
    private final RefundClient client = new RefundClient();
    private final String key = UUID.randomUUID().toString();

    @BeforeEach void prepare() { client.reset(); }
    @AfterEach void clean() { client.reset(); }

    @ParameterizedTest(name = "RF-T13 invalid cents {0}")
    @ValueSource(ints = {0, -1})
    void invalidAmount(int cents) {
        client.refund(cents, key).then().statusCode(400)
                .body("error", equalTo("Refund amount must be a positive integer in cents."));
        assertEquals(12000, client.order().refundableRemaining());
        assertEquals(0, client.historySize());
    }

    @Test void fullRefundAtBoundary() {
        client.refund(12000, key).then().statusCode(201).contentType("application/json")
                .body("allocation.card", equalTo(9000), "allocation.credit", equalTo(3000),
                      "status", equalTo("PENDING"), "amount", equalTo(12000));
        var order = client.order();
        assertEquals(12000, order.refunded());
        assertEquals(0, order.refundableRemaining());
        assertEquals(1, client.historySize());
    }
}
