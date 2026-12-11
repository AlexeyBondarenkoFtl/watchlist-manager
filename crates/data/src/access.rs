use std::path::Path;

use watchlist_domain::{DomainError, PathAccess};

pub struct FsPathAccess;

impl PathAccess for FsPathAccess {
    fn require_readable_directory(&self, path: &Path) -> Result<(), DomainError> {
        match std::fs::metadata(path) {
            Ok(metadata) if metadata.is_dir() => {}
            Ok(_) => return Err(DomainError::NotADirectory),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Err(DomainError::NotADirectory);
            }
            Err(error) => return Err(DomainError::Io(error.to_string())),
        }
        std::fs::read_dir(path).map_err(|error| DomainError::Io(error.to_string()))?;
        Ok(())
    }
}
