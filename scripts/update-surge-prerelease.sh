#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || ! "$1" =~ ^v[0-9]+\.[0-9]+\.[0-9]+-[[:alnum:]][[:alnum:].-]*$ ]]; then
    printf 'Usage: %s <published-prerelease-tag>\n' "$0" >&2
    exit 1
fi

cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
if [[ "$(git branch --show-current)" != "codex/weatherkit-subscriptions" ]]; then
    printf 'Run this command on codex/weatherkit-subscriptions.\n' >&2
    exit 1
fi

tag="$1"
repo="hhhoratioxu/WeatherKit"
module="iRingo.WeatherKit.sgmodule"
target="Surge/script/iRingo.WeatherKit.pre.sgmodule"
if [[ -n "$(git status --porcelain -- "$target")" ]]; then
    printf 'Commit or review the existing changes to %s before replacing it.\n' "$target" >&2
    exit 1
fi

release_url="https://github.com/$repo/releases/download/$tag"
download_dir="$(mktemp -d "${TMPDIR:-/tmp}/weatherkit-surge.XXXXXXXX")"
trap 'rm -rf -- "$download_dir"' EXIT

gh api "repos/$repo/releases/tags/$tag" > "$download_dir/release.json"
if ! jq -e --arg tag "$tag" '.tag_name == $tag and .prerelease and (.draft | not)' "$download_dir/release.json" > /dev/null; then
    printf '%s must be a published prerelease.\n' "$tag" >&2
    exit 1
fi

scripts=(request.bundle.js response.bundle.js)
if jq -e 'any(.assets[]; .name == "TaiwanPlaces.js")' "$download_dir/release.json" > /dev/null; then
    scripts+=(TaiwanPlaces.js)
fi
for asset in "$module" "${scripts[@]}"; do
    asset_url="$release_url/$asset"
    digest="$(jq -er --arg name "$asset" --arg url "$asset_url" '
        .assets[]
        | select(.name == $name and .state == "uploaded" and .browser_download_url == $url)
        | .digest | select(type == "string")
    ' "$download_dir/release.json")"
    curl --fail --silent --show-error --location --retry 2 --max-time 35 --output "$download_dir/$asset" "$asset_url"
    actual="$(shasum -a 256 "$download_dir/$asset" | awk '{print $1}')"
    if [[ "$digest" != "sha256:$actual" ]]; then
        printf 'SHA-256 mismatch for %s.\n' "$asset" >&2
        exit 1
    fi
done

script_urls="$(sed -nE 's/.*script-path[[:space:]]*=[[:space:]]*"?([^",[:space:]]+).*/\1/p' "$download_dir/$module" | LC_ALL=C sort -u)"
expected_urls="$(for script in "${scripts[@]}"; do printf '%s/%s\n' "$release_url" "$script"; done | LC_ALL=C sort -u)"
if [[ ${#scripts[@]} -eq 3 ]]; then
    if [[ "$(grep -cF "script-path=$release_url/TaiwanPlaces.js," "$download_dir/$module")" != 2 ]] ||
        ! grep -Fxq "hostname = %APPEND% weatherkit.apple.com, dispatcher.is.autonavi.com" "$download_dir/$module"; then
        printf 'Unexpected Taipei place hooks or MITM hosts.\n' >&2
        exit 1
    fi
fi
if ! rg -Fxq "#!version = ${tag#v}" "$download_dir/$module" || [[ "$script_urls" != "$expected_urls" ]]; then
    printf 'The Surge module must declare %s and use only the verified scripts from the same release.\n' "$tag" >&2
    exit 1
fi

mkdir -p "$(dirname "$target")"
install -m 644 "$download_dir/$module" "$target"
printf '%s is ready at %s.\n' "$tag" "$target"
