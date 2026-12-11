use std::path::{Path, PathBuf};

use crate::error::DomainError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceKind {
    MarkdownDirectory,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SourceConfig {
    pub kind: SourceKind,
    pub path: PathBuf,
}

pub trait LibrarySettings: Send + Sync {
    fn load(&self) -> Result<Option<SourceConfig>, DomainError>;
    fn save(&self, config: &SourceConfig) -> Result<(), DomainError>;
}

pub trait PathAccess: Send + Sync {
    fn require_readable_directory(&self, path: &Path) -> Result<(), DomainError>;
}
