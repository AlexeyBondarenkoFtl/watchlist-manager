use std::path::{Path, PathBuf};

use watchlist_domain::{DomainError, PathAccess};

pub struct DirectoryPage {
    pub path: PathBuf,
    pub parent: Option<PathBuf>,
    pub directories: Vec<String>,
}

pub fn list_directory(
    access: &dyn PathAccess,
    path: Option<PathBuf>,
) -> Result<DirectoryPage, DomainError> {
    let path = match path {
        Some(path) => path,
        None => home_dir()?,
    };
    access.require_readable_directory(&path)?;
    let path = std::fs::canonicalize(&path).map_err(|error| DomainError::Io(error.to_string()))?;
    let mut directories = Vec::new();
    for entry in std::fs::read_dir(&path).map_err(|error| DomainError::Io(error.to_string()))? {
        let entry = entry.map_err(|error| DomainError::Io(error.to_string()))?;
        let child = entry.path();
        if !child.is_dir() {
            continue;
        }
        let Some(name) = child.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        directories.push(name.to_string());
    }
    directories.sort_by(|left, right| {
        left.to_lowercase()
            .cmp(&right.to_lowercase())
            .then_with(|| left.cmp(right))
    });
    Ok(DirectoryPage {
        parent: path.parent().map(Path::to_path_buf),
        path,
        directories,
    })
}

fn home_dir() -> Result<PathBuf, DomainError> {
    directories::UserDirs::new()
        .map(|dirs| dirs.home_dir().to_path_buf())
        .ok_or_else(|| DomainError::Io("home directory is not available".to_string()))
}
