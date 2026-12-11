use std::sync::{Arc, RwLock};

use tauri::{AppHandle, Manager};
use watchlist_data::{FileLibrarySettings, FsPathAccess, MarkdownMovieRepository};
use watchlist_domain::{DomainError, IndexPicker, LibrarySettings, MovieRepository, PathAccess};

use crate::random::RandPicker;

pub struct AppState {
    pub settings: Arc<dyn LibrarySettings>,
    pub access: Arc<dyn PathAccess>,
    pub repo: RwLock<Option<Arc<dyn MovieRepository>>>,
    pub picker: Arc<dyn IndexPicker>,
}

impl AppState {
    pub fn repository(&self) -> Result<Arc<dyn MovieRepository>, DomainError> {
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

pub fn build(app: &AppHandle) -> Result<AppState, Box<dyn std::error::Error>> {
    let config_dir = app.path().app_config_dir()?;
    std::fs::create_dir_all(&config_dir)?;
    let settings = Arc::new(FileLibrarySettings::new(config_dir));
    let access = Arc::new(FsPathAccess);
    let repo = match settings.load() {
        Ok(Some(config)) if access.require_readable_directory(&config.path).is_ok() => {
            Some(Arc::new(MarkdownMovieRepository::new(config.path)) as Arc<dyn MovieRepository>)
        }
        _ => None,
    };
    Ok(AppState {
        settings,
        access,
        repo: RwLock::new(repo),
        picker: Arc::new(RandPicker),
    })
}
