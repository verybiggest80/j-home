# Our Balance（J-Home APP）

夫妻兩人共用的記帳網頁 APP（PWA），資料放在 Firebase（免費 Spark 方案），用 iPhone 的 Safari 加入主畫面使用。

- `src/lib/ledger.ts` 分帳計算；`src/data/firebase.ts` 雲端同步；`src/ui/` 畫面；`firestore.rules` 資料保護規則
- 帳目用 `a`、`b` 兩個位置記人，不記帳號，所以另一半加入前就能先記帳
- 共同行事曆之後放在 `households/{hid}/events`

## 雲端
Firebase 專案 `j-home-166d4`（Spark 免費方案，Firestore 在 asia-east1，電子郵件/密碼登入）。設定在 `src/config.ts`。
改了 `firestore.rules` 要另外到 Firebase 主控台的 Firestore「規則」分頁貼上並發布。

## 上線
網址 https://verybiggest80.github.io/j-home/ （GitHub Pages，`gh-pages` 分支）。執行 `./deploy.sh` 就會建置並更新網站。

## 測試
    npm test                       # 分帳計算
    # 以下需要 Java 25
    npx firebase-tools emulators:exec --only auth,firestore --project demo-jhome "npm run test:sync"
    npx vite build --mode emulator --outDir /tmp/emu
    npx firebase-tools emulators:exec --only auth,firestore --project demo-jhome "node test/phones.mjs /tmp/emu /tmp/shots"
