from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "pipecat-backend"}

def test_root_endpoint_returns_404():
    # The root endpoint was removed because the frontend handles static files.
    # It should return 404 Not Found.
    response = client.get("/")
    assert response.status_code == 404

def test_non_existent_endpoint():
    response = client.get("/api/unknown")
    assert response.status_code == 404

def test_health_check_method_not_allowed():
    # Health check should only allow GET requests
    response = client.post("/health")
    assert response.status_code == 405

