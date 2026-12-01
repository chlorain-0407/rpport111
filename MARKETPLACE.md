# AI 研究所 App 市集整合

## 身分與資料
Express 在所有路由之前執行 createAcademy().express()，SDK 自動處理 /__academy/selfcheck。
/api/me 回傳平台驗證後的 user、entitlement 和 env，前端顯示會員名稱。
會員資料的 userUuid 一律由 req.academy.user.uuid 寫入，查詢、更新與刪除由同一層強制加上此條件。
會員資料使用 member_ 前綴的七個集合。原有未標會員的集合保留給舊流程，平台會員不會自動取得原有資料。
本專案原有流程沒有獨立登入，使用未歸屬的單一資料區。本機開發保留舊流程。正式站若需在切換前暫時延續舊流程，可由部署端設定 `REPORT111_ALLOW_LEGACY_ACCESS=true`。期間舊資料區與原版相同，無須登入即可使用，請限於經批准的過渡環境。
正式建置預設要求有效會員身分。平台會員一律使用自己的資料區。測試站一律要求有效身分。驗證失敗或帶憑證的請求不會進入舊資料區。
啟用市集前，確認 `REPORT111_ALLOW_LEGACY_ACCESS` 已移除，並維持會員頁面與會員 API 的平台入口關卡。
目前資料沒有店別共用機制，各會員的經紀人設定、物件與報告各自獨立。
既有資料若要移轉，須先確認實際擁有人，再以管理作業搬移到指定會員資料區。

## 依會員刪除
src/server/db.ts 的 deleteUserData(userUuid) 刪除七個會員集合中指定會員的全部文件，可重試。
這是可信任後端管理流程呼叫的函式。沒有提供可帶任意會員編號的公開刪除 API。
原有未歸屬資料不會自動移轉，也不會因會員刪除而被清除。

## 公開路徑登記
只登記 `/api/health`。`GET /api/health` 只回傳 `{"status":"ok"}`。
/__academy/selfcheck 由平台 SDK 自動處理，供平台上架自檢，沿用平台自檢驗證。
/、/assets/*、/api/me 和其餘 /api/* 保留平台入口驗證。
目前沒有 webhook，沒有需要登記的 webhook 公開路徑。

## 程式用戶端與服務登記
目前沒有瀏覽器擴充功能、桌面程式、手機程式或外部服務整合。
用戶端名稱、用途、轉址網址清單為空。
服務名稱、用途、資料目的地清單為空。
平台驗證的會員用戶端若日後登記，可使用現有會員 API，身分仍從 req.academy 取得。
目前所有 req.academyService 請求以 403 拒絕。日後新增服務介面時須指定 service.key，並先呼叫 academy.members.entitlement(userUuid) 確認 active 後才操作會員資料。

## 平台錯誤
前端對自己的 /api 回應統一處理 LOGIN_REQUIRED、SUBSCRIPTION_REQUIRED、INSUFFICIENT_POINTS。
401 或 403 會依平台提供的 login_url 或 subscribe_url 整頁轉址。
402 會顯示點數不足及 upgrade_url 連結。
正式建置收到無有效身分的會員 API 請求時回傳 401 `LOGIN_REQUIRED` 與研究所登入網址。平台入口可另外回傳自己的登入及訂閱網址。

## 設定與 AI
SDK 2.7.0 需要 Node.js 20 以上。本 App 的 Chromium 套件需要 Node.js 22.17 以上的 22.x，或 Node.js 24 以上。部署使用 Node.js 24，依序執行 `npm ci`、`npm run build`、`npm start`。
程式與專案檔案沒有設定 ACADEMY_ 變數，使用 SDK 的 createAcademy() 預設讀取平台注入值。
保留 Gemini 供應商，GEMINI_API_KEY 與 MONGODB_URI 僅後端讀取。
本次沒有改用平台 AI，因此現有 Gemini 呼叫仍使用應用程式設定的 Gemini 額度。
Chromium 的容器相容性仍需由部署環境提供。

## 啟用驗收

1. 部署包含 SDK 串接的提交，再從上架頁執行平台自檢。缺少簽章挑戰的 `/__academy/selfcheck` 回傳 403 JSON 是預期行為。
2. 確認 `/api/health` 可匿名取得。使用未登入的瀏覽器開啟會員頁面與資料 API，確認平台引導登入。
3. 從研究所分別以兩個測試會員開啟 App。用測試資料驗證建立、查詢、修改、刪除和匯出皆以會員身分隔離，再確認刪除函式只移除目標會員的資料。

## 依賴檢查
本次 npm install 額外調整 esbuild 至與 Vite 8.3 相容的版本。npm audit 回報既有 Puppeteer／chromium-bidi／zod 相依鏈有三項 high，需另行評估與相容的 Chromium 版本一起升級。
