import io

from fastapi.testclient import TestClient

from lapida.api import app

client = TestClient(app)


def test_recipe_preview_and_export():
    data = b"item;sku;categoria\n Caderno ;CAD;Papel\n Caderno ;CAD;Papel\nCaneta;CAN;Papel\n"
    response = client.post("/api/datasets", files={"file": ("estoque.csv", io.BytesIO(data), "text/csv")})
    assert response.status_code == 200, response.text
    key = response.json()["id"]
    recipe = {"version": 1, "steps": [
        {"op": "trim", "column": "item"},
        {"op": "fill", "column": "sku", "value": "SEM-SKU"},
        {"op": "drop_duplicates"},
        {"op": "rename", "column": "categoria", "value": "grupo"},
    ]}
    result = client.post(f"/api/datasets/{key}/preview", json=recipe)
    assert result.status_code == 200, result.text
    assert result.json()["rows"] == 2
    assert result.json()["audit"][2]["changes"] == 1
    assert result.json()["columns"] == ["item", "sku", "grupo"]
    exported = client.post(f"/api/datasets/{key}/export", json=recipe)
    assert exported.status_code == 200
    assert "Caderno,CAD,Papel" in exported.text
    # Preview leaves the original dataset untouched, so recipes can be edited.
    assert client.post(f"/api/datasets/{key}/preview", json={"steps": []}).json()["rows"] == 3


def test_bad_input_and_invalid_recipe():
    assert client.post("/api/datasets", files={"file": ("x.txt", b"x", "text/plain")}).status_code == 415
    assert client.post("/api/datasets", files={"file": ("x.csv", b"", "text/csv")}).status_code == 422
    key = client.post("/api/datasets", files={"file": ("x.csv", b"a,b\n1,2\n", "text/csv")}).json()["id"]
    assert client.post(f"/api/datasets/{key}/preview", json={"steps": [{"op": "rename", "column": "a", "value": "b"}]}).status_code == 422
    assert client.post("/api/datasets/missing/preview", json={"steps": []}).status_code == 404


def test_filter_replace_and_csv_quoting():
    key = client.post("/api/datasets", files={"file": ("x.csv", b'item,note\nPasta,"x,y"\nLivro,none\n', "text/csv")}).json()["id"]
    recipe = {"steps": [
        {"op": "lower", "column": "item"},
        {"op": "filter", "column": "item", "value": "pasta"},
        {"op": "replace", "column": "note", "value": "x,y", "replacement": "ok"},
    ]}
    preview = client.post(f"/api/datasets/{key}/preview", json=recipe).json()
    assert preview["rows"] == 1
    assert preview["preview"][0] == {"item": "pasta", "note": "ok"}
    raw = client.post(f"/api/datasets/{key}/export", json={"steps": []}).content.decode("utf-8-sig")
    assert 'Pasta,"x,y"' in raw
