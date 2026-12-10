package lab.refund;

import java.util.UUID;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;

@Tag("api")
class RefundReplayTest {
    private final RefundClient client = new RefundClient();
    @BeforeEach void prepare() { client.reset(); }
    @AfterEach void clean() { client.reset(); }

    @Test void repeatPartialRefund() {
        String key = UUID.randomUUID().toString();
        var first = client.refund(4000, key).then().statusCode(201).extract().jsonPath();
        var replay = client.refund(4000, key).then().statusCode(200).extract().jsonPath();
        assertEquals(first.getMap("$"), replay.getMap("$"));
        assertEquals(3000, first.getInt("allocation.card"));
        assertEquals(1000, first.getInt("allocation.credit"));
        assertEquals(4000, client.order().refunded());
        assertEquals(8000, client.order().refundableRemaining());
        assertEquals(1, client.historySize());
    }
}
