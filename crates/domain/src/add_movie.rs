use std::sync::Arc;

use crate::error::DomainError;
use crate::movie::{canonicalize_tag, rating_first, Movie, NewMovie};
use crate::repository::MovieRepository;

const MIN_YEAR: u16 = 1888;
const MAX_YEAR: u16 = 2100;

pub struct AddMovie {
    repo: Arc<dyn MovieRepository>,
}

impl AddMovie {
    pub fn new(repo: Arc<dyn MovieRepository>) -> Self {
        Self { repo }
    }

    pub fn execute(&self, draft: NewMovie) -> Result<Movie, DomainError> {
        let title = draft.title.trim().to_string();
        if title.is_empty() {
            return Err(DomainError::EmptyTitle);
        }
        if !(MIN_YEAR..=MAX_YEAR).contains(&draft.year) {
            return Err(DomainError::YearOutOfRange);
        }
        // The file keeps the entered order. The returned movie shows the score first.
        let saved = self.repo.add(NewMovie {
            title,
            year: draft.year,
            watched: draft.watched,
            tags: normalize_tags(draft.tags),
        })?;
        Ok(rating_first(saved))
    }
}

fn normalize_tags(tags: Vec<String>) -> Vec<String> {
    let mut normalized = Vec::new();
    for tag in tags {
        let tag = tag.trim();
        if tag.is_empty() {
            continue;
        }
        // A score is stored without spaces, so `8 / 10` and `8/10` are one tag.
        let tag = canonicalize_tag(tag);
        if normalized.iter().any(|existing| existing == &tag) {
            continue;
        }
        normalized.push(tag);
    }
    normalized
}
