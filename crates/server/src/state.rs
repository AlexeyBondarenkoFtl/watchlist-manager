use std::path::PathBuf;
use std::sync::{Arc, RwLock};

use watchlist_data::{FileLibrarySettings, FsPathAccess, MarkdownMovieRepository};
use watchlist_domain::{DomainError, IndexPicker, LibrarySettings, MovieRepository, PathAccess};

use crate::random::RandPicker;

#[derive(Clone)]
pub struct AppState {
    pub(crate) settings: Arc<dyn LibrarySettings>,
    pub(crate) access: Arc<dyn PathAccess>,
    pub(crate) repo: Arc<RwLock<Option<Arc<dyn MovieRepository>>>>,
    pub(crate) picker: Arc<dyn IndexPicker>,
}

impl AppState {
    pub fn build(config_dir: impl Into<PathBuf>) -> Result<Self, std::io::Error> {
        let config_dir = config_dir.into();
        std::fs::create_dir_all(&config_dir)?;
        let settings = Arc::new(FileLibrarySettings::new(config_dir));
        let access = Arc::new(FsPathAccess);
        let repo = match settings.load() {
            Ok(Some(config)) if access.require_readable_directory(&config.path).is_ok() => {
                Some(Arc::new(MarkdownMovieRepository::new(config.path)) as Arc<dyn MovieRepository>)
            }
            _ => None,
        };
        Ok(Self {
            settings,
            access,
            repo: Arc::new(RwLock::new(repo)),
            picker: Arc::new(RandPicker),
        })
    }

    pub(crate) fn repository(&self) -> Result<Arc<dyn MovieRepository>, DomainError> {
        if let Some(repo) = self.repo.read().expect("repository lock").clone() {
            return Ok(repo);
        }
        // A saved folder that can no longer be read is a different failure from "never chosen".
        match self.settings.load()? {
            Some(_) => Err(DomainError::NotADirectory),
            None => Err(DomainError::SourceNotConfigured),
        }
    }
}

pub fn config_dir() -> Result<PathBuf, String> {
    directories::ProjectDirs::from("com", "watchlist", "manager")
        .map(|dirs| dirs.config_dir().to_path_buf())
        .ok_or_else(|| "home directory is not available".to_string())
}
