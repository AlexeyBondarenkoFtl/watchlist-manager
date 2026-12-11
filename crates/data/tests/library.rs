use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use watchlist_data::{FileLibrarySettings, FsPathAccess, MarkdownMovieRepository};
use watchlist_domain::{
    AddMovie, DomainError, LibrarySettings, MovieRepository, NewMovie, SetLibraryPath, SetWatched,
};

fn fixtures() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/library")
}

fn copy_library(destination: &std::path::Path) {
    fs::create_dir_all(destination).unwrap();
    for entry in fs::read_dir(fixtures()).unwrap() {
        let entry = entry.unwrap();
        fs::copy(entry.path(), destination.join(entry.file_name())).unwrap();
    }
}

#[test]
fn reads_the_festival_catalog_and_skips_what_is_not_a_movie() {
    let list = MarkdownMovieRepository::new(fixtures()).list().unwrap();
    let mut titles = list
        .movies
        .iter()
        .map(|movie| movie.title.as_str())
        .collect::<Vec<_>>();
    titles.sort();
    assert_eq!(
        titles,
        vec![
            "Pizza Poltergeist, Grey Print",
            "Аплодисменты из соседней квартиры",
            "Белый",
            "Жених и три неразрезанных торта",
            "Кетчуп, поднятый из-под земли",
            "Кукла с вешалки секонд-хенда",
            "Тёща молчит, пылесос работает",
            "Холодильник, который пережил всех",
            "Черновик немого крика",
            "Шашлык, поданный на поминках",
        ]
    );

    let white = list
        .movies
        .iter()
        .find(|movie| movie.title == "Белый")
        .unwrap();
    assert_eq!(white.year, Some(2000));
    assert!(white.watched);
    assert_eq!(white.tags, vec!["3/10", "Йоу"]);

    let draft = list
        .movies
        .iter()
        .find(|movie| movie.title == "Черновик немого крика")
        .unwrap();
    assert_eq!(draft.year, None);
    assert!(!draft.watched);
    assert_eq!(draft.tags, vec!["8/10", "хоррор"]);
    assert_eq!(draft.id.as_str(), "Черновик немого крика.md");

    let vacuum = list
        .movies
        .iter()
        .find(|movie| movie.title == "Тёща молчит, пылесос работает")
        .unwrap();
    assert_eq!(vacuum.year, Some(2014));
    assert_eq!(vacuum.tags, vec!["5/10", "комедия", "быт"]);

    assert!(list
        .warnings
        .iter()
        .any(|warning| warning.contains("битый.md")));
    assert!(list
        .warnings
        .iter()
        .all(|warning| !warning.contains("заметка")));
    assert!(list
        .movies
        .iter()
        .all(|movie| !movie.id.as_str().ends_with(".txt")));
}

#[test]
fn toggling_watched_keeps_unknown_frontmatter_and_the_body() {
    let directory = tempfile::tempdir().unwrap();
    copy_library(directory.path());
    let repo = MarkdownMovieRepository::new(directory.path());
    let id = repo
        .list()
        .unwrap()
        .movies
        .into_iter()
        .find(|movie| movie.title == "Жених и три неразрезанных торта")
        .unwrap()
        .id;

    let updated = SetWatched::new(Arc::new(repo)).execute(&id, false).unwrap();
    assert!(!updated.watched);

    let text = fs::read_to_string(directory.path().join(id.as_str())).unwrap();
    assert!(text.contains("Жених не двигается. Торты тоже."));
    let frontmatter = text.split("---").nth(1).unwrap();
    let value: serde_yml::Value = serde_yml::from_str(frontmatter).unwrap();
    assert_eq!(value["poster"].as_str(), Some("handmade"));
    assert_eq!(value["watched"].as_bool(), Some(false));
    assert_eq!(value["year"].as_u64(), Some(1998));
}

#[test]
fn adds_a_sanitized_file_and_avoids_a_name_collision() {
    let directory = tempfile::tempdir().unwrap();
    let repo = Arc::new(MarkdownMovieRepository::new(directory.path()));
    let add = AddMovie::new(repo.clone());
    let first = add
        .execute(NewMovie {
            title: "a/b: Тёща?".into(),
            year: 2014,
            watched: false,
            tags: vec!["комедия".into()],
        })
        .unwrap();
    assert_eq!(first.id.as_str(), "ab Тёща.md");

    let second = add
        .execute(NewMovie {
            title: "ab Тёща".into(),
            year: 2015,
            watched: true,
            tags: vec![],
        })
        .unwrap();
    assert_eq!(second.id.as_str(), "ab Тёща-2.md");

    let blank = add
        .execute(NewMovie {
            title: "???".into(),
            year: 2000,
            watched: false,
            tags: vec![],
        })
        .unwrap();
    assert_eq!(blank.id.as_str(), "movie.md");
    assert_eq!(repo.list().unwrap().movies.len(), 3);
}

#[test]
fn remembers_the_library_folder_and_rejects_a_file() {
    let directory = tempfile::tempdir().unwrap();
    let library = directory.path().join("movies");
    fs::create_dir(&library).unwrap();
    let settings = Arc::new(FileLibrarySettings::new(directory.path().join("config")));
    let saved = SetLibraryPath::new(settings.clone(), Arc::new(FsPathAccess))
        .execute(library.clone())
        .unwrap();
    assert_eq!(saved.path, library);

    let reloaded = FileLibrarySettings::new(directory.path().join("config"))
        .load()
        .unwrap()
        .unwrap();
    assert_eq!(reloaded.path, library);

    let file = directory.path().join("notes.txt");
    fs::write(&file, "nope").unwrap();
    let rejected = SetLibraryPath::new(settings, Arc::new(FsPathAccess)).execute(file);
    assert_eq!(rejected.unwrap_err(), DomainError::NotADirectory);
}
