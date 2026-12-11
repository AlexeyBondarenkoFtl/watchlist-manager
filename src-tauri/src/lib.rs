mod commands;
mod di;
mod random;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            app.manage(di::build(app.handle())?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_source,
            commands::set_source,
            commands::list_movies,
            commands::add_movie,
            commands::set_watched,
            commands::random_movie,
        ])
        .run(tauri::generate_context!())
        .expect("error while running watchlist");
}
