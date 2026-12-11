use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use watchlist_domain::{DomainError, LibrarySettings, SourceConfig, SourceKind};

pub struct FileLibrarySettings {
    path: PathBuf,
}

impl FileLibrarySettings {
    pub fn new(config_dir: impl Into<PathBuf>) -> Self {
        Self {
            path: config_dir.into().join("source.json"),
        }
    }
}

#[derive(Serialize, Deserialize)]
struct StoredSource {
    kind: String,
    path: PathBuf,
}

impl LibrarySettings for FileLibrarySettings {
    fn load(&self) -> Result<Option<SourceConfig>, DomainError> {
        match std::fs::read_to_string(&self.path) {
            Ok(text) => {
                let stored: StoredSource = serde_json::from_str(&text)
                    .map_err(|error| DomainError::Io(error.to_string()))?;
                let kind = match stored.kind.as_str() {
                    "markdown-directory" => SourceKind::MarkdownDirectory,
                    _ => {
                        return Err(DomainError::Io(format!(
                            "unsupported movie source {}",
                            stored.kind
                        )))
                    }
                };
                Ok(Some(SourceConfig {
                    kind,
                    path: stored.path,
                }))
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(DomainError::Io(error.to_string())),
        }
    }

    fn save(&self, config: &SourceConfig) -> Result<(), DomainError> {
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent).map_err(|error| DomainError::Io(error.to_string()))?;
        }
        let stored = StoredSource {
            kind: match config.kind {
                SourceKind::MarkdownDirectory => "markdown-directory".to_string(),
            },
            path: config.path.clone(),
        };
        let text = serde_json::to_string_pretty(&stored)
            .map_err(|error| DomainError::Io(error.to_string()))?;
        std::fs::write(&self.path, text).map_err(|error| DomainError::Io(error.to_string()))
    }
}

impl FileLibrarySettings {
    pub fn config_path(&self) -> &Path {
        &self.path
    }
}
