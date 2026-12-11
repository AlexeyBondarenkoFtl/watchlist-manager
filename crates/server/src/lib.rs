//! HTTP host for the movie list.
//! Controllers and presenters live here. Movie rules stay in `watchlist-domain`.

mod browse;
mod http;
mod present;
mod random;
mod state;

use std::path::PathBuf;

pub use http::router;
pub use state::AppState;

pub async fn run() -> Result<(), String> {
    let options = Options::from_args()?;
    let state = AppState::build(state::config_dir()?).map_err(|error| error.to_string())?;
    let app = router(state, options.static_dir.clone());
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", options.port))
        .await
        .map_err(|error| error.to_string())?;
    let port = listener
        .local_addr()
        .map_err(|error| error.to_string())?
        .port();
    let url = format!("http://127.0.0.1:{port}");
    println!("Watchlist {url}");
    if options.static_dir.is_some() && !options.no_open {
        if let Err(error) = open::that(&url) {
            eprintln!("could not open the browser: {error}");
        }
    }
    axum::serve(listener, app)
        .await
        .map_err(|error| error.to_string())
}

struct Options {
    port: u16,
    static_dir: Option<PathBuf>,
    no_open: bool,
}

impl Options {
    fn from_args() -> Result<Self, String> {
        let mut args = std::env::args().skip(1);
        let mut port = 1420u16;
        let mut static_dir = None;
        let mut no_open = false;
        while let Some(arg) = args.next() {
            match arg.as_str() {
                "--port" => {
                    let value = args.next().ok_or("--port needs a number")?;
                    port = value.parse().map_err(|_| format!("invalid port {value}"))?;
                }
                "--static" => {
                    let value = args.next().ok_or("--static needs a path")?;
                    let dir = PathBuf::from(value);
                    if !dir.join("index.html").is_file() {
                        return Err(format!("interface not found in {}", dir.display()));
                    }
                    static_dir = Some(dir);
                }
                "--no-open" => no_open = true,
                other => return Err(format!("unknown argument {other}")),
            }
        }
        if static_dir.is_none() {
            let build = PathBuf::from("build");
            if build.join("index.html").is_file() {
                static_dir = Some(build);
            }
        }
        Ok(Self {
            port,
            static_dir,
            no_open,
        })
    }
}
