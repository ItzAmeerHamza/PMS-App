"""New bills are cash only. A lower amount to accept becomes the discount."""

from .conftest import auth


def test_accepting_less_than_the_bill_fills_the_discount(demo_client, manager):
    headers = auth(manager)
    pid = manager["_pharmacy_id"]

    def post(path, body):
        response = demo_client.post("/api/v1" + path, headers=headers, json=body)
        assert response.status_code == 201, response.text
        return response.json()

    medicine = post("/inventory/medicines", {
        "pharmacy_id": pid,
        "sku": "BILL-105",
        "name": "Synthetic bill 105",
        "unit_price": "35.00",
        "reorder_level": 0,
        "initial_batch": {"batch_number": "B105", "expiry_date": "2030-01-01", "quantity": 10},
    })
    sale = post("/billing/sales", {
        "pharmacy_id": pid,
        "items": [{"medicine_id": medicine["id"], "quantity": 3}],
        "accept_amount": "100.00",
        "amount_paid": "100.00",
        "payment_method": "cash",
    })
    assert sale["subtotal"] == "105.00"
    assert sale["discount_amount"] == "5.00"
    assert sale["total"] == "100.00"
    assert sale["payment_method"] == "cash"
    assert sale["change_due"] == "0.00"

    refused = demo_client.post("/api/v1/billing/sales", headers=headers, json={
        "pharmacy_id": pid,
        "items": [{"medicine_id": medicine["id"], "quantity": 1}],
        "payment_method": "card",
    })
    assert refused.status_code == 422

    over = demo_client.post("/api/v1/billing/sales", headers=headers, json={
        "pharmacy_id": pid,
        "items": [{"medicine_id": medicine["id"], "quantity": 3}],
        "accept_amount": "110.00",
    })
    assert over.status_code == 400
    assert over.json()["detail"] == "Amount to accept cannot be more than the bill"


def test_a_new_bill_rate_updates_the_stock_price(demo_client, manager):
    headers = auth(manager)
    pid = manager["_pharmacy_id"]
    medicine = demo_client.post("/api/v1/inventory/medicines", headers=headers, json={
        "pharmacy_id": pid,
        "sku": "RATE-12",
        "name": "Synthetic rate",
        "unit_price": "12.00",
        "reorder_level": 0,
        "initial_batch": {"batch_number": "R12", "expiry_date": "2030-01-01", "quantity": 5},
    })
    assert medicine.status_code == 201, medicine.text
    medicine_id = medicine.json()["id"]
    sale = demo_client.post("/api/v1/billing/sales", headers=headers, json={
        "pharmacy_id": pid,
        "items": [{"medicine_id": medicine_id, "quantity": 1, "unit_price": "15.50"}],
    })
    assert sale.status_code == 201, sale.text
    assert sale.json()["items"][0]["unit_price"] == "15.50"
    assert sale.json()["total"] == "15.50"
    stored = demo_client.get(f"/api/v1/inventory/medicines/{medicine_id}", headers=headers)
    assert stored.json()["unit_price"] == "15.50"
