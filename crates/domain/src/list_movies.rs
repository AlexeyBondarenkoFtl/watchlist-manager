use std::cmp::Ordering;
use std::sync::Arc;

use crate::error::DomainError;
use crate::movie::{rating_first, Movie};
use crate::repository::{MovieList, MovieRepository};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SortKey {
    Title,
    Watched,
    Year,
    Tags,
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

    pub fn execute(&self, sort: Sort) -> Result<MovieList, DomainError> {
        let mut list = self.repo.list()?;
        list.movies
            .sort_by(|left, right| compare_movies(left, right, sort));
        // Scores move first after the comparison. The tags column still compares
        // the stored sequence, so a score in the middle does not change row order.
        list.movies = list.movies.into_iter().map(rating_first).collect();
        Ok(list)
    }
}

fn compare_movies(left: &Movie, right: &Movie, sort: Sort) -> Ordering {
    let primary = match sort.key {
        SortKey::Title => directed(compare_title(left, right), sort.ascending),
        SortKey::Watched => directed(left.watched.cmp(&right.watched), sort.ascending),
        SortKey::Year => compare_year(left, right, sort.ascending),
        SortKey::Tags => directed(tag_key(left).cmp(&tag_key(right)), sort.ascending),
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
