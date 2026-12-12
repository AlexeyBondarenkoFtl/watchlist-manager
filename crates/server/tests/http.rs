use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;
use watchlist::AppState;

#[tokio::test]
async fn library_round_trip() {
    let library = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    std::fs::create_dir(library.path().join("nested")).unwrap();
    std::fs::write(library.path().join("note.txt"), "not a movie").unwrap();
    let app = watchlist::router(AppState::build(config.path()).unwrap(), None);
    let library_path = library.path().to_string_lossy().into_owned();

    let (status, body) = send(&app, get("/api/source")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, Value::Null);

    let (status, body) = send(&app, get("/api/movies?key=title&ascending=true")).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["code"], "source_not_configured");

    let (status, body) = send(
        &app,
        send_json("PUT", "/api/source", json!({ "path": &library_path })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["kind"], "markdown-directory");
    assert_eq!(body["path"], library_path);

    let (status, alpha) = send(
        &app,
        send_json(
            "POST",
            "/api/movies",
            json!({ "title": "alpha", "year": 1999, "watched": false, "tags": ["night"] }),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(alpha["title"], "alpha");
    assert_eq!(alpha["watched"], false);
    assert_eq!(alpha["tags"], json!(["night"]));
    assert_eq!(alpha["rarity"], "uncommon");
    assert_eq!(alpha["pattern"], 0);

    let (status, _) = send(
        &app,
        send_json(
            "POST",
            "/api/movies",
            json!({ "title": "Zebra", "year": 2001, "watched": false, "tags": [] }),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let (status, body) = send(&app, get("/api/movies?key=title&ascending=true")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["movies"][0]["title"], "alpha");
    assert_eq!(body["movies"][1]["title"], "Zebra");
    assert_eq!(body["total"], 2);
    assert_eq!(body["watched_count"], 0);
    assert_eq!(body["catalog_tags"], json!(["night"]));
    assert_eq!(body["movies"][0]["rarity"], "uncommon");

    let (status, filtered) = send(
        &app,
        get("/api/movies?key=title&ascending=true&tag=night&rarity=uncommon"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(filtered["movies"].as_array().unwrap().len(), 1);
    assert_eq!(filtered["movies"][0]["title"], "alpha");
    assert_eq!(filtered["total"], 2);

    let (status, filtered) = send(
        &app,
        get("/api/movies?key=rarity&ascending=true&rarity=common"),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(filtered["movies"].as_array().unwrap().is_empty());
    assert_eq!(filtered["total"], 2);

    let (status, picked) = send(
        &app,
        send_json(
            "POST",
            "/api/random",
            json!({ "year_from": null, "year_to": null }),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(picked["title"] == "alpha" || picked["title"] == "Zebra");

    let (status, updated) = send(
        &app,
        send_json(
            "POST",
            "/api/movies/watched",
            json!({ "id": alpha["id"], "watched": true }),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(updated["watched"], true);
    assert_eq!(updated["id"], alpha["id"]);

    let (status, body) = send(
        &app,
        send_json(
            "POST",
            "/api/movies/watched",
            json!({ "id": "missing.md", "watched": true }),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["code"], "movie_not_found");

    let (status, body) = send(
        &app,
        send_json(
            "POST",
            "/api/movies",
            json!({ "title": "   ", "year": 1800, "watched": false, "tags": [] }),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["code"], "empty_title");

    let (status, body) = send(
        &app,
        send_json(
            "POST",
            "/api/movies",
            json!({ "title": "Too old", "year": 1800, "watched": false, "tags": [] }),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["code"], "year_out_of_range");

    let nested = format!("/api/browse?path={}", encode_query(&library_path));
    let (status, body) = send(&app, get(&nested)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["directories"], json!(["nested"]));
    assert!(body["parent"].is_string());

    let (status, body) = send(&app, get("/api/browse")).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body["path"].as_str().is_some_and(|path| !path.is_empty()));

    let missing = library.path().join("missing");
    let missing_uri = format!(
        "/api/browse?path={}",
        encode_query(&missing.to_string_lossy())
    );
    let (status, body) = send(&app, get(&missing_uri)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["code"], "not_a_directory");

    let reopened = watchlist::router(AppState::build(config.path()).unwrap(), None);
    let (status, body) = send(&reopened, get("/api/source")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["path"], library_path);
    let (status, body) = send(&reopened, get("/api/movies?key=title&ascending=true")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["movies"].as_array().unwrap().len(), 2);
}

#[tokio::test]
async fn missing_paths_serve_the_interface() {
    let interface = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    std::fs::write(
        interface.path().join("index.html"),
        "<!doctype html><title>Watchlist</title>",
    )
    .unwrap();
    let app = watchlist::router(
        AppState::build(config.path()).unwrap(),
        Some(interface.path().to_path_buf()),
    );
    let response = app.oneshot(get("/missing")).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let text = String::from_utf8(bytes.to_vec()).unwrap();
    assert!(text.contains("Watchlist"));
}

#[tokio::test]
async fn rejects_bad_input() {
    let config = tempfile::tempdir().unwrap();
    let file = config.path().join("not-a-folder");
    std::fs::write(&file, "x").unwrap();
    let app = watchlist::router(AppState::build(config.path()).unwrap(), None);

    let (status, body) = send(&app, raw("POST", "/api/movies", "{")).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["code"], "bad_request");

    let (status, body) = send(&app, get("/api/movies?key=nope&ascending=true")).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["code"], "bad_request");

    let (status, body) = send(
        &app,
        get("/api/movies?key=title&ascending=true&rarity=mythic"),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["code"], "bad_request");

    let (status, body) = send(
        &app,
        send_json(
            "PUT",
            "/api/source",
            json!({ "path": file.to_string_lossy() }),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["code"], "not_a_directory");
}

async fn send(app: &axum::Router, request: Request<Body>) -> (StatusCode, Value) {
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let body = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap()
    };
    (status, body)
}

fn get(uri: &str) -> Request<Body> {
    Request::builder().uri(uri).body(Body::empty()).unwrap()
}

fn send_json(method: &str, uri: &str, body: Value) -> Request<Body> {
    Request::builder()
        .method(method)
        .uri(uri)
        .header("content-type", "application/json")
        .body(Body::from(serde_json::to_vec(&body).unwrap()))
        .unwrap()
}

fn raw(method: &str, uri: &str, body: &'static str) -> Request<Body> {
    Request::builder()
        .method(method)
        .uri(uri)
        .header("content-type", "application/json")
        .body(Body::from(body))
        .unwrap()
}

fn encode_query(path: &str) -> String {
    let mut encoded = String::new();
    for byte in path.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                encoded.push(byte as char);
            }
            _ => encoded.push_str(&format!("%{byte:02X}")),
        }
    }
    encoded
}
