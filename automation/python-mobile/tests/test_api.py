import json
import os
from urllib.error import HTTPError
from urllib.request import Request, ProxyHandler, build_opener
from uuid import uuid4

import pytest


@pytest.fixture
def refund_api():
    base = os.environ["LAB_BASE_URL"]
    client = build_opener(ProxyHandler({}))

    def request(path, method="GET", payload=None):
        headers = {"Content-Type": "application/json", "Idempotency-Key": uuid4().hex}
        data = json.dumps(payload).encode() if payload is not None else None
        try:
            response = client.open(Request(base + path, data, headers, method=method), timeout=3)
        except HTTPError as error:
            response = error
        with response:
            assert response.headers.get_content_type() == "application/json"
            return response.status, json.load(response)

    assert request("/api/reset", "POST") == (200, {"reset": True})
    try:
        yield request
    finally:
        assert request("/api/reset", "POST") == (200, {"reset": True})


@pytest.mark.parametrize(("amount", "card", "credit"), [(1, 1, 0), (2, 2, 0), (3, 2, 1)],
                         ids=["one-cent", "half-cent-tie", "non-tie"])
def test_RF_T02_rounding(refund_api, amount, card, credit):
    status, result = refund_api("/api/refunds", "POST", {"amount": amount})
    assert status == 201
    assert result["status"] == "PENDING"
    assert result["allocation"] == {"card": card, "credit": credit}
    assert card + credit == result["amount"] == amount
    assert refund_api("/api/refunds") == (200, [result])
    status, order = refund_api("/api/order")
    assert status == 200
    assert order["refunded"] + order["refundableRemaining"] == order["paid"] == 12000
    assert order["refunded"] == amount


@pytest.mark.parametrize("amount", [0, -1, 1.5], ids=["zero", "negative", "fraction"])
def test_RF_T13_invalid_without_side_effect(refund_api, amount):
    assert refund_api("/api/refunds", "POST", {"amount": amount}) == (
        400, {"error": "Refund amount must be a positive integer in cents."}
    )
    assert refund_api("/api/refunds") == (200, [])
    status, order = refund_api("/api/order")
    assert status == 200
    assert order["refunded"] == 0
    assert order["refundableRemaining"] == 12000
