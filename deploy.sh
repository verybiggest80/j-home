#!/bin/sh
# 把目前的版本放上 https://verybiggest80.github.io/j-home/
set -e
cd "$(dirname "$0")"
npm run build
touch dist/.nojekyll
export GIT_INDEX_FILE="$PWD/.git/deploy-index"
git read-tree --empty
(cd dist && git --git-dir=../.git --work-tree=. add -f -A .)
tree=$(git write-tree)
git fetch -q origin gh-pages 2>/dev/null && parent="-p FETCH_HEAD" || parent=""
commit=$(git commit-tree "$tree" $parent -m "發布 $(git rev-parse --short HEAD)")
git push origin "$commit:refs/heads/gh-pages"
