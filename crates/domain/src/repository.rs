use serde::Serialize;

use crate::error::DomainError;
use crate::movie::{Movie, MovieId, NewMovie};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MovieList {
    pub movies: Vec<Movie>,
    pub warnings: Vec<String>,
}

pub trait MovieRepository: Send + Sync {
    fn list(&self) -> Result<MovieList, DomainError>;
    fn add(&self, movie: NewMovie) -> Result<Movie, DomainError>;
    fn set_watched(&self, id: &MovieId, watched: bool) -> Result<Movie, DomainError>;
}
