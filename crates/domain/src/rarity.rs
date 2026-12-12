/// A card face derived from the title and year. It is not stored on the movie.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CardFace {
    pub rarity: Rarity,
    /// 0..3. Shifts the texture of this rarity and does not create another level.
    pub pattern: u8,
}

/// Visual level of a card. Order is common through secret, lowest rank first.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Rarity {
    Common,
    Uncommon,
    Rare,
    HoloRare,
    UltraRare,
    SecretRare,
}

impl Rarity {
    pub fn code(self) -> &'static str {
        match self {
            Self::Common => "common",
            Self::Uncommon => "uncommon",
            Self::Rare => "rare",
            Self::HoloRare => "holo_rare",
            Self::UltraRare => "ultra_rare",
            Self::SecretRare => "secret_rare",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "common" => Some(Self::Common),
            "uncommon" => Some(Self::Uncommon),
            "rare" => Some(Self::Rare),
            "holo_rare" => Some(Self::HoloRare),
            "ultra_rare" => Some(Self::UltraRare),
            "secret_rare" => Some(Self::SecretRare),
            _ => None,
        }
    }
}

/// The same title and year always return the same face. Tags and watched do not enter the key.
pub fn card_face(title: &str, year: Option<u16>) -> CardFace {
    let hash = fnv1a32(face_key(title, year).as_bytes());
    CardFace {
        rarity: rarity_band(hash % 100),
        pattern: ((hash >> 8) % 4) as u8,
    }
}

/// A missing year stays in the key as an empty field, so the face is stable
/// and does not collide with a film that has a year.
fn face_key(title: &str, year: Option<u16>) -> String {
    match year {
        Some(year) => format!("{}:{year}", normalize_title(title)),
        None => format!("{}:", normalize_title(title)),
    }
}

fn normalize_title(title: &str) -> String {
    title
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// FNV-1a 32-bit over the UTF-8 key. `DefaultHasher` is seeded per process.
fn fnv1a32(bytes: &[u8]) -> u32 {
    let mut hash = 2_166_136_261u32;
    for byte in bytes {
        hash ^= u32::from(*byte);
        hash = hash.wrapping_mul(16_777_619);
    }
    hash
}

fn rarity_band(value: u32) -> Rarity {
    match value {
        0..=49 => Rarity::Common,
        50..=74 => Rarity::Uncommon,
        75..=89 => Rarity::Rare,
        90..=96 => Rarity::HoloRare,
        97..=98 => Rarity::UltraRare,
        _ => Rarity::SecretRare,
    }
}
