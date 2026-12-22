//! Writes or verifies JSON fixtures consumed by the TypeScript test suite.

extern crate std;

use std::path::PathBuf;

pub fn fixture_path(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/sdk/test/fixtures").join(name)
}

/// With `UPDATE_FIXTURES=1` the fixture is rewritten. Otherwise the committed
/// fixture must equal what the contracts produce now.
pub fn check_or_write(name: &str, value: &serde_json::Value) {
    let path = fixture_path(name);
    let rendered = std::format!("{}\n", serde_json::to_string_pretty(value).unwrap());
    if std::env::var("UPDATE_FIXTURES").as_deref() == Ok("1") {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, rendered).unwrap();
        return;
    }
    let existing = std::fs::read_to_string(&path).unwrap_or_else(|_| {
        panic!("missing fixture {}; run `UPDATE_FIXTURES=1 cargo test`", path.display())
    });
    assert_eq!(
        existing, rendered,
        "fixture {} is stale; run `UPDATE_FIXTURES=1 cargo test -p issuerdesk-integration-tests`",
        name
    );
}
