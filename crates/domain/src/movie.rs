use serde::{Deserialize, Serialize};

/// File name inside the library folder. The title can change later without renaming the file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct MovieId(String);

impl MovieId {
    pub fn new(value: impl Into<String>) -> Self {
        Self(value.into())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Movie {
    pub id: MovieId,
    pub title: String,
    pub year: Option<u16>,
    pub watched: bool,
    pub tags: Vec<String>,
}

/// A movie the user is adding. The year is required here; files that already exist may omit it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewMovie {
    pub title: String,
    pub year: u16,
    pub watched: bool,
    pub tags: Vec<String>,
}
