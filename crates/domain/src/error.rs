#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum DomainError {
    #[error("title is empty")]
    EmptyTitle,
    #[error("year is out of range")]
    YearOutOfRange,
    #[error("movie source is not configured")]
    SourceNotConfigured,
    #[error("path is not a readable directory")]
    NotADirectory,
    #[error("movie was not found")]
    MovieNotFound,
    #[error("{0}")]
    Io(String),
}

impl DomainError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::EmptyTitle => "empty_title",
            Self::YearOutOfRange => "year_out_of_range",
            Self::SourceNotConfigured => "source_not_configured",
            Self::NotADirectory => "not_a_directory",
            Self::MovieNotFound => "movie_not_found",
            Self::Io(_) => "io",
        }
    }
}
