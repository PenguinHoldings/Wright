"""Workshop order requests: a client asks the workshop for a design's made-to-measure pieces."""
import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    import models  # noqa: F401 - register mapped classes
    from app import app
    from db import Base, get_session

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def _override():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_session] = _override
    yield TestClient(app)
    app.dependency_overrides.clear()


DESIGN = {"version": 1, "plan": "compound-3br-165", "look": "sand-linen", "grade": "super_lux", "rooms": {}}
LINES = [{"description": "Sofa — Curved bouclé sofa", "qty": 1, "total": 95000}, {"description": "Armchair — Bouclé tub chair", "qty": 2, "total": 56000}]


def test_request_order_and_read_it_back(client):
    r = client.post("/api/orders", json={"name": "Laila Hassan", "phone": "+20 100 000 0000", "design": DESIGN, "lines": LINES, "deposit": 75500})
    assert r.status_code == 200, r.text
    o = r.json()
    assert o["status"] == "requested" and o["total"] == 151000 and o["deposit"] == 75500
    assert client.get(f"/api/orders/{o['id']}").json()["id"] == o["id"]
    assert [x["id"] for x in client.get("/api/orders").json()["orders"]] == [o["id"]]


def test_order_validation(client):
    # A deposit larger than the order, an empty order, and a bad phone are all refused.
    assert client.post("/api/orders", json={"name": "Laila", "phone": "0100 000 0000", "design": DESIGN, "lines": LINES, "deposit": 999999}).status_code == 422
    assert client.post("/api/orders", json={"name": "Laila", "phone": "0100 000 0000", "design": DESIGN, "lines": [], "deposit": 0}).status_code == 422
    assert client.post("/api/orders", json={"name": "Laila", "phone": "call me", "design": DESIGN, "lines": LINES, "deposit": 0}).status_code == 422
    assert client.get("/api/orders/nope").status_code == 404
