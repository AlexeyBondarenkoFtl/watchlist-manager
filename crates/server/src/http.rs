use std::path::PathBuf;
use std::sync::Arc;

use axum::extract::rejection::{JsonRejection, QueryRejection};
use axum::extract::{Json, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::Router;
use tower_http::services::{ServeDir, ServeFile};
use watchlist_data::MarkdownMovieRepository;
use watchlist_domain::{
    AddMovie, CatalogQuery, DomainError, ListMovies, MovieId, PickRandomMovie, SetLibraryPath,
    SetWatched, Sort,
};

use crate::browse::list_directory;
use crate::present::{
    error_code, present_browse, present_list, present_movie, present_source, random_query,
    rarity_query, sort_key, BrowseBody, BrowseQuery, ErrorBody, MovieBody, MovieListBody,
    MovieQuery, NewMovieRequest, RandomRequest, SourceBody, SourceRequest, WatchedRequest,
    BAD_REQUEST,
};
use crate::state::AppState;

pub fn router(state: AppState, static_dir: Option<PathBuf>) -> Router {
    let api = Router::new()
        .route("/api/source", get(get_source).put(put_source))
        .route("/api/movies", get(list_movies).post(add_movie))
        .route("/api/movies/watched", post(set_watched))
        .route("/api/random", post(random_movie))
        .route("/api/browse", get(browse))
        .with_state(state);
    match static_dir {
        Some(dir) => {
            let index = dir.join("index.html");
            let files = ServeDir::new(dir).fallback(ServeFile::new(index));
            api.fallback_service(files)
        }
        None => api,
    }
}

struct ApiFailure {
    code: &'static str,
}

impl ApiFailure {
    fn domain(error: DomainError) -> Self {
        Self {
            code: error_code(&error),
        }
    }

    fn bad_request() -> Self {
        Self { code: BAD_REQUEST }
    }
}

impl IntoResponse for ApiFailure {
    fn into_response(self) -> Response {
        (StatusCode::BAD_REQUEST, Json(ErrorBody { code: self.code })).into_response()
    }
}

async fn get_source(State(state): State<AppState>) -> Result<Json<Option<SourceBody>>, ApiFailure> {
    let saved = state.settings.load().map_err(ApiFailure::domain)?;
    Ok(Json(saved.as_ref().map(present_source)))
}

async fn put_source(
    State(state): State<AppState>,
    body: Result<Json<SourceRequest>, JsonRejection>,
) -> Result<Json<SourceBody>, ApiFailure> {
    let Json(body) = body.map_err(|_| ApiFailure::bad_request())?;
    let config = SetLibraryPath::new(state.settings.clone(), state.access.clone())
        .execute(PathBuf::from(body.path))
        .map_err(ApiFailure::domain)?;
    // The open library is swapped here. Use cases only ever receive the current repository.
    let repo = Arc::new(MarkdownMovieRepository::new(config.path.clone()));
    *state.repo.write().expect("repository lock") = Some(repo);
    Ok(Json(present_source(&config)))
}

async fn list_movies(
    State(state): State<AppState>,
    query: Result<Query<MovieQuery>, QueryRejection>,
) -> Result<Json<MovieListBody>, ApiFailure> {
    let Query(query) = query.map_err(|_| ApiFailure::bad_request())?;
    let key = sort_key(&query.key).ok_or_else(ApiFailure::bad_request)?;
    let rarity = match query.rarity.as_deref() {
        None => None,
        Some(value) => Some(rarity_query(value).ok_or_else(ApiFailure::bad_request)?),
    };
    let list = ListMovies::new(state.repository().map_err(ApiFailure::domain)?)
        .execute(CatalogQuery {
            sort: Sort {
                key,
                ascending: query.ascending,
            },
            watched: query.watched,
            tag: query.tag,
            rarity,
        })
        .map_err(ApiFailure::domain)?;
    Ok(Json(present_list(list)))
}

async fn add_movie(
    State(state): State<AppState>,
    body: Result<Json<NewMovieRequest>, JsonRejection>,
) -> Result<Json<MovieBody>, ApiFailure> {
    let Json(body) = body.map_err(|_| ApiFailure::bad_request())?;
    let movie = AddMovie::new(state.repository().map_err(ApiFailure::domain)?)
        .execute(body.into())
        .map_err(ApiFailure::domain)?;
    Ok(Json(present_movie(movie)))
}

async fn set_watched(
    State(state): State<AppState>,
    body: Result<Json<WatchedRequest>, JsonRejection>,
) -> Result<Json<MovieBody>, ApiFailure> {
    let Json(body) = body.map_err(|_| ApiFailure::bad_request())?;
    let movie = SetWatched::new(state.repository().map_err(ApiFailure::domain)?)
        .execute(&MovieId::new(body.id), body.watched)
        .map_err(ApiFailure::domain)?;
    Ok(Json(present_movie(movie)))
}

async fn random_movie(
    State(state): State<AppState>,
    body: Result<Json<RandomRequest>, JsonRejection>,
) -> Result<Json<Option<MovieBody>>, ApiFailure> {
    let Json(body) = body.map_err(|_| ApiFailure::bad_request())?;
    let movie = PickRandomMovie::new(
        state.repository().map_err(ApiFailure::domain)?,
        state.picker.clone(),
    )
    .execute(random_query(body))
    .map_err(ApiFailure::domain)?;
    Ok(Json(movie.map(present_movie)))
}

async fn browse(
    State(state): State<AppState>,
    query: Result<Query<BrowseQuery>, QueryRejection>,
) -> Result<Json<BrowseBody>, ApiFailure> {
    let Query(query) = query.map_err(|_| ApiFailure::bad_request())?;
    let path = query.path.map(PathBuf::from);
    let page = list_directory(state.access.as_ref(), path).map_err(ApiFailure::domain)?;
    Ok(Json(present_browse(page)))
}
