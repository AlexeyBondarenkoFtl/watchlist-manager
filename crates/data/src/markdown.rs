use std::path::{Path, PathBuf};

use serde_yml::{Mapping, Value};
use watchlist_domain::{DomainError, Movie, MovieId, MovieList, MovieRepository, NewMovie};

pub struct MarkdownMovieRepository {
    root: PathBuf,
}

impl MarkdownMovieRepository {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }
}

impl MovieRepository for MarkdownMovieRepository {
    fn list(&self) -> Result<MovieList, DomainError> {
        let mut movies = Vec::new();
        let mut warnings = Vec::new();
        let entries = std::fs::read_dir(&self.root).map_err(io_error)?;
        for entry in entries {
            let entry = entry.map_err(io_error)?;
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(name) = file_name(&path) else {
                warnings.push(path.to_string_lossy().into_owned());
                continue;
            };
            if !name.ends_with(".md") {
                continue;
            }
            let text = match std::fs::read_to_string(&path) {
                Ok(text) => text,
                Err(error) => {
                    warnings.push(format!("{name}: {error}"));
                    continue;
                }
            };
            match parse_movie(&name, &text) {
                Ok(movie) => movies.push(movie),
                Err(reason) => warnings.push(format!("{name}: {reason}")),
            }
        }
        Ok(MovieList { movies, warnings })
    }

    fn add(&self, movie: NewMovie) -> Result<Movie, DomainError> {
        let file_name = allocate_file_name(&self.root, &movie.title);
        let saved = Movie {
            id: MovieId::new(file_name),
            title: movie.title,
            year: Some(movie.year),
            watched: movie.watched,
            tags: movie.tags,
        };
        let path = self.contained_path(&saved.id)?;
        let document = render(&movie_mapping(&saved), "")?;
        write_atomic(&path, &document)?;
        Ok(saved)
    }

    fn set_watched(&self, id: &MovieId, watched: bool) -> Result<Movie, DomainError> {
        let path = self.contained_path(id)?;
        let text = std::fs::read_to_string(&path).map_err(|error| {
            if error.kind() == std::io::ErrorKind::NotFound {
                DomainError::MovieNotFound
            } else {
                io_error(error)
            }
        })?;
        let (frontmatter, body) = split_document(&text).ok_or(DomainError::MovieNotFound)?;
        let mut value: Value = serde_yml::from_str(&frontmatter).map_err(|error| DomainError::Io(error.to_string()))?;
        let Some(mapping) = value.as_mapping_mut() else {
            return Err(DomainError::Io(format!("{} has no frontmatter map", id.as_str())));
        };
        // Only `watched` changes. Unknown keys and the text under the header stay,
        // so a later field or a note is not discarded by a checkbox.
        mapping.insert(Value::String("watched".to_string()), Value::Bool(watched));
        write_atomic(&path, &render(&value, &body)?)?;
        let updated = std::fs::read_to_string(&path).map_err(io_error)?;
        parse_movie(id.as_str(), &updated).map_err(|reason| DomainError::Io(reason))
    }
}

impl MarkdownMovieRepository {
    /// The id is a file name. Reject anything that would leave the library folder.
    fn contained_path(&self, id: &MovieId) -> Result<PathBuf, DomainError> {
        let name = id.as_str();
        if name.is_empty()
            || name == "."
            || name == ".."
            || name.contains('/')
            || name.contains('\\')
            || name.contains('\0')
        {
            return Err(DomainError::MovieNotFound);
        }
        Ok(self.root.join(name))
    }
}

fn movie_mapping(movie: &Movie) -> Value {
    let mut mapping = Mapping::new();
    mapping.insert(Value::String("title".into()), Value::String(movie.title.clone()));
    if let Some(year) = movie.year {
        mapping.insert(
            Value::String("year".into()),
            Value::Number(u64::from(year).into()),
        );
    }
    mapping.insert(Value::String("watched".into()), Value::Bool(movie.watched));
    let tags = movie
        .tags
        .iter()
        .cloned()
        .map(Value::String)
        .collect();
    mapping.insert(Value::String("tags".into()), Value::Sequence(tags));
    Value::Mapping(mapping)
}

fn parse_movie(file_name: &str, text: &str) -> Result<Movie, String> {
    let (frontmatter, _) = split_document(text).ok_or_else(|| "no frontmatter".to_string())?;
    let value: Value = serde_yml::from_str(&frontmatter).map_err(|error| error.to_string())?;
    let Some(mapping) = value.as_mapping() else {
        return Err("frontmatter is not a map".into());
    };
    let title = string_field(mapping, "title").ok_or_else(|| "missing title".to_string())?;
    if title.trim().is_empty() {
        return Err("missing title".into());
    }
    Ok(Movie {
        id: MovieId::new(file_name),
        title,
        year: year_field(mapping)?,
        watched: bool_field(mapping, "watched")?.unwrap_or(false),
        tags: tags_field(mapping)?,
    })
}

