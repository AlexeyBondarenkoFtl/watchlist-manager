use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use watchlist_domain::{
    card_face, AddMovie, CatalogQuery, DomainError, IndexPicker, LibrarySettings, ListMovies,
    Movie, MovieCatalog, MovieId, MovieList, MovieRepository, NewMovie, PathAccess,
    PickRandomMovie, RandomQuery, Rarity, SetLibraryPath, SetWatched, Sort, SortKey, SourceConfig,
    SourceKind,
};

#[test]
fn sorts_the_festival_catalog_by_every_column() {
    let repo = catalog_repo();
    let titles = |sort| {
        catalog_of(&repo, sort)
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
fn shows_a_stored_score_first_without_rewriting_it() {
    let repo = Arc::new(MemoryRepo {
        movies: Mutex::new(vec![
            film(
                "Комедия с оценкой",
                Some(2001),
                false,
                &["комедия", "8 / 10", "быт", "8/10", "2/10", "10 / 10"],
            ),
            film(
                "Без оценки",
                Some(2000),
                false,
                &["0/10", "11/10", "мой тег", "8 / 10 баллов"],
            ),
        ]),
    });

    let listed = catalog_of(
        &repo,
        Sort {
            key: SortKey::Title,
            ascending: true,
        },
    );
    assert_eq!(
        tags_of(&listed.movies, "Комедия с оценкой"),
        vec!["8/10", "2/10", "10/10", "комедия", "быт"]
    );
    assert_eq!(
        tags_of(&listed.movies, "Без оценки"),
        vec!["0/10", "11/10", "мой тег", "8 / 10 баллов"]
    );
    assert_eq!(
        tags_of(&repo.list().unwrap().movies, "Комедия с оценкой"),
        vec!["комедия", "8 / 10", "быт", "8/10", "2/10", "10 / 10"]
    );

    let picked = PickRandomMovie::new(repo.clone(), Arc::new(FixedPicker(0)))
        .execute(RandomQuery::default())
        .unwrap()
        .unwrap();
    assert_eq!(picked.title, "Комедия с оценкой");
    assert_eq!(picked.tags, vec!["8/10", "2/10", "10/10", "комедия", "быт"]);

    let updated = SetWatched::new(repo.clone())
        .execute(&picked.id, true)
        .unwrap();
    assert!(updated.watched);
    assert_eq!(
        updated.tags,
        vec!["8/10", "2/10", "10/10", "комедия", "быт"]
    );
    assert_eq!(
        tags_of(&repo.list().unwrap().movies, "Комедия с оценкой"),
        vec!["комедия", "8 / 10", "быт", "8/10", "2/10", "10 / 10"]
    );
}

#[test]
fn stores_a_score_without_spaces_and_returns_it_first() {
    let repo = empty_repo();
    let saved = AddMovie::new(repo.clone())
        .execute(draft(
            "Ночной сеанс",
            1999,
            false,
            vec!["хоррор".into(), "  8 / 10  ".into(), "8/10".into()],
        ))
        .unwrap();
    assert_eq!(saved.tags, vec!["8/10", "хоррор"]);
    assert_eq!(
        tags_of(&repo.list().unwrap().movies, "Ночной сеанс"),
        vec!["хоррор", "8/10"]
    );
}

#[test]
fn sorts_tags_by_the_stored_sequence_when_a_score_sits_in_the_middle() {
    let repo = Arc::new(MemoryRepo {
        movies: Mutex::new(vec![
            film("Яблоко", Some(2001), false, &["комедия", "1/10"]),
            film("Арбуз", Some(2002), false, &["драма", "9/10"]),
        ]),
    });
    let titles = |ascending| {
        catalog_of(
            &repo,
            Sort {
                key: SortKey::Tags,
                ascending,
            },
        )
        .movies
    };

    let ascending = titles(true);
    assert_eq!(
        ascending
            .iter()
            .map(|movie| movie.title.as_str())
            .collect::<Vec<_>>(),
        vec!["Арбуз", "Яблоко"]
    );
    assert_eq!(ascending[0].tags, vec!["9/10", "драма"]);
    assert_eq!(ascending[1].tags, vec!["1/10", "комедия"]);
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

#[test]
fn gives_the_same_face_to_the_same_title_and_year() {
    let face = card_face("  Белый   ", Some(2000));
    assert_eq!(face, card_face("белый", Some(2000)));
    assert_eq!(face.rarity, Rarity::Uncommon);
    assert_eq!(face.pattern, 1);
    assert_ne!(card_face("Белый", Some(2001)), face);
}

#[test]
fn keeps_a_missing_year_on_its_own_face() {
    let face = card_face("Черновик немого крика", None);
    assert_eq!(face.rarity, Rarity::Rare);
    assert_eq!(face.pattern, 3);
    assert_eq!(face, card_face("  Черновик   немого   крика ", None));
    // An omitted year is an empty field, not year 0.
    assert_ne!(face, card_face("Черновик немого крика", Some(0)));
}

#[test]
fn assigns_each_rarity_band_from_the_hash() {
    let edge = |year| card_face("Edge", Some(year));
    assert_eq!(edge(42), card_face("Edge", Some(42)));
    assert_eq!(edge(42).rarity, Rarity::Common);
    assert_eq!(edge(42).pattern, 3);
    assert_eq!(edge(153).rarity, Rarity::Common);
    assert_eq!(edge(31).rarity, Rarity::Uncommon);
    assert_eq!(edge(31).pattern, 1);
    assert_eq!(edge(106).rarity, Rarity::Rare);
    assert_eq!(edge(48).rarity, Rarity::HoloRare);
    assert_eq!(edge(48).pattern, 2);
    assert_eq!(edge(9).rarity, Rarity::UltraRare);
    assert_eq!(edge(9).pattern, 1);

    let band = |year| card_face("Band", Some(year));
    assert_eq!(band(1890).rarity, Rarity::Common);
    assert_eq!(band(1889).rarity, Rarity::Uncommon);
    assert_eq!(band(1889).pattern, 2);
    assert_eq!(band(1893).rarity, Rarity::Rare);
    assert_eq!(band(1888).rarity, Rarity::HoloRare);
    assert_eq!(band(1939).rarity, Rarity::UltraRare);
    assert_eq!(band(1972).rarity, Rarity::SecretRare);
    assert_eq!(band(1972).pattern, 3);
}

#[test]
fn sorts_and_filters_cards_without_shrinking_the_catalog_summary() {
    let repo = catalog_repo();
    let open = |sort, watched, tag: Option<&str>, rarity| {
        ListMovies::new(repo.clone())
            .execute(CatalogQuery {
                sort,
                watched,
                tag: tag.map(str::to_string),
                rarity,
            })
            .unwrap()
    };
    let titles = |catalog: MovieCatalog| {
        catalog
            .movies
            .into_iter()
            .map(|movie| movie.title)
            .collect::<Vec<_>>()
    };
    let by_title = Sort {
        key: SortKey::Title,
        ascending: true,
    };
    let by_rarity = Sort {
        key: SortKey::Rarity,
        ascending: true,
    };

    let full = open(by_rarity, None, None, None);
    assert_eq!(full.total, 7);
    assert_eq!(full.watched_count, 2);
    assert_eq!(
        full.catalog_tags,
        vec!["быт", "комедия", "кукла", "пицца", "торт", "хоррор"]
    );
    assert_eq!(
        titles(full),
        vec![
            "Жених и три неразрезанных торта",
            "Кетчуп, поднятый из-под земли",
            "Тёща молчит, пылесос работает",
            "Шашлык, поданный на поминках",
            "Черновик немого крика",
            "Pizza Poltergeist, Grey Print",
            "Кукла с вешалки секонд-хенда",
        ]
    );

    let secret_first = open(
        Sort {
            key: SortKey::Rarity,
            ascending: false,
        },
        None,
        None,
        None,
    );
    assert_eq!(
        titles(secret_first),
        vec![
            "Pizza Poltergeist, Grey Print",
            "Кукла с вешалки секонд-хенда",
            "Черновик немого крика",
            "Жених и три неразрезанных торта",
            "Кетчуп, поднятый из-под земли",
            "Тёща молчит, пылесос работает",
            "Шашлык, поданный на поминках",
        ]
    );

    let watched = open(by_title, Some(true), None, None);
    assert_eq!(watched.total, 7);
    assert_eq!(watched.watched_count, 2);
    assert_eq!(watched.catalog_tags.len(), 6);
    assert_eq!(
        titles(watched),
        vec![
            "Жених и три неразрезанных торта",
            "Кетчуп, поднятый из-под земли",
        ]
    );

    let blank = open(by_title, None, Some("   "), None);
    assert_eq!(blank.movies.len(), 7);

    let horror = open(by_title, None, Some("хоррор"), None);
    assert_eq!(horror.total, 7);
    assert_eq!(
        titles(horror),
        vec![
            "Pizza Poltergeist, Grey Print",
            "Кетчуп, поднятый из-под земли",
            "Кукла с вешалки секонд-хенда",
            "Черновик немого крика",
        ]
    );

    let holo = open(by_title, None, None, Some(Rarity::HoloRare));
    assert_eq!(holo.total, 7);
    assert_eq!(
        titles(holo),
        vec![
            "Pizza Poltergeist, Grey Print",
            "Кукла с вешалки секонд-хенда",
        ]
    );
    assert_eq!(
        card_face("Pizza Poltergeist, Grey Print", Some(2003)).rarity,
        Rarity::HoloRare
    );
}

#[test]
fn matches_a_score_by_its_shown_tag() {
    let repo = Arc::new(MemoryRepo {
        movies: Mutex::new(vec![film(
            "Комедия с оценкой",
            Some(2001),
            false,
            &["комедия", "8 / 10"],
        )]),
    });
    let listed = ListMovies::new(repo)
        .execute(CatalogQuery {
            sort: Sort {
                key: SortKey::Title,
                ascending: true,
            },
            watched: Some(true),
            tag: Some("8/10".into()),
            rarity: None,
        })
        .unwrap();
    assert!(listed.movies.is_empty());
    assert_eq!(listed.total, 1);
    assert_eq!(listed.watched_count, 0);
    assert_eq!(listed.catalog_tags, vec!["8/10", "комедия"]);

    let shown = ListMovies::new(Arc::new(MemoryRepo {
        movies: Mutex::new(vec![
            film(
                "Комедия с оценкой",
                Some(2001),
                true,
                &["комедия", "8 / 10", "быт"],
            ),
            film("Без оценки", Some(2000), false, &["мой тег"]),
        ]),
    }))
    .execute(CatalogQuery {
        sort: Sort {
            key: SortKey::Title,
            ascending: true,
        },
        watched: None,
        tag: Some("8/10".into()),
        rarity: None,
    })
    .unwrap();
    assert_eq!(shown.movies.len(), 1);
    assert_eq!(shown.movies[0].title, "Комедия с оценкой");
    assert_eq!(shown.total, 2);
    assert_eq!(
        card_face(&shown.movies[0].title, shown.movies[0].year),
        card_face("Комедия с оценкой", Some(2001))
    );
}

fn catalog_of(repo: &Arc<MemoryRepo>, sort: Sort) -> MovieCatalog {
    ListMovies::new(repo.clone())
        .execute(CatalogQuery {
            sort,
            watched: None,
            tag: None,
            rarity: None,
        })
        .unwrap()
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
        film(
            "Тёща молчит, пылесос работает",
            Some(2014),
            false,
            &["комедия", "быт"],
        ),
        film(
            "Шашлык, поданный на поминках",
            Some(2014),
            false,
            &["комедия"],
        ),
        film(
            "Кукла с вешалки секонд-хенда",
            Some(2021),
            false,
            &["кукла", "хоррор"],
        ),
        film(
            "Pizza Poltergeist, Grey Print",
            Some(2003),
            false,
            &["хоррор", "пицца"],
        ),
        film(
            "Жених и три неразрезанных торта",
            Some(1998),
            true,
            &["комедия", "торт"],
        ),
        film(
            "Кетчуп, поднятый из-под земли",
            Some(1986),
            true,
            &["хоррор"],
        ),
        film("Черновик немого крика", None, false, &["хоррор"]),
    ]
}

fn tags_of(movies: &[Movie], title: &str) -> Vec<String> {
    movies
        .iter()
        .find(|movie| movie.title == title)
        .unwrap()
        .tags
        .clone()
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
        if len == 0 {
            None
        } else {
            Some(self.0)
        }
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
