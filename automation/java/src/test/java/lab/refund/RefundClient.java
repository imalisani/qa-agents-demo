package lab.refund;

import io.restassured.builder.RequestSpecBuilder;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;
import static io.restassured.RestAssured.given;

final class RefundClient {
    static final String ORIGIN = "http://127.0.0.1:4287";
    record Amount(int amount) {}
    record Payment(int card, int credit) {}
    record Order(String id, int paid, Payment payment, int refunded, int refundableRemaining) {}
    private final RequestSpecification spec = new RequestSpecBuilder()
            .setBaseUri(ORIGIN).setContentType(ContentType.JSON).build();

    void reset() {
        given().spec(spec).post("/api/reset").then().statusCode(200)
                .body("reset", org.hamcrest.Matchers.equalTo(true));
    }

    Response refund(int cents, String key) {
        return given().spec(spec).header("Idempotency-Key", key).body(new Amount(cents))
                .post("/api/refunds");
    }

    Order order() {
        return given().spec(spec).get("/api/order").then().statusCode(200)
                .contentType(ContentType.JSON).extract().as(Order.class);
    }

    int historySize() {
        return given().spec(spec).get("/api/refunds").then().statusCode(200)
                .extract().jsonPath().getList("$").size();
    }
}
