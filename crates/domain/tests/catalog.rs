use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use watchlist_domain::{
    AddMovie, DomainError, IndexPicker, LibrarySettings, ListMovies, Movie, MovieId, MovieList,
    MovieRepository, NewMovie, PathAccess, PickRandomMovie, RandomQuery, SetLibraryPath,
    SetWatched, Sort, SortKey, SourceConfig, SourceKind,
};

#[test]
fn sorts_the_festival_catalog_by_every_column() {
    let repo = catalog_repo();
    let titles = |sort| {
        ListMovies::new(repo.clone())
            .execute(sort)
            .unwrap()
            .movies
            .into_iter()
            .map(|movie| movie.title)
            .collect::<Vec<_>>()
    };

    assert_eq!(
        titles(Sort {
            key: SortKey::Title,
            ascending: true
        }),
        vec![
            "Pizza Poltergeist, Grey Print",
            "Жених и три неразрезанных торта",
            "Кетчуп, поднятый из-под земли",
            "Кукла с вешалки секонд-хенда",
            "Тёща молчит, пылесос работает",
            "Черновик немого крика",
            "Шашлык, поданный на поминках",
        ]
    );
    assert_eq!(
        titles(Sort {
            key: SortKey::Title,
            ascending: false
        }),
        vec![
            "Шашлык, поданный на поминках",
            "Черновик немого крика",
            "Тёща молчит, пылесос работает",
            "Кукла с вешалки секонд-хенда",
            "Кетчуп, поднятый из-под земли",
            "Жених и три неразрезанных торта",
            "Pizza Poltergeist, Grey Print",
        ]
    );
    assert_eq!(
        titles(Sort {
            key: SortKey::Year,
            ascending: true
        }),
        vec![
            "Кетчуп, поднятый из-под земли",
            "Жених и три неразрезанных торта",
            "Pizza Poltergeist, Grey Print",
            "Тёща молчит, пылесос работает",
            "Шашлык, поданный на поминках",
            "Кукла с вешалки секонд-хенда",
            "Черновик немого крика",
        ]
    );
    assert_eq!(
        titles(Sort {
            key: SortKey::Year,
            ascending: false
        }),
        vec![
            "Кукла с вешалки секонд-хенда",
            "Тёща молчит, пылесос работает",
            "Шашлык, поданный на поминках",
            "Pizza Poltergeist, Grey Print",
            "Жених и три неразрезанных торта",
            "Кетчуп, поднятый из-под земли",
            "Черновик немого крика",
        ]
    );
    assert_eq!(
        titles(Sort {
            key: SortKey::Watched,
            ascending: true
        }),
        vec![
            "Pizza Poltergeist, Grey Print",
            "Кукла с вешалки секонд-хенда",
            "Тёща молчит, пылесос работает",
            "Черновик немого крика",
            "Шашлык, поданный на поминках",
            "Жених и три неразрезанных торта",
            "Кетчуп, поднятый из-под земли",
        ]
    );
    assert_eq!(
        titles(Sort {
            key: SortKey::Watched,
            ascending: false
        }),
        vec![
            "Жених и три неразрезанных торта",
            "Кетчуп, поднятый из-под земли",
            "Pizza Poltergeist, Grey Print",
            "Кукла с вешалки секонд-хенда",
            "Тёща молчит, пылесос работает",
            "Черновик немого крика",
            "Шашлык, поданный на поминках",
        ]
    );
    assert_eq!(
        titles(Sort {
            key: SortKey::Tags,
            ascending: true
        }),
        vec![
            "Шашлык, поданный на поминках",
            "Тёща молчит, пылесос работает",
            "Жених и три неразрезанных торта",
            "Кукла с вешалки секонд-хенда",
            "Кетчуп, поднятый из-под земли",
            "Черновик немого крика",
            "Pizza Poltergeist, Grey Print",
        ]
    );
    assert_eq!(
        titles(Sort {
            key: SortKey::Tags,
            ascending: false
        }),
        vec![
            "Pizza Poltergeist, Grey Print",
            "Кетчуп, поднятый из-под земли",
            "Черновик немого крика",
            "Кукла с вешалки секонд-хенда",
            "Жених и три неразрезанных торта",
            "Тёща молчит, пылесос работает",
            "Шашлык, поданный на поминках",
        ]
    );
}

