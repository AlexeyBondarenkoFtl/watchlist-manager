use std::sync::Arc;

use crate::error::DomainError;
use crate::movie::{rating_first, Movie};
use crate::repository::MovieRepository;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct RandomQuery {
    pub year_from: Option<u16>,
    pub year_to: Option<u16>,
}

pub trait IndexPicker: Send + Sync {
    fn pick(&self, len: usize) -> Option<usize>;
}

pub struct PickRandomMovie {
    repo: Arc<dyn MovieRepository>,
    picker: Arc<dyn IndexPicker>,
}

impl PickRandomMovie {
    pub fn new(repo: Arc<dyn MovieRepository>, picker: Arc<dyn IndexPicker>) -> Self {
        Self { repo, picker }
    }

    pub fn execute(&self, query: RandomQuery) -> Result<Option<Movie>, DomainError> {
        let list = self.repo.list()?;
        let pool: Vec<Movie> = list
            .movies
            .into_iter()
            .filter(|movie| is_candidate(movie, query))
            .collect();
        let Some(index) = self.picker.pick(pool.len()) else {
            return Ok(None);
        };
        Ok(pool.into_iter().nth(index).map(rating_first))
    }
}

fn is_candidate(movie: &Movie, query: RandomQuery) -> bool {
    if movie.watched {
        return false;
    }
    match (query.year_from, query.year_to) {
        (None, None) => true,
        (Some(from), Some(to)) if from > to => false,
        (from, to) => match movie.year {
            Some(year) => {
                from.is_none_or(|bound| year >= bound) && to.is_none_or(|bound| year <= bound)
            }
            // A year bound cannot include a film that never recorded one.
            None => false,
        },
    }
}
