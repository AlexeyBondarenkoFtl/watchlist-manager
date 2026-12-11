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