#[test]
fn rejects_an_empty_title_and_a_year_outside_1888_2100() {
    let repo = empty_repo();
    let add = AddMovie::new(repo.clone());

    assert_eq!(
        add.execute(draft("   ", 2014, false, vec![])).unwrap_err(),
        DomainError::EmptyTitle
    );
    assert_eq!(
        add.execute(draft("Тёща молчит, пылесос работает", 1887, false, vec![]))
            .unwrap_err(),
        DomainError::YearOutOfRange
    );
    assert_eq!(
        add.execute(draft("Тёща молчит, пылесос работает", 2101, false, vec![]))
            .unwrap_err(),
        DomainError::YearOutOfRange
    );

    let saved = add
        .execute(draft(
            "  Тёща молчит, пылесос работает  ",
            1888,
            false,
            vec![" быт ".into(), "быт".into(), "  ".into(), "комедия".into()],
        ))
        .unwrap();
    assert_eq!(saved.title, "Тёща молчит, пылесос работает");
    assert_eq!(saved.year, Some(1888));
    assert_eq!(saved.tags, vec!["быт", "комедия"]);
    assert_eq!(repo.list().unwrap().movies.len(), 1);
}

#[test]
fn toggles_watched_through_the_repository() {
    let repo = catalog_repo();
    let id = MovieId::new("Жених и три неразрезанных торта.md");
    let updated = SetWatched::new(repo).execute(&id, false).unwrap();
    assert!(!updated.watched);
    assert_eq!(updated.id, id);
}

#[test]
fn picks_unwatched_films_inside_the_year_window() {
    let repo = catalog_repo();
    let names = |query, index: usize| {
        PickRandomMovie::new(repo.clone(), Arc::new(FixedPicker(index)))
            .execute(query)
            .unwrap()
            .map(|movie| movie.title)
    };

    let unwatched = BTreeSet::from([
        "Pizza Poltergeist, Grey Print",
        "Кукла с вешалки секонд-хенда",
        "Тёща молчит, пылесос работает",
        "Черновик немого крика",
        "Шашлык, поданный на поминках",
    ]);
    let picked = (0..unwatched.len())
        .map(|index| names(RandomQuery::default(), index).unwrap())
        .collect::<BTreeSet<_>>();
    assert_eq!(picked, unwatched.into_iter().map(str::to_string).collect());

    assert_eq!(
        names(
            RandomQuery {
                year_from: Some(1990),
                year_to: Some(2005),
            },
            0
        )
        .as_deref(),
        Some("Pizza Poltergeist, Grey Print")
    );

    let from_2014 = RandomQuery {
        year_from: Some(2014),
        year_to: Some(2014),
    };
    assert_eq!(
        names(from_2014, 0).as_deref(),
        Some("Тёща молчит, пылесос работает")
    );
    assert_eq!(
        names(from_2014, 1).as_deref(),
        Some("Шашлык, поданный на поминках")
    );

    assert_eq!(
        names(
            RandomQuery {
                year_from: Some(1980),
                year_to: Some(1990),
            },
            0
        ),
        None
    );
}

#[test]
fn saves_a_readable_directory_and_rejects_anything_else() {
    let root = PathBuf::from("/library");
    let settings = Arc::new(MemorySettings::default());
    let saved = SetLibraryPath::new(settings.clone(), Arc::new(OpenDirectories::default()))
        .execute(root.clone())
        .unwrap();
    assert_eq!(saved.kind, SourceKind::MarkdownDirectory);
    assert_eq!(saved.path, root);
    assert_eq!(settings.load().unwrap().unwrap().path, root);

    let missing = SetLibraryPath::new(settings, Arc::new(OpenDirectories::default()))
        .execute(PathBuf::from("/missing"));
    assert_eq!(missing.unwrap_err(), DomainError::NotADirectory);
}

