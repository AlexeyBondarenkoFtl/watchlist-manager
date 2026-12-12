use std::cmp::Ordering;
use std::sync::Arc;

use crate::error::DomainError;
use crate::movie::{rating_first, Movie};
use crate::rarity::{card_face, Rarity};
use crate::repository::{MovieList, MovieRepository};

/// The listed catalog. Counts and tags are taken before the filters run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MovieCatalog {
    pub movies: Vec<Movie>,
    pub warnings: Vec<String>,
    pub total: usize,
    pub watched_count: usize,
    pub catalog_tags: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CatalogQuery {
    pub sort: Sort,
    pub watched: Option<bool>,
    pub tag: Option<String>,
    pub rarity: Option<Rarity>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SortKey {
    Title,
    Watched,
    Year,
    Tags,
    Rarity,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Sort {
    pub key: SortKey,
    pub ascending: bool,
}

pub struct ListMovies {
    repo: Arc<dyn MovieRepository>,
}

impl ListMovies {
    pub fn new(repo: Arc<dyn MovieRepository>) -> Self {
        Self { repo }
    }

    pub fn execute(&self, query: CatalogQuery) -> Result<MovieCatalog, DomainError> {
        let MovieList {
            mut movies,
            warnings,
        } = self.repo.list()?;
        movies.sort_by(|left, right| compare_movies(left, right, query.sort));
        // Scores move first after the comparison. The tags column still compares
        // the stored sequence, so a score in the middle does not change row order.
        // Filters then see that shown tag, so `8 / 10` matches a request for `8/10`.
        movies = movies.into_iter().map(rating_first).collect();
        let total = movies.len();
        let watched_count = movies.iter().filter(|movie| movie.watched).count();
        let catalog_tags = catalog_tags(&movies);
        let tag = requested_tag(query.tag.as_deref());
        movies.retain(|movie| keeps(movie, query.watched, tag, query.rarity));
        Ok(MovieCatalog {
            movies,
            warnings,
            total,
            watched_count,
            catalog_tags,
        })
    }
}

fn compare_movies(left: &Movie, right: &Movie, sort: Sort) -> Ordering {
    let primary = match sort.key {
        SortKey::Title => directed(compare_title(left, right), sort.ascending),
        SortKey::Watched => directed(left.watched.cmp(&right.watched), sort.ascending),
        SortKey::Year => compare_year(left, right, sort.ascending),
        SortKey::Tags => directed(tag_key(left).cmp(&tag_key(right)), sort.ascending),
        SortKey::Rarity => directed(rarity_of(left).cmp(&rarity_of(right)), sort.ascending),
    };
    // A tie keeps title order ascending, including when the chosen column is descending.
    primary.then_with(|| compare_title(left, right))
}

fn directed(ordering: Ordering, ascending: bool) -> Ordering {
    if ascending {
        ordering
    } else {
        ordering.reverse()
    }
}

fn compare_title(left: &Movie, right: &Movie) -> Ordering {
    left.title.to_lowercase().cmp(&right.title.to_lowercase())
}

fn rarity_of(movie: &Movie) -> Rarity {
    card_face(&movie.title, movie.year).rarity
}

/// A blank tag means the whole catalog. Any other tag must equal a shown tag.
fn requested_tag(tag: Option<&str>) -> Option<&str> {
    match tag {
        Some(value) if !value.trim().is_empty() => Some(value),
        _ => None,
    }
}

fn keeps(movie: &Movie, watched: Option<bool>, tag: Option<&str>, rarity: Option<Rarity>) -> bool {
    if let Some(watched) = watched {
        if movie.watched != watched {
            return false;
        }
    }
    if let Some(tag) = tag {
        if !movie.tags.iter().any(|item| item == tag) {
            return false;
        }
    }
    if let Some(rarity) = rarity {
        if rarity_of(movie) != rarity {
            return false;
        }
    }
    true
}

fn catalog_tags(movies: &[Movie]) -> Vec<String> {
    let mut tags = Vec::new();
    for movie in movies {
        for tag in &movie.tags {
            if !tags.iter().any(|existing| existing == tag) {
                tags.push(tag.clone());
            }
        }
    }
    tags.sort_by(|left, right| left.to_lowercase().cmp(&right.to_lowercase()));
    tags
}

fn tag_key(movie: &Movie) -> String {
    movie
        .tags
        .iter()
        .map(|tag| tag.to_lowercase())
        .collect::<Vec<_>>()
        .join(", ")
}

/// A missing year stays after every known year, in both directions.
fn compare_year(left: &Movie, right: &Movie, ascending: bool) -> Ordering {
    match (left.year, right.year) {
        (None, None) => Ordering::Equal,
        (None, Some(_)) => Ordering::Greater,
        (Some(_), None) => Ordering::Less,
        (Some(left_year), Some(right_year)) => directed(left_year.cmp(&right_year), ascending),
    }
}
