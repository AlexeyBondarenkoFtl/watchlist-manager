use rand::Rng;
use watchlist_domain::IndexPicker;

pub struct RandPicker;

impl IndexPicker for RandPicker {
    fn pick(&self, len: usize) -> Option<usize> {
        if len == 0 {
            None
        } else {
            Some(rand::rng().random_range(0..len))
        }
    }
}