fn draft(title: &str, year: u16, watched: bool, tags: Vec<String>) -> NewMovie {
    NewMovie {
        title: title.into(),
        year,
        watched,
        tags,
    }
}

fn catalog_repo() -> Arc<MemoryRepo> {
    Arc::new(MemoryRepo {
        movies: Mutex::new(catalog()),
    })
}

fn empty_repo() -> Arc<MemoryRepo> {
    Arc::new(MemoryRepo {
        movies: Mutex::new(Vec::new()),
    })
}

/// Stored out of title order so the sort tests have something to rearrange.
/// Random picks follow this order after unwatched films are filtered.
fn catalog() -> Vec<Movie> {
    vec![
        film("Тёща молчит, пылесос работает", Some(2014), false, &["комедия", "быт"]),
        film("Шашлык, поданный на поминках", Some(2014), false, &["комедия"]),
        film("Кукла с вешалки секонд-хенда", Some(2021), false, &["кукла", "хоррор"]),
        film("Pizza Poltergeist, Grey Print", Some(2003), false, &["хоррор", "пицца"]),
        film("Жених и три неразрезанных торта", Some(1998), true, &["комедия", "торт"]),
        film("Кетчуп, поднятый из-под земли", Some(1986), true, &["хоррор"]),
        film("Черновик немого крика", None, false, &["хоррор"]),
    ]
}

fn film(title: &str, year: Option<u16>, watched: bool, tags: &[&str]) -> Movie {
    Movie {
        id: MovieId::new(format!("{title}.md")),
        title: title.to_string(),
        year,
        watched,
        tags: tags.iter().map(|tag| (*tag).to_string()).collect(),
    }
}

struct MemoryRepo {
    movies: Mutex<Vec<Movie>>,
}

impl MovieRepository for MemoryRepo {
    fn list(&self) -> Result<MovieList, DomainError> {
        Ok(MovieList {
            movies: self.movies.lock().expect("catalog").clone(),
            warnings: Vec::new(),
        })
    }

    fn add(&self, movie: NewMovie) -> Result<Movie, DomainError> {
        let movie = Movie {
            id: MovieId::new(format!("{}.md", movie.title)),
            title: movie.title,
            year: Some(movie.year),
            watched: movie.watched,
            tags: movie.tags,
        };
        self.movies.lock().expect("catalog").push(movie.clone());
        Ok(movie)
    }

    fn set_watched(&self, id: &MovieId, watched: bool) -> Result<Movie, DomainError> {
        let mut movies = self.movies.lock().expect("catalog");
        let movie = movies
            .iter_mut()
            .find(|movie| &movie.id == id)
            .ok_or(DomainError::MovieNotFound)?;
        movie.watched = watched;
        Ok(movie.clone())
    }
}

struct FixedPicker(usize);

impl IndexPicker for FixedPicker {
    fn pick(&self, len: usize) -> Option<usize> {
        if len == 0 { None } else { Some(self.0) }
    }
}

#[derive(Default)]
struct MemorySettings {
    value: Mutex<Option<SourceConfig>>,
}

impl LibrarySettings for MemorySettings {
    fn load(&self) -> Result<Option<SourceConfig>, DomainError> {
        Ok(self.value.lock().expect("settings").clone())
    }

    fn save(&self, config: &SourceConfig) -> Result<(), DomainError> {
        *self.value.lock().expect("settings") = Some(config.clone());
        Ok(())
    }
}

#[derive(Default)]
struct OpenDirectories;

impl PathAccess for OpenDirectories {
    fn require_readable_directory(&self, path: &Path) -> Result<(), DomainError> {
        if path == Path::new("/library") {
            Ok(())
        } else {
            Err(DomainError::NotADirectory)
        }
    }
}
