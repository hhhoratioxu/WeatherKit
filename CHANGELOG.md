## v4.0.3-pre.8

### 🆕 New Features
  * none

### 🛠️ Bug Fixes
  * Surge 在辨識並配對「天氣」的台北地點請求後，只將英文地址中完全相符的 `Taiwan China` 縮短為 `Taiwan`。保留 `Taibei` 或 `Taipei` 的原拼寫、中文地名、座標、地區碼、時區與天氣來源。

### 🔣 Dependencies
  * none

### ‼️ Breaking Changes
  * **Surge 解密範圍擴大。** 固定 PRE 模組新增 `dispatcher.is.autonavi.com`。地圖等 App 連到該網域的 HTTPS 流量也會經過解密。關閉文字修正不會移除網域。若不希望解密此網域，請勿啟用此版 PRE 模組。

### 🔄 Other Changes
  * 原訂閱已包含地點腳本，無需另裝。使用 `Storage=Argument`、`Weather.Taiwan=Local` 或 `CWA`，且 `Weather.Mode=Replace` 或 `AppleFirst` 時才處理。原有參數與預設值不變。
  * 只配對指定路徑的 POST 請求。地圖樣本、無法配對、格式不明或超限的回應保持原樣。已儲存的地名可能仍來自系統快取，未驗證新版在實機「天氣」頁尾的顯示。

## v4.0.3-pre.7

### 🆕 New Features
  * Surge 新增 `Weather.Taiwan=CWA`。在 `Replace` 模式下優先合入中央氣象署的鄉鎮實況、相符時段的預報與每日高低溫。未能取得有效資料時，對應欄位保留 Apple。原本的 `Local` 預設值不變。

### 🛠️ Bug Fixes
  * 已辨識的台灣地點遇到重複地區參數、簽名或不支援的時區時，保留原始回應，避免誤用其他地區的替換來源。
  * 相容 WebView 的唯讀請求與回應變數，以及僅在區域變數提供的模組參數。通勤提醒的 `All` 和 `Heavy` 接受不同大小寫。

