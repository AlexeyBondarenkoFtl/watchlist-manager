/// File name inside the library folder. The title can change later without renaming the file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MovieId(String);

impl MovieId {
    pub fn new(value: impl Into<String>) -> Self {
        Self(value.into())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Movie {
    pub id: MovieId,
    pub title: String,
    pub year: Option<u16>,
    pub watched: bool,
    pub tags: Vec<String>,
}

/// A movie the user is adding. The year is required here; files that already exist may omit it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewMovie {
    pub title: String,
    pub year: u16,
    pub watched: bool,
    pub tags: Vec<String>,
}

/// A score is one of `1/10` through `10/10`. Spaces inside that tag are not part of the score.
pub fn is_rating(tag: &str) -> bool {
    matches!(
        tag,
        "1/10" | "2/10" | "3/10" | "4/10" | "5/10" | "6/10" | "7/10" | "8/10" | "9/10" | "10/10"
    )
}

/// Drop whitespace when the tag is a score. Any other tag is returned unchanged.
pub fn canonicalize_tag(tag: &str) -> String {
    let compact: String = tag
        .chars()
        .filter(|character| !character.is_whitespace())
        .collect();
    if is_rating(&compact) {
        compact
    } else {
        tag.to_string()
    }
}

/// Scores come first, without spaces, in the order they were stored.
/// Two stored spellings of the same score become one tag.
pub fn rating_first(movie: Movie) -> Movie {
    let Movie {
        id,
        title,
        year,
        watched,
        tags,
    } = movie;
    let mut ratings = Vec::new();
    let mut rest = Vec::new();
    for tag in tags {
        let shown = canonicalize_tag(&tag);
        if is_rating(&shown) {
            if ratings.iter().any(|existing| existing == &shown) {
                continue;
            }
            ratings.push(shown);
        } else {
            rest.push(tag);
        }
    }
    ratings.extend(rest);
    Movie {
        id,
        title,
        year,
        watched,
        tags: ratings,
    }
}
