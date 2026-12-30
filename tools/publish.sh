#!/bin/sh
# Puts the game online:  sh tools/publish.sh owner/repo "noreply address"
#   main      the source, as one clean version on top of the last published one. Our own history, CLAUDE.md and the address in our commits stay here.
#   gh-pages  the built game for GitHub Pages, where multiplayer goes from browser to browser.
set -e; cd "$(dirname "$0")/.."; repo=$1; mail=$2; url="https://github.com/$repo.git"; [ -n "$mail" ] || { echo "Which repo and which address?"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Commit first."; exit 1; }
top=$(pwd); tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT; name=${repo%%/*}; export GIT_AUTHOR_NAME="$name" GIT_COMMITTER_NAME="$name" GIT_AUTHOR_EMAIL="$mail" GIT_COMMITTER_EMAIL="$mail"
VITE_DIRECT=1 npx vite build --outDir "$tmp/site" --emptyOutDir > "$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }; : > "$tmp/site/.nojekyll"
GIT_INDEX_FILE="$tmp/a" git read-tree HEAD; GIT_INDEX_FILE="$tmp/a" git rm -q --cached CLAUDE.md; tree=$(GIT_INDEX_FILE="$tmp/a" git write-tree)
if git grep -nIiE "$(git config user.email | sed 's/[.]/[.]/g')|[A-Z]:[/\\\\]+Users[/\\\\]" "$tree" -- ':!tools/publish.sh'; then echo "Something private is still in there; nothing was sent."; exit 1; fi
say="${3:-Floppa Highway 7}"; old=$(git ls-remote "$url" refs/heads/main | cut -f1); if [ -n "$old" ]; then git fetch -q "$url" refs/heads/main; src=$(git commit-tree "$tree" -p "$old" -m "$say"); else src=$(git commit-tree "$tree" -m "$say"); fi
site=$(cd "$tmp/site" && export GIT_DIR="$top/.git" GIT_WORK_TREE="$tmp/site" GIT_INDEX_FILE="$tmp/b" && git -c core.autocrlf=false -c core.safecrlf=false add -A -f . && git write-tree); page=$(git commit-tree "$site" -m "$say: built game")
[ "$DRY" ] && { echo "source $src"; echo "site $page"; exit 0; }
git push -q "$url" "$src:refs/heads/main" "+$page:refs/heads/gh-pages"; echo "Sent to $repo"