### 🔣 Dependencies
  * 引入 [taiwan-atlas 2021.9.20](https://github.com/dkaoster/taiwan-atlas) 的簡化鄉鎮邊界資料（MIT），本機比對中央氣象署鄉鎮代碼。未新增執行套件。

### ‼️ Breaking Changes
  * none

### 🔄 Other Changes
  * 僅在合入有效欄位時註明中央氣象署及 Apple Weather。空氣品質、分鐘降水與預警保留 Apple。天氣模組不修改系統搜尋或已儲存的城市名稱。

## v4.0.3-pre.6

### 🆕 New Features
  * 新增 Surge 通勤降雨提醒，預設關閉。可選降雨開始、結束與強降雨，支援自訂時段與提醒範圍，預設以上海市中心約 35 公里為範圍。
  * Surge 模組新增 `Weather.Taiwan=Local`，預設依查詢座標辨識台灣地點並保留 Apple 回傳的當地天氣、空氣品質與預警。設為 `Off` 可沿用原有規則。

### 🛠️ Bug Fixes
  * 修正台灣地點的天氣與可用性查詢被帶入 CN 及 Asia/Shanghai 的問題，保留查詢座標與語言，避免套用中國大陸的替換來源。
  * 修正 WeatherKit 回應已提供的台灣地名欄位。系統搜尋及已儲存的城市名稱由天氣 App 另外管理。

### 🔣 Dependencies
  * none

### ‼️ Breaking Changes
  * none

### 🔄 Other Changes
  * 通勤提醒使用已收到的分鐘降水，不增加輪詢。同一通勤範圍共用去重紀錄。
  * 離線地理資料可能未涵蓋部分小島和海岸。查詢時保留原始 Accept，不增加資料集。

## v4.0.3-pre.5

### 🆕 New Features
  * 新增 AirQuality.Regions，自行指定各地區的 AQI 標準。例如 CN:US 會對明確帶有中國大陸地區碼的請求使用 WAQI 美標。

### 🛠️ Bug Fixes
  * none

### 🔣 Dependencies
  * none

### ‼️ Breaking Changes
  * none

### 🔄 Other Changes
  * 留空沿用既有算法。啟用後，未列出、地區不明或規則無效時保留 Apple 空氣品質資料。新增地區規則、零值及設定優先順序的測試。

## v4.0.3-pre.4

### 🆕 New Features
  * 實況、每小時及每日預報可各自選擇資料源，預設跟隨原有 Weather.Provider。
  * 新增 Apple 優先和 Apple 原始模式。前者僅補缺失或明確不可用的天氣產品，後者停用腳本資料改寫。

### 🛠️ Bug Fixes
  * 修正 WK3 和風天氣的座標型別及 WK2 無原始降水向量時的編碼。
  * 隔離不同請求的設定，避免上一個請求的選擇沿用到下一次。

### 🔣 Dependencies
  * none

### ‼️ Breaking Changes
  * none

### 🔄 Other Changes
  * 保留原有地區限制和資料集設定。未啟用新選項時沿用原有替換模式。

## v4.0.3-pre.3

### 🆕 New Features
  * none

### 🛠️ Bug Fixes
  * 依實際分鐘時段檢查補查結果，忽略已完全過期的降水預報。
  * 小時及每日預報只有在時間吻合且有可用天氣資料時才更新來源，無匹配時保留 Apple 預報與原始回應。

### 🔣 Dependencies
  * none

### ‼️ Breaking Changes
  * none

### 🔄 Other Changes
  * 補充 WK2、WK3 和 JSON 的時段邊界、來源及快取回歸測試。

## v4.0.3-pre.2

### 🆕 New Features
  * none

### 🛠️ Bug Fixes
  * 修復 Apple 將分鐘降水標記為暫時不可用時，WeatherKit 會跳過補查的問題。當請求與設定都包含 `forecastNextHour` 時，依現有設定向彩雲天氣或和風天氣補查。Apple 正常提供的零降水預報仍會保留。
  * 修復和風天氣的分鐘降水經緯度為字串時，WK3 FlatBuffer 無法寫入預報的問題。
  * 補查失敗、分鐘資料為空或時間與降水強度無效時，保留 Apple 原始資料，避免將空值誤判為無雨。

### 🔣 Dependencies
  * none

### ‼️ Breaking Changes
  * none

### 🔄 Other Changes
  * WK2 FlatBuffer 未替換分鐘降水時保留原始資料，省去該欄位的重新編碼。
  * 新增 13 項回歸測試，涵蓋 WK2 與 WK3 FlatBuffer、WK3 JSON、零降水、資料源選擇、地區限制及失敗回退。

## v4.0.3-pre.1

### 🆕 New Features
  * none

### 🛠️ Bug Fixes
  * WK3 JSON 未改寫時保留 Apple 原始正文、ETag 和快取標頭。請求與設定的資料集沒有交集時，直接保留原始回應。

### 🔣 Dependencies
  * none

### ‼️ Breaking Changes
  * none

### 🔄 Other Changes
  * WK3 FlatBuffer 沿用 Apple 小時或每日預報時，省去預報產品的重複 JSON 比較。
  * 補充原樣回傳、供應商失敗或回空、HTTP 304 和 FlatBuffer 預報比較的回歸測試。

## v4.0.2

### 🆕 New Features
  * none

### 🛠️ Bug Fixes
  * 修復 Surge iOS WebView 讀取原始參數字串而忽略模組設定的問題。選擇 `Storage=Argument` 時，`WAQI_InstantCast_US` 等模組設定依既有順序優先於 BoxJs。

### 🔣 Dependencies
  * none

### ‼️ Breaking Changes
  * none

### 🔄 Other Changes
  * 補充 Surge WebView 的設定順序、WK3 JSON／FlatBuffer 空氣品質及 Loon 物件參數回歸測試。

## v4.0.0-beta5

### 🆕 New Features
  * 新增 WeatherKit v3 天气接口支持：当前天气、逐日与逐小时预报、下一小时降水、气象预警和空气质量均可替换或补齐，行为与 v2 对齐。
  * Surge、Loon、Quantumult X、Stash 与 Egern 正式版模块新增 `api.v3.weather` 响应规则，与 v2 拆分匹配。
  * 兼容 v3 接口返回 JSON 时的数据替换，不修改请求 Accept。
  * 各平台模块的 QUIC 拦截规则排除 Apple Relay（`mask-api.icloud.com`）；Quantumult X 不支持复合规则语法，维持原样。

### 🛠️ Bug Fixes
  * 修复彩云云量分数未换算为百分比即取整的问题。 @hhh2210
  * 修复和风天气 CO 浓度的重复换算问题：仅在明确标注 mg/m3 时换算为 µg/m3。 @hhhoratioxu
  * 修复空气质量指数在边界值附近可能被错误分类的问题。 @hhhoratioxu
  * 修复 Quantumult X 响应状态处理异常。
  * 修复 iOS 27.3 上当前天气、逐日与逐小时预报无法替换的问题。
  * 修复彩云与和风数据源在 v3 接口下天气替换失败的问题，并完善彩云风向兼容。
  * 改进 v3 异常天气产品的处理：单个产品读取失败时保留 Apple 原始数据，不影响其他产品。
  * 补齐仓库托管数据源的 v3 图标资源与 WAQI v3 图标分支。

### 🔣 Dependencies
  * 更新 `@nsringo/weatherkit` 至 `2.1.1`。
  * 更新 `@nsnanocat/flatbuffer-root` 至 `1.1.0`。
  * 更新 `@nsnanocat/util` 至 `2.7.5`。

### ‼️ Breaking Changes
  * none

### 🔄 Other Changes
  * `Storage` 选项仅可通过 `$argument` 设置（BoxJs 不再显示），默认值为 `Argument`：配置优先级 database -> PersistentStore (BoxJs) -> $argument；不支持 $argument 的平台不受此选项影响。
  * 移除天气地图拦截规则。