fn string_field(mapping: &Mapping, key: &str) -> Option<String> {
    mapping
        .get(Value::String(key.to_string()))
        .and_then(Value::as_str)
        .map(str::to_string)
}

fn bool_field(mapping: &Mapping, key: &str) -> Result<Option<bool>, String> {
    match mapping.get(Value::String(key.to_string())) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => value
            .as_bool()
            .map(Some)
            .ok_or_else(|| format!("{key} is not a boolean")),
    }
}

fn year_field(mapping: &Mapping) -> Result<Option<u16>, String> {
    match mapping.get(Value::String("year".to_string())) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => {
            let year = value
                .as_u64()
                .or_else(|| value.as_i64().and_then(|number| u64::try_from(number).ok()))
                .and_then(|number| u16::try_from(number).ok())
                .ok_or_else(|| "year is not a number".to_string())?;
            Ok(Some(year))
        }
    }
}

fn tags_field(mapping: &Mapping) -> Result<Vec<String>, String> {
    match mapping.get(Value::String("tags".to_string())) {
        None | Some(Value::Null) => Ok(Vec::new()),
        Some(Value::Sequence(tags)) => tags
            .iter()
            .map(|tag| {
                tag.as_str()
                    .map(str::to_string)
                    .ok_or_else(|| "tag is not text".to_string())
            })
            .collect(),
        Some(_) => Err("tags are not a list".into()),
    }
}

fn split_document(text: &str) -> Option<(String, String)> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let rest = text
        .strip_prefix("---\r\n")
        .or_else(|| text.strip_prefix("---\n"))?;
    let mut line_start = 0;
    for (index, character) in rest.char_indices() {
        if character != '\n' {
            continue;
        }
        let mut end = index;
        if rest.as_bytes().get(end.wrapping_sub(1)) == Some(&b'\r') {
            end -= 1;
        }
        if &rest[line_start..end] == "---" {
            return Some((rest[..line_start].to_string(), rest[index + 1..].to_string()));
        }
        line_start = index + 1;
    }
    if &rest[line_start..] == "---" {
        return Some((rest[..line_start].to_string(), String::new()));
    }
    None
}

fn render(value: &Value, body: &str) -> Result<String, DomainError> {
    let mut yaml = serde_yml::to_string(value).map_err(|error| DomainError::Io(error.to_string()))?;
    if let Some(rest) = yaml.strip_prefix("---\n") {
        yaml = rest.to_string();
    }
    if !yaml.ends_with('\n') {
        yaml.push('\n');
    }
    Ok(format!("---\n{yaml}---\n{body}"))
}

/// Windows forbids `<>:"/\|?*` plus trailing dots and spaces.
/// Drop those so the same folder can move between desktops. Other Unicode stays.
fn sanitize_file_stem(title: &str) -> String {
    let mut stem = String::new();
    for character in title.chars() {
        if matches!(character, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
            || character.is_control()
        {
            continue;
        }
        stem.push(character);
    }
    let stem = stem.trim().trim_end_matches(['.', ' ']).trim();
    if stem.is_empty() {
        "movie".to_string()
    } else {
        stem.to_string()
    }
}

fn allocate_file_name(root: &Path, title: &str) -> String {
    let stem = sanitize_file_stem(title);
    let first = format!("{stem}.md");
    if !root.join(&first).exists() {
        return first;
    }
    let mut suffix = 2u32;
    loop {
        let candidate = format!("{stem}-{suffix}.md");
        if !root.join(&candidate).exists() {
            return candidate;
        }
        suffix += 1;
    }
}

fn write_atomic(path: &Path, contents: &str) -> Result<(), DomainError> {
    let temporary = path.with_extension("md.tmp");
    std::fs::write(&temporary, contents).map_err(io_error)?;
    // Windows rename does not replace an existing file.
    if cfg!(windows) {
        let _ = std::fs::remove_file(path);
    }
    std::fs::rename(&temporary, path).map_err(io_error)
}

fn file_name(path: &Path) -> Option<String> {
    path.file_name()?.to_str().map(str::to_string)
}

fn io_error(error: std::io::Error) -> DomainError {
    DomainError::Io(error.to_string())
}
