use std::path::PathBuf;
use std::sync::Arc;

use crate::error::DomainError;
use crate::settings::{LibrarySettings, PathAccess, SourceConfig, SourceKind};

pub struct SetLibraryPath {
    settings: Arc<dyn LibrarySettings>,
    access: Arc<dyn PathAccess>,
}

impl SetLibraryPath {
    pub fn new(settings: Arc<dyn LibrarySettings>, access: Arc<dyn PathAccess>) -> Self {
        Self { settings, access }
    }

    pub fn execute(&self, path: PathBuf) -> Result<SourceConfig, DomainError> {
        self.access.require_readable_directory(&path)?;
        let config = SourceConfig {
            kind: SourceKind::MarkdownDirectory,
            path,
        };
        self.settings.save(&config)?;
        Ok(config)
    }
}
