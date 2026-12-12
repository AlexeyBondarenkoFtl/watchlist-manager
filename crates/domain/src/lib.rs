//! Movie rules and the ports outer layers implement.
//! Nothing in this crate knows which host calls it.

mod add_movie;
mod error;
mod list_movies;
mod movie;
mod pick_random;
mod rarity;
mod repository;
mod set_source;
mod set_watched;
mod settings;

pub use add_movie::AddMovie;
pub use error::DomainError;
pub use list_movies::{CatalogQuery, ListMovies, MovieCatalog, Sort, SortKey};
pub use movie::{Movie, MovieId, NewMovie};
pub use pick_random::{IndexPicker, PickRandomMovie, RandomQuery};
pub use rarity::{card_face, CardFace, Rarity};
pub use repository::{MovieList, MovieRepository};
pub use set_source::SetLibraryPath;
pub use set_watched::SetWatched;
pub use settings::{LibrarySettings, PathAccess, SourceConfig, SourceKind};
