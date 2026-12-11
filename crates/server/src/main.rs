#[tokio::main]
async fn main() {
    if let Err(error) = watchlist::run().await {
        eprintln!("{error}");
        std::process::exit(1);
    }
}
