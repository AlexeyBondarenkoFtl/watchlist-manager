use serde::{Deserialize, Serialize};
use watchlist_domain::{
    card_face, DomainError, Movie, MovieCatalog, NewMovie, RandomQuery, Rarity, SortKey,
    SourceConfig, SourceKind,
};

use crate::browse::DirectoryPage;

#[derive(Debug, Serialize)]
pub struct ErrorBody {
    pub code: &'static str,
}

pub const BAD_REQUEST: &str = "bad_request";

pub fn error_code(error: &DomainError) -> &'static str {
    match error {
        DomainError::EmptyTitle => "empty_title",
        DomainError::YearOutOfRange => "year_out_of_range",
        DomainError::SourceNotConfigured => "source_not_configured",
        DomainError::NotADirectory => "not_a_directory",
        DomainError::MovieNotFound => "movie_not_found",
        DomainError::Io(_) => "io",
    }
}

#[derive(Debug, Serialize)]
pub struct SourceBody {
    pub kind: &'static str,
    pub path: String,
}

#[derive(Debug, Deserialize)]
pub struct SourceRequest {
    pub path: String,
}

pub fn present_source(config: &SourceConfig) -> SourceBody {
    SourceBody {
        kind: match config.kind {
            SourceKind::MarkdownDirectory => "markdown-directory",
        },
        path: config.path.to_string_lossy().into_owned(),
    }
}

#[derive(Debug, Serialize)]
pub struct MovieBody {
    pub id: String,
    pub title: String,
    pub year: Option<u16>,
    pub watched: bool,
    pub tags: Vec<String>,
    pub rarity: &'static str,
    pub pattern: u8,
}

#[derive(Debug, Serialize)]
pub struct MovieListBody {
    pub movies: Vec<MovieBody>,
    pub warnings: Vec<String>,
    pub total: usize,
    pub watched_count: usize,
    pub catalog_tags: Vec<String>,
}

pub fn present_movie(movie: Movie) -> MovieBody {
    let face = card_face(&movie.title, movie.year);
    MovieBody {
        id: movie.id.as_str().to_string(),
        title: movie.title,
        year: movie.year,
        watched: movie.watched,
        tags: movie.tags,
        rarity: face.rarity.code(),
        pattern: face.pattern,
    }
}

pub fn present_list(list: MovieCatalog) -> MovieListBody {
    MovieListBody {
        warnings: list.warnings,
        movies: list.movies.into_iter().map(present_movie).collect(),
        total: list.total,
        watched_count: list.watched_count,
        catalog_tags: list.catalog_tags,
    }
}

#[derive(Debug, Deserialize)]
pub struct NewMovieRequest {
    pub title: String,
    pub year: u16,
    pub watched: bool,
    pub tags: Vec<String>,
}

impl From<NewMovieRequest> for NewMovie {
    fn from(request: NewMovieRequest) -> Self {
        Self {
            title: request.title,
            year: request.year,
            watched: request.watched,
            tags: request.tags,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct WatchedRequest {
    pub id: String,
    pub watched: bool,
}

#[derive(Debug, Deserialize)]
pub struct RandomRequest {
    pub year_from: Option<u16>,
    pub year_to: Option<u16>,
}

pub fn random_query(request: RandomRequest) -> RandomQuery {
    RandomQuery {
        year_from: request.year_from,
        year_to: request.year_to,
    }
}

#[derive(Debug, Deserialize)]
pub struct MovieQuery {
    pub key: String,
    pub ascending: bool,
    #[serde(default)]
    pub watched: Option<bool>,
    #[serde(default)]
    pub tag: Option<String>,
    #[serde(default)]
    pub rarity: Option<String>,
}

pub fn sort_key(value: &str) -> Option<SortKey> {
    match value {
        "title" => Some(SortKey::Title),
        "watched" => Some(SortKey::Watched),
        "year" => Some(SortKey::Year),
        "tags" => Some(SortKey::Tags),
        "rarity" => Some(SortKey::Rarity),
        _ => None,
    }
}

pub fn rarity_query(value: &str) -> Option<Rarity> {
    Rarity::parse(value)
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct BrowseQuery {
    pub path: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct BrowseBody {
    pub path: String,
    pub parent: Option<String>,
    pub directories: Vec<String>,
}

pub fn present_browse(page: DirectoryPage) -> BrowseBody {
    BrowseBody {
        path: page.path.to_string_lossy().into_owned(),
        parent: page.parent.map(|path| path.to_string_lossy().into_owned()),
        directories: page.directories,
    }
}
