use std::sync::Arc;

use crate::error::DomainError;
use crate::movie::{rating_first, Movie, MovieId};
use crate::repository::MovieRepository;

pub struct SetWatched {
    repo: Arc<dyn MovieRepository>,
}

impl SetWatched {
    pub fn new(repo: Arc<dyn MovieRepository>) -> Self {
        Self { repo }
    }

    pub fn execute(&self, id: &MovieId, watched: bool) -> Result<Movie, DomainError> {
        self.repo.set_watched(id, watched).map(rating_first)
    }
}
