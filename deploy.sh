#!/bin/sh
# 把目前的版本放上 https://verybiggest80.github.io/j-home/
set -e
cd "$(dirname "$0")"
npm run build
touch dist/.nojekyll
tree=$(GIT_INDEX_FILE=.git/deploy-index sh -c 'git --work-tree=dist read-tree --empty && git --work-tree=dist add -f -A . && git write-tree')
git fetch -q origin gh-pages 2>/dev/null && parent="-p FETCH_HEAD" || parent=""
commit=$(git commit-tree "$tree" $parent -m "發布 $(git rev-parse --short HEAD)")
git push origin "$commit:refs/heads/gh-pages"
