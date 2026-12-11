//! Filesystem adapters for the domain ports.

mod access;
mod markdown;
mod settings;

pub use access::FsPathAccess;
pub use markdown::MarkdownMovieRepository;
pub use settings::FileLibrarySettings;
