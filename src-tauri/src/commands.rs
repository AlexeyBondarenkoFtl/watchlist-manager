use std::path::PathBuf;
use std::sync::Arc;

use serde::Serialize;
use tauri::State;
use watchlist_data::MarkdownMovieRepository;
use watchlist_domain::{
    AddMovie, DomainError, ListMovies, Movie, MovieId, MovieList, NewMovie, PickRandomMovie,
    RandomQuery, SetLibraryPath, SetWatched, Sort,
};

use crate::di::AppState;

#[derive(Debug, Serialize)]
pub struct ApiError {
    pub code: String,
}

impl From<DomainError> for ApiError {
    fn from(error: DomainError) -> Self {
        Self {
            code: error.code().to_string(),
        }
    }
}

#[derive(Serialize)]
pub struct SourceView {
    pub kind: &'static str,
    pub path: String,
}

fn source_view(path: PathBuf) -> SourceView {
    SourceView {
        kind: "markdown-directory",
        path: path.to_string_lossy().into_owned(),
    }
}

#[tauri::command]
pub fn get_source(state: State<AppState>) -> Result<Option<SourceView>, ApiError> {
    Ok(state.settings.load()?.map(|config| source_view(config.path)))
}

#[tauri::command]
pub fn set_source(state: State<AppState>, path: String) -> Result<SourceView, ApiError> {
    let path = PathBuf::from(path);
    let config = SetLibraryPath::new(state.settings.clone(), state.access.clone()).execute(path)?;
    // The open library is swapped here. Use cases only ever receive the current repository.
    let repo = Arc::new(MarkdownMovieRepository::new(config.path.clone()));
    *state.repo.write().expect("repository lock") = Some(repo);
    Ok(source_view(config.path))
}

#[tauri::command]
pub fn list_movies(state: State<AppState>, sort: Sort) -> Result<MovieList, ApiError> {
    Ok(ListMovies::new(state.repository()?).execute(sort)?)
}

#[tauri::command]
pub fn add_movie(
    state: State<AppState>,
    title: String,
    year: u16,
    watched: bool,
    tags: Vec<String>,
) -> Result<Movie, ApiError> {
    Ok(AddMovie::new(state.repository()?).execute(NewMovie {
        title,
        year,
        watched,
        tags,
    })?)
}

#[tauri::command]
pub fn set_watched(state: State<AppState>, id: String, watched: bool) -> Result<Movie, ApiError> {
    Ok(SetWatched::new(state.repository()?).execute(&MovieId::new(id), watched)?)
}

#[tauri::command]
pub fn random_movie(
    state: State<AppState>,
    year_from: Option<u16>,
    year_to: Option<u16>,
) -> Result<Option<Movie>, ApiError> {
    Ok(PickRandomMovie::new(state.repository()?, state.picker.clone()).execute(RandomQuery {
        year_from,
        year_to,
    })?)
}
