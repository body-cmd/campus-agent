import { entrySchool, visibleSchools } from './entry-config.js';
import {language, languages, schoolName, regionName, areaName, schoolKeywords, normalizeSchoolQuery} from './i18n.js';
import {localDateISO} from './calendar.js';
import {requestedSchool, schoolPreference} from './school-choice.js';
import {setSchoolBackground, renderCampusHero} from './school-background.js';

const $ = id => document.getElementById(id);
const zhCN = language === 'zh-CN';
const zh = language.startsWith('zh');
const NAV_I18N = {
  'zh-CN': ['校园问答','校园广场','生活工具','学习中心','学习工坊','学生工作台','学分追踪','找书'],
  'zh-TW': ['校園問答','校園廣場','生活工具','學習中心','學習工坊','學生工作台','學分追蹤','找書'],
  en: ['Campus chat','Campus','Life','Study room','Studio','Student planner','Credits','Books'],
  ja: ['チャット','キャンパス','生活ツール','学習室','スタジオ','プランナー','単位管理','本を探す'],
  ko: ['채팅','캠퍼스','생활 도구','학습실','스튜디오','플래너','학점 관리','책 찾기'],
  es: ['Consultas','Plaza estudiantil','Vida diaria','Sala de estudio','Taller','Planificador','Créditos','Libros'],
  fr: ['Échanges','Place étudiante','Vie pratique','Espace d’étude','Atelier','Planificateur','Crédits','Livres'],
};
const WEEKDAYS_I18N = {
  'zh-CN': ['一','二','三','四','五','六','日'],
  'zh-TW': ['一','二','三','四','五','六','日'],
  en: ['Mo','Tu','We','Th','Fr','Sa','Su'],
  ja: ['月','火','水','木','金','土','日'],
  ko: ['월','화','수','목','금','토','일'],
  es: ['Lu','Ma','Mi','Ju','Vi','Sá','Do'],
  fr: ['Lu','Ma','Me','Je','Ve','Sa','Di'],
};
const PLACES_I18N = {
  'zh-CN': ['图书馆','食堂','体育馆','校医院','宿舍'],
  'zh-TW': ['圖書館','餐廳','體育館','校醫院','宿舍'],
  en: ['Library','Dining','Gym','Clinic','Dorms'],
  ja: ['図書館','食堂','体育館','保健室','寮'],
  ko: ['도서관','식당','체육관','보건소','기숙사'],
  es: ['Biblioteca','Comedor','Gimnasio','Clínica','Residencias'],
  fr: ['Bibliothèque','Cantine','Gymnase','Infirmerie','Résidences'],
};
// Keyed by the English string (`en`). zh-CN uses `cn`, en uses `en`.
const COPY = {
  'zh-TW': {
    'Campus Assistant':'高校校園助手',
    'Campus':'校園廣場','Campus chat':'校園問答','Student planner':'學生工作台','Credits':'學分追蹤','Books':'找書','All regions':'全部地區','Library':'圖書館','Map':'微縮地圖','Calendar':'校行事曆','Events':'校大事','My journal':'校日誌','Community':'互助與討論',
    'Search':'站內檢索','Campus map':'微縮地圖','Show map':'載入地圖',
    'Loading sends the school and location to Google Maps. Check the campus. If unavailable, use a map link.':'載入時會將學校和地點傳送至 Google 地圖，請核對校區。無法載入時可用上方地圖連結。',
    'Today':'今天','Account':'帳號管理','Refresh':'重新整理','School moderation':'本校內容審核','View hidden':'查看已隱藏',
    'Campus events':'校大事','Community events for the selected month. Verify dates with the university.':'所選月份的同學投稿，正式安排請以學校公告為準。',
    'Share an event':'發佈活動','Only visible to your account. Pick a calendar date to write an entry.':'僅本人帳號可見。在行事曆選一天，記下校園生活。',
    'New entry':'寫日誌','Community board':'校園互助與校友交流','Post':'發佈','All posts':'全部貼文','Unanswered':'待回覆','Active':'活躍討論',
    'Saved':'本機收藏','Open':'進行中','Closed':'已結束','My posts':'我發佈的',
    'Up to 50 recent topics per category. Usernames are public. Affiliations are unverified.':'每類最多顯示最近 50 則。使用者名稱公開，校友及在校身分未經認證。',
    'Clear filters':'清除篩選','Saved post IDs are shared by everyone using this browser profile.':'收藏僅在本機儲存貼文編號，共用此瀏覽器設定檔的使用者皆可檢視。',
    'Regional order uses THE reputation data and editorial judgment.':'地區內排序參考 THE 學術聲譽，未涵蓋部分採用編輯順序。',
    'Suggest a school or feature ↗':'補充學校或提建議 ↗','Category':'發佈類型','Cancel':'取消','Confirm':'確認',
    'Report public content':'檢舉公開內容','Reason':'檢舉原因',
    'The author will not see your report. Each account may report a post once.':'作者看不到你的檢舉紀錄。同一帳號僅可檢舉這則內容一次。',
    'Submit report':'送出檢舉','Search schools':'搜尋學校','Search the library site':'檢索圖書館網站，如借閱規則','Campus or building':'校區、餐廳或教學樓',
    'School':'切換學校','Region':'地區','Province or country':'省市或國家','Next month':'下個月','Previous month':'上個月','Content':'內容',
    'Discussion':'校友交流','Q&A':'課程答疑','Concept or question':'想弄懂的知識點','Course or subject':'課程或學科',
    'Describe your attempt and where you got stuck. No restricted exam content or requests for completed assignments.':'寫下你的嘗試和卡住的步驟。請勿上傳考試題或代寫請求。',
    'Courses':'選課經驗','Course name or code':'課程名稱或代碼','Department and term':'系所與學期',
    'Share prerequisites, language of instruction, workload or registration tips.':'分享先修要求、授課語言、作業量或選課建議。',
    'Housing':'住宿通勤','Area of interest':'想了解的區域','Campus or transport':'校區或交通方式',
    'Share housing and travel tips. No exact addresses, personal contacts or payment requests.':'交流住宿和通勤體驗。請勿發佈具體門牌、個人聯絡方式或付款要求。',
    'New arrivals':'新生與交換','Arrival question':'入學問題','Campus and intake':'校區與入學學期',
    'Ask about orientation, student cards, libraries or language support. Keep ID details private.':'交流報到、校園卡、圖書館和語言支援。請勿公開證件資訊。',
    'Clubs':'社團活動','Club or event':'社團或活動','Date, time and time zone':'日期、時間與時區',
    'Describe who can join, language, accessibility and meeting area.':'說明參加條件、活動語言、無障礙條件和集合區域。',
    'Lost':'尋物','Lost item':'遺失物品','Approximate location and date':'大致地點與日期',
    'Describe the item. Keep one detail private for verification.':'描述外觀，保留一項特徵用於核對。',
    'Found':'招領','Found item':'拾獲物品','Area and date found':'拾取區域與日期',
    'Name the service desk. Leave out ID numbers.':'寫明交給了哪個服務台，請勿公開證件號碼。',
    'Secondhand':'二手','Item name':'物品名稱','Price and currency, or free':'價格與幣別，或免費',
    'Describe condition and pickup area. No payments are processed here.':'描述成色和交接區域。平台不處理支付。',
    'Language exchange':'語言交換','Language offered':'我可以教的語言','Language wanted':'我想練習的語言',
    'Share a practice format, time zone and availability.':'寫下交流方式、時區和方便的時間。',
    'Study groups':'學習夥伴','Course or goal':'課程或學習目標','Schedule and time zone':'時間和時區',
    'Describe your plan, group size and preferred meeting format.':'寫下學習計畫、人數和線上或線下偏好。',
    'All':'全部','Posts, replies or usernames':'搜尋貼文、回覆或使用者名稱','Filter posts':'篩選貼文',
    'Event':'校園活動','Journal':'個人日誌','New topic':'發起討論','Reply':'回覆',
    'Spam':'廣告或洗版','Harassment':'侮辱或騷擾','Exposed personal data':'洩露隱私','Misleading information':'虛假資訊','Other':'其他',
    'Please try again later.':'請稍後再試。','Refresh and check your sign-in.':'送出失敗，請重新整理並確認登入狀態。',
    'Hide this content and replies? You can restore it later.':'隱藏這則內容及其回覆？可在已隱藏清單恢復。',
    'Review changed or failed. Check the queue again.':'審核狀態已變化或操作失敗，請重新核對。',
    'Pending reports':'返回待審核','Loading…':'載入中…','No hidden posts.':'沒有已隱藏的內容。','No pending reports.':'暫無待處理檢舉。',
    ' reports':' 次檢舉','Restore':'恢復公開','Dismiss':'保留內容','Hide':'隱藏內容',
    'Unable to load reports. Refresh to retry.':'無法載入審核佇列，請重新整理。',
    'Amap':'高德地圖','Baidu':'百度地圖','Google Maps':'Google 地圖','Hours':'開放時間',' search':'檢索',
    'Official calendar':'官方行事曆','Find calendar':'官網查行事曆','University':'學校官網','News':'新聞中心','Find news':'檢索新聞',
    'From university news':'校方報導精選','APEC university leaders forum':'清華與港中大（深圳）聯合主辦 APEC 大學領導人論壇',
    'Geography and environment forum':'北大地理與環境講壇暨國際青年論壇','International communication and leadership forum':'復旦舉辦國際傳播與全球領導力論壇',
    'Could not update saved posts. Check browser storage settings.':'無法更新收藏，請檢查瀏覽器儲存設定。',
    '★ Saved':'★ 已收藏','☆ Save':'☆ 收藏',' result':' 則結果',' results':' 則結果',' · Latest reply first':' · 依最新回覆排序',
    'No matches. Try a different keyword or clear filters.':'沒有符合的貼文，請換個關鍵字或清除篩選。',
    'Sign in to see your posts.':'登入後查看自己的貼文。',
    'Your saved posts are outside this school’s recent visible posts.':'收藏的貼文已不在本校最近的可見貼文中。',
    'Select ☆ Save on a post to find it here.':'點擊貼文下的「☆ 收藏」，即可在這裡找到它。',
    'No open posts have replies yet.':'暫無收到回覆的進行中貼文。','No open posts are waiting for a first reply.':'暫無等待首次回覆的貼文。',
    'No posts at this school yet.':'本校暫無貼文。','Update failed. Refresh and check your sign-in.':'更新失敗，請重新整理並檢查登入狀態。',
    ' reply':' 則回覆',' replies':' 則回覆','Reopen':'重新開放','Close listing':'標記結束','Reported':'已檢舉','Report':'檢舉',
    'Delete':'刪除','Remove topic and hide replies?':'刪除話題並隱藏全部回覆？','Delete this entry?':'確認刪除這筆紀錄？',
    'Could not delete. Refresh and retry.':'刪除失敗，請重新整理重試。','Entries ':'活動及日誌 ','No entries':'暫無活動或日誌',
    'Guest':'訪客瀏覽','Sign in':'登入或註冊','No events this month. Share a talk or club activity.':'本月暫無活動，歡迎分享講座、比賽或社團招新。',
    'No entries this month.':'本月還沒有日誌。','Sign in to see private entries.':'登入後查看個人日誌。',
    'Private journals are unavailable in this preview.':'體驗版不支援個人日誌。','Write here':'填寫內容',
    'Sign in via the planner to post or write a journal?':'登入後才能發佈或寫日誌。前往工作台登入？',
    'Date':'日期','Only your account can view this':'僅本人帳號可見',
    ' · Username and post will be public. Avoid personal details.':' · 使用者名稱和內容將公開，請勿發佈個人聯絡方式或隱私資訊。',
    'Please complete all fields.':'請填寫完整內容。','The topic is closed or unavailable.':'原貼已結束或不可見。',
    'Try again in a minute.':'操作過於頻繁，請稍後重試。','Check your account and content.':'儲存失敗，請核對帳號和內容。',
    'Connection lost. Refresh to verify.':'網路異常，請重新整理核實。','Campus time · ':'學校當地時間 · ',' · Campus':' · 校園廣場',
    'All provinces':'全部省市','All locations':'全部所在地',' schools · Select to switch':' 所高校 · 選校後切換',
    'No matches':'未找到學校','Choose school':'請選擇學校','Could not load schools. Reload this page.':'學校目錄載入失敗，請重新整理頁面。',
    'Community unavailable. Try refreshing.':'社群資料載入失敗，請重新整理重試。',
    'Example · fictional':'範例 · 非真實投稿','Blue thermos':'藍色保溫杯','Library · Monday':'圖書館 · 週一',
    'There is a sticker on the lid.':'杯蓋上有一張貼紙。','Folding umbrella':'摺疊傘','Dining hall · Wednesday':'餐廳 · 週三',
    'At the service desk. Please identify the colour.':'已交至服務台，請核對顏色。','Calculus textbook':'微積分教材','Free':'免費',
    'Light annotations, suitable for first-year students.':'有少量筆記，適合大一同學。','Mandarin':'中文','English':'英語',
    'Online on weekends, 20 minutes per language.':'週末線上練習，每種語言各 20 分鐘。','Linear algebra review':'線性代數複習',
    'Sat 14:00 · campus time':'週六 14:00 · 學校當地時間','Practice matrix operations together.':'一起練習矩陣運算。',
    'Are independent events mutually exclusive?':'獨立事件一定互斥嗎？','Probability':'機率論',
    'I tried two coin flips. How do I check this?':'我想到拋兩次硬幣，但不知道如何驗證。',
    'Intro to programming':'程式設計入門','First semester':'第一學期','Is any prior coding experience required?':'沒有程式設計經驗可以選這門課嗎？',
    'Residence to library':'從宿舍到圖書館','Walking':'步行','Is there a covered route on rainy days?':'下雨天有沒有遮雨路線？',
    'Exchange orientation':'交換生報到','New term':'新學期','Where can I pick up a student card?':'在哪裡領取校園卡？',
    'Campus photo walk':'校園攝影散步','Sun 10:00 campus time':'週日 10:00 校園當地時間',
    'Bring a phone camera. Meet at the library entrance.':'歡迎用手機參加，集合點在圖書館入口。',
    'Reading group · select the 15th to see this event':'校園讀書會 · 點擊行事曆的 15 日查看活動',
    'How can I check weekend library hours?':'第一次去圖書館，怎麼查週末的開放時間？',
    'Use the Hours link on the library card. Check branch and holiday notices.':'在圖書館卡片點開放時間，留意分館和假期公告。',
  },
  ja: {
    'Campus Assistant':'キャンパスアシスタント',
    'Campus':'キャンパス','Campus chat':'チャット','Student planner':'プランナー','Credits':'単位管理','Books':'本を探す','All regions':'すべての地域','Library':'図書館','Map':'ミニマップ','Calendar':'学事カレンダー','Events':'キャンパス行事','My journal':'マイ日記','Community':'交流・掲示板',
    'Search':'サイト内検索','Campus map':'ミニマップ','Show map':'地図を表示',
    'Loading sends the school and location to Google Maps. Check the campus. If unavailable, use a map link.':'地図を読み込むと学校名と場所が Google マップに送信されます。表示できない場合は上のリンクをご利用ください。',
    'Today':'今日','Account':'アカウント','Refresh':'更新','School moderation':'学内モデレーション','View hidden':'非表示を表示',
    'Campus events':'キャンパス行事','Community events for the selected month. Verify dates with the university.':'選択月の学生投稿イベントです。正式な日程は大学公式情報をご確認ください。',
    'Share an event':'イベントを投稿','Only visible to your account. Pick a calendar date to write an entry.':'本人のアカウントにのみ表示されます。カレンダーから日付を選んで記録できます。',
    'New entry':'日記を書く','Community board':'キャンパス互助・交流掲示板','Post':'投稿','All posts':'すべての投稿','Unanswered':'未回答','Active':'アクティブ',
    'Saved':'保存済み','Open':'受付中','Closed':'終了','My posts':'自分の投稿',
    'Up to 50 recent topics per category. Usernames are public. Affiliations are unverified.':'各カテゴリ最新 50 件を表示します。ユーザー名は公開され、所属は未認証です。',
    'Clear filters':'フィルターを解除','Saved post IDs are shared by everyone using this browser profile.':'保存した投稿 ID はこのブラウザのプロファイル内で共有されます。',
    'Regional order uses THE reputation data and editorial judgment.':'地域内の並び順は THE 評価データと編集部判断に基づきます。',
    'Suggest a school or feature ↗':'大学・機能を提案 ↗','Category':'カテゴリ','Cancel':'キャンセル','Confirm':'確認',
    'Report public content':'公開コンテンツを報告','Reason':'報告理由',
    'The author will not see your report. Each account may report a post once.':'投稿者に報告は通知されません。1 アカウントにつき 1 回まで報告できます。',
    'Submit report':'報告を送信','Search schools':'大学を検索','Search the library site':'図書館サイトを検索（例：貸出規定）','Campus or building':'キャンパス・食堂・棟名',
    'School':'大学を選択','Region':'地域','Province or country':'省・市または国','Next month':'次の月','Previous month':'前の月','Content':'本文',
    'Discussion':'雑談・交流','Q&A':'授業の質問','Concept or question':'知りたい内容','Course or subject':'科目・分野',
    'Describe your attempt and where you got stuck. No restricted exam content or requests for completed assignments.':'試したことや詰まった点を書いてください。試験問題の転載や課題の代行依頼は禁止です。',
    'Courses':'履修情報','Course name or code':'科目名・コード','Department and term':'学部・学期',
    'Share prerequisites, language of instruction, workload or registration tips.':'履修条件、使用言語、課題量、登録のコツなどを共有できます。',
    'Housing':'住まい・通学','Area of interest':'気になるエリア','Campus or transport':'キャンパス・交通手段',
    'Share housing and travel tips. No exact addresses, personal contacts or payment requests.':'住まいや通学の情報を共有してください。詳細な住所・連絡先・金銭のやり取りは控えてください。',
    'New arrivals':'新入生・交換留学','Arrival question':'入学に関する質問','Campus and intake':'キャンパス・入学時期',
    'Ask about orientation, student cards, libraries or language support. Keep ID details private.':'オリエンテーション、学生証、図書館、言語支援など。身分証番号は書かないでください。',
    'Clubs':'サークル・活動','Club or event':'サークル・イベント','Date, time and time zone':'日時・タイムゾーン',
    'Describe who can join, language, accessibility and meeting area.':'参加条件、使用言語、バリアフリー、集合場所を記入してください。',
    'Lost':'落とし物','Lost item':'紛失したもの','Approximate location and date':'場所の目安・日付',
    'Describe the item. Keep one detail private for verification.':'外観を説明し、本人確認用の特徴を 1 つ残しておいてください。',
    'Found':'拾い物','Found item':'拾ったもの','Area and date found':'拾った場所・日付',
    'Name the service desk. Leave out ID numbers.':'届け先の窓口名を書いてください。身分証番号は書かないでください。',
    'Secondhand':'譲ります・フリマ','Item name':'品物名','Price and currency, or free':'価格と通貨、または無料',
    'Describe condition and pickup area. No payments are processed here.':'状態と受け渡し場所を書いてください。決済機能はありません。',
    'Language exchange':'言語交換','Language offered':'教えられる言語','Language wanted':'練習したい言語',
    'Share a practice format, time zone and availability.':'練習方法、タイムゾーン、都合の良い時間を書いてください。',
    'Study groups':'勉強仲間','Course or goal':'科目・目標','Schedule and time zone':'時間・タイムゾーン',
    'Describe your plan, group size and preferred meeting format.':'学習計画、人数、オンライン／対面の希望を書いてください。',
    'All':'すべて','Posts, replies or usernames':'投稿・返信・ユーザー名を検索','Filter posts':'投稿を絞り込む',
    'Event':'イベント','Journal':'マイ日記','New topic':'新規トピック','Reply':'返信',
    'Spam':'スパム・宣伝','Harassment':'侮辱・ハラスメント','Exposed personal data':'個人情報の露出','Misleading information':'誤情報','Other':'その他',
    'Please try again later.':'しばらくしてからお試しください。','Refresh and check your sign-in.':'送信できませんでした。更新してログイン状態を確認してください。',
    'Hide this content and replies? You can restore it later.':'この投稿と返信を非表示にしますか？後から復元できます。',
    'Review changed or failed. Check the queue again.':'審査状況が変更されたか失敗しました。再度ご確認ください。',
    'Pending reports':'審査待ちに戻る','Loading…':'読み込み中…','No hidden posts.':'非表示の投稿はありません。','No pending reports.':'審査待ちの報告はありません。',
    ' reports':' 件の報告','Restore':'公開に戻す','Dismiss':'却下','Hide':'非表示',
    'Unable to load reports. Refresh to retry.':'審査一覧を読み込めませんでした。更新してください。',
    'Amap':'高徳地図','Baidu':'百度地図','Google Maps':'Google マップ','Hours':'開館時間',' search':'検索',
    'Official calendar':'公式学年暦','Find calendar':'学年暦を検索','University':'公式サイト','News':'ニュース','Find news':'ニュースを検索',
    'From university news':'大学ニュースピックアップ','APEC university leaders forum':'清華・港中大（深圳）共催 APEC 大学長フォーラム',
    'Geography and environment forum':'北大 地理・環境フォーラムおよび国際若手フォーラム','International communication and leadership forum':'復旦 国際コミュニケーション・リーダーシップフォーラム',
    'Could not update saved posts. Check browser storage settings.':'保存状態を更新できませんでした。ブラウザの保存設定を確認してください。',
    '★ Saved':'★ 保存済み','☆ Save':'☆ 保存',' result':' 件',' results':' 件',' · Latest reply first':' · 最新返信順',
    'No matches. Try a different keyword or clear filters.':'一致する投稿がありません。別のキーワードを試すか絞り込みを解除してください。',
    'Sign in to see your posts.':'自分の投稿を見るにはログインしてください。',
    'Your saved posts are outside this school’s recent visible posts.':'保存した投稿はこの大学の最新の表示範囲外です。',
    'Select ☆ Save on a post to find it here.':'投稿の「☆ 保存」を押すとここに表示されます。',
    'No open posts have replies yet.':'まだ返信のある受付中の投稿はありません。','No open posts are waiting for a first reply.':'返信待ちの投稿はありません。',
    'No posts at this school yet.':'この大学にはまだ投稿がありません。','Update failed. Refresh and check your sign-in.':'更新に失敗しました。更新してログイン状態を確認してください。',
    ' reply':' 件の返信',' replies':' 件の返信','Reopen':'再開','Close listing':'終了にする','Reported':'報告済み','Report':'報告',
    'Delete':'削除','Remove topic and hide replies?':'トピックを削除し、返信をすべて非表示にしますか？','Delete this entry?':'この記録を削除しますか？',
    'Could not delete. Refresh and retry.':'削除できませんでした。更新してやり直してください。','Entries ':'記録 ','No entries':'記録なし',
    'Guest':'ゲスト閲覧','Sign in':'ログイン','No events this month. Share a talk or club activity.':'今月のイベントはまだありません。講演会やサークル活動を共有できます。',
    'No entries this month.':'今月の日記はまだありません。','Sign in to see private entries.':'マイ日記を見るにはログインしてください。',
    'Private journals are unavailable in this preview.':'このプレビュー版ではマイ日記は利用できません。','Write here':'本文を入力',
    'Sign in via the planner to post or write a journal?':'投稿や日記にはログインが必要です。プランナーでログインしますか？',
    'Date':'日付','Only your account can view this':'本人のアカウントのみ閲覧可能',
    ' · Username and post will be public. Avoid personal details.':' · ユーザー名と本文は公開されます。個人情報は書かないでください。',
    'Please complete all fields.':'すべての項目を入力してください。','The topic is closed or unavailable.':'このトピックは終了したか表示できません。',
    'Try again in a minute.':'操作が多すぎます。しばらくしてからお試しください。','Check your account and content.':'保存できませんでした。アカウントと内容を確認してください。',
    'Connection lost. Refresh to verify.':'通信が中断しました。更新して確認してください。','Campus time · ':'現地時間 · ',' · Campus':' · キャンパス',
    'All provinces':'すべての省・市','All locations':'すべての地域',' schools · Select to switch':' 校 · 選択して切替',
    'No matches':'該当なし','Choose school':'大学を選択','Could not load schools. Reload this page.':'大学一覧を読み込めませんでした。ページを再読み込みしてください。',
    'Community unavailable. Try refreshing.':'コミュニティを読み込めませんでした。更新してください。',
    'Example · fictional':'例 · 架空の投稿','Blue thermos':'青い水筒','Library · Monday':'図書館 · 月曜',
    'There is a sticker on the lid.':'フタにステッカーが貼ってあります。','Folding umbrella':'折りたたみ傘','Dining hall · Wednesday':'食堂 · 水曜',
    'At the service desk. Please identify the colour.':'窓口で預かっています。色をお知らせください。','Calculus textbook':'微積分学の教科書','Free':'無料',
    'Light annotations, suitable for first-year students.':'少し書き込みあり。1 年生におすすめです。','Mandarin':'中国語','English':'英語',
    'Online on weekends, 20 minutes per language.':'週末オンライン、各言語 20 分ずつ。','Linear algebra review':'線形代数の復習',
    'Sat 14:00 · campus time':'土曜 14:00 · 現地時間','Practice matrix operations together.':'一緒に行列計算を練習しましょう。',
    'Are independent events mutually exclusive?':'独立事象は必ず排反ですか？','Probability':'確率論',
    'I tried two coin flips. How do I check this?':'コイン 2 枚で考えてみましたが、確かめ方がわかりません。',
    'Intro to programming':'プログラミング入門','First semester':'1 学期','Is any prior coding experience required?':'未経験でも履修できますか？',
    'Residence to library':'寮から図書館まで','Walking':'徒歩','Is there a covered route on rainy days?':'雨の日に濡れずに行けるルートはありますか？',
    'Exchange orientation':'交換留学生オリエンテーション','New term':'新学期','Where can I pick up a student card?':'学生証はどこで受け取れますか？',
    'Campus photo walk':'キャンパス撮影散歩','Sun 10:00 campus time':'日曜 10:00 現地時間',
    'Bring a phone camera. Meet at the library entrance.':'スマホで参加できます。図書館入口集合です。',
    'Reading group · select the 15th to see this event':'読書会 · 15 日を選択するとイベントが表示されます',
    'How can I check weekend library hours?':'初めて図書館に行きますが、週末の開館時間はどこで確認できますか？',
    'Use the Hours link on the library card. Check branch and holiday notices.':'図書館カードの「開館時間」リンクを確認し、分館や祝日のお知らせにもご注意ください。',
  },
  ko: {
    'Campus Assistant':'캠퍼스 도우미',
    'Campus':'캠퍼스','Campus chat':'채팅','Student planner':'플래너','Credits':'학점 관리','Books':'책 찾기','All regions':'모든 지역','Library':'도서관','Map':'미니 지도','Calendar':'학사 달력','Events':'캠퍼스 행사','My journal':'내 일지','Community':'커뮤니티',
    'Search':'사이트 검색','Campus map':'미니 지도','Show map':'지도 보기',
    'Loading sends the school and location to Google Maps. Check the campus. If unavailable, use a map link.':'지도를 불러오면 학교와 위치가 Google 지도로 전송됩니다. 캠퍼스를 확인하고, 열리지 않으면 위 링크를 이용하세요.',
    'Today':'오늘','Account':'계정','Refresh':'새로고침','School moderation':'학교 콘텐츠 검토','View hidden':'숨긴 글 보기',
    'Campus events':'캠퍼스 행사','Community events for the selected month. Verify dates with the university.':'선택한 달의 학생 제보 행사입니다. 정확한 일정은 학교 공지를 확인하세요.',
    'Share an event':'행사 올리기','Only visible to your account. Pick a calendar date to write an entry.':'내 계정에서만 볼 수 있습니다. 달력에서 날짜를 골라 기록하세요.',
    'New entry':'일지 쓰기','Community board':'캠퍼스 상호 지원 및 교류','Post':'글쓰기','All posts':'전체 글','Unanswered':'답변 대기','Active':'활발한 글',
    'Saved':'저장됨','Open':'진행 중','Closed':'마감','My posts':'내 글',
    'Up to 50 recent topics per category. Usernames are public. Affiliations are unverified.':'분류당 최근 50개까지 표시됩니다. 사용자 이름은 공개되며 소속은 미인증입니다.',
    'Clear filters':'필터 초기화','Saved post IDs are shared by everyone using this browser profile.':'저장한 글 ID는 이 브라우저 프로필을 함께 쓰는 사용자에게 공유됩니다.',
    'Regional order uses THE reputation data and editorial judgment.':'지역 내 순서는 THE 평판 데이터와 편집 기준을 참고합니다.',
    'Suggest a school or feature ↗':'학교·기능 제안 ↗','Category':'분류','Cancel':'취소','Confirm':'확인',
    'Report public content':'공개 콘텐츠 신고','Reason':'신고 사유',
    'The author will not see your report. Each account may report a post once.':'작성자는 신고 내역을 볼 수 없습니다. 계정당 한 번만 신고할 수 있습니다.',
    'Submit report':'신고 제출','Search schools':'학교 검색','Search the library site':'도서관 사이트 검색(예: 대출 규정)','Campus or building':'캠퍼스, 식당 또는 건물',
    'School':'학교 선택','Region':'지역','Province or country':'지역 또는 국가','Next month':'다음 달','Previous month':'이전 달','Content':'내용',
    'Discussion':'자유 교류','Q&A':'수업 질문','Concept or question':'궁금한 개념','Course or subject':'과목 또는 분야',
    'Describe your attempt and where you got stuck. No restricted exam content or requests for completed assignments.':'시도한 내용과 막힌 부분을 적어 주세요. 시험 문제 유출이나 과제 대필 요청은 금지됩니다.',
    'Courses':'수강 경험','Course name or code':'과목명 또는 코드','Department and term':'학과 및 학기',
    'Share prerequisites, language of instruction, workload or registration tips.':'선수 과목, 강의 언어, 과제량, 수강 신청 팁을 나눠 주세요.',
    'Housing':'주거·통학','Area of interest':'관심 지역','Campus or transport':'캠퍼스 또는 교통편',
    'Share housing and travel tips. No exact addresses, personal contacts or payment requests.':'주거와 통학 경험을 공유하세요. 정확한 주소, 개인 연락처, 결제 요청은 올리지 마세요.',
    'New arrivals':'신입·교환학생','Arrival question':'입학 질문','Campus and intake':'캠퍼스 및 입학 학기',
    'Ask about orientation, student cards, libraries or language support. Keep ID details private.':'오리엔테이션, 학생증, 도서관, 언어 지원 등. 신분증 정보는 비공개로 하세요.',
    'Clubs':'동아리·행사','Club or event':'동아리 또는 행사','Date, time and time zone':'날짜, 시간 및 시간대',
    'Describe who can join, language, accessibility and meeting area.':'참가 조건, 진행 언어, 접근성, 모이는 장소를 적어 주세요.',
    'Lost':'분실','Lost item':'분실 물품','Approximate location and date':'대략적인 장소와 날짜',
    'Describe the item. Keep one detail private for verification.':'외관을 설명하되 확인용 특징 한 가지는 남겨 두세요.',
    'Found':'습득','Found item':'습득 물품','Area and date found':'습득 장소와 날짜',
    'Name the service desk. Leave out ID numbers.':'맡긴 안내 데스크를 적고 신분증 번호는 적지 마세요.',
    'Secondhand':'중고거래','Item name':'물품명','Price and currency, or free':'가격 및 통화, 또는 무료',
    'Describe condition and pickup area. No payments are processed here.':'상태와 거래 장소를 적어 주세요. 결제는 지원하지 않습니다.',
    'Language exchange':'언어 교환','Language offered':'알려줄 수 있는 언어','Language wanted':'연습하고 싶은 언어',
    'Share a practice format, time zone and availability.':'연습 방식, 시간대, 가능한 시간을 적어 주세요.',
    'Study groups':'스터디','Course or goal':'과목 또는 목표','Schedule and time zone':'시간 및 시간대',
    'Describe your plan, group size and preferred meeting format.':'학습 계획, 인원, 온라인/오프라인 선호를 적어 주세요.',
    'All':'전체','Posts, replies or usernames':'글, 댓글, 사용자 이름 검색','Filter posts':'글 필터',
    'Event':'행사','Journal':'일지','New topic':'새 글','Reply':'답글',
    'Spam':'스팸·광고','Harassment':'욕설·괴롭힘','Exposed personal data':'개인정보 노출','Misleading information':'허위 정보','Other':'기타',
    'Please try again later.':'잠시 후 다시 시도하세요.','Refresh and check your sign-in.':'제출하지 못했습니다. 새로고침 후 로그인 상태를 확인하세요.',
    'Hide this content and replies? You can restore it later.':'이 글과 답글을 숨길까요? 나중에 복원할 수 있습니다.',
    'Review changed or failed. Check the queue again.':'검토 상태가 바뀌었거나 실패했습니다. 다시 확인하세요.',
    'Pending reports':'대기 목록으로','Loading…':'불러오는 중…','No hidden posts.':'숨긴 글이 없습니다.','No pending reports.':'대기 중인 신고가 없습니다.',
    ' reports':'건 신고','Restore':'공개로 복원','Dismiss':'유지','Hide':'숨기기',
    'Unable to load reports. Refresh to retry.':'검토 목록을 불러오지 못했습니다. 새로고침하세요.',
    'Amap':'고덕지도','Baidu':'바이두지도','Google Maps':'Google 지도','Hours':'운영 시간',' search':' 검색',
    'Official calendar':'공식 학사 일정','Find calendar':'학사 일정 찾기','University':'공식 웹사이트','News':'뉴스','Find news':'뉴스 검색',
    'From university news':'학교 소식','APEC university leaders forum':'칭화·홍콩중문대(선전) 공동 APEC 대학 총장 포럼',
    'Geography and environment forum':'베이징대 지리·환경 및 국제 청년 포럼','International communication and leadership forum':'푸단대 국제 커뮤니케이션·리더십 포럼',
    'Could not update saved posts. Check browser storage settings.':'저장 목록을 업데이트하지 못했습니다. 브라우저 저장소 설정을 확인하세요.',
    '★ Saved':'★ 저장됨','☆ Save':'☆ 저장',' result':'개 결과',' results':'개 결과',' · Latest reply first':' · 최신 답글순',
    'No matches. Try a different keyword or clear filters.':'일치하는 글이 없습니다. 다른 검색어를 쓰거나 필터를 초기화하세요.',
    'Sign in to see your posts.':'내 글을 보려면 로그인하세요.',
    'Your saved posts are outside this school’s recent visible posts.':'저장한 글이 이 학교의 최근 공개 글 범위를 벗어났습니다.',
    'Select ☆ Save on a post to find it here.':'글의 “☆ 저장”을 누르면 여기에서 찾을 수 있습니다.',
    'No open posts have replies yet.':'아직 답글이 달린 진행 중 글이 없습니다.','No open posts are waiting for a first reply.':'첫 답글을 기다리는 글이 없습니다.',
    'No posts at this school yet.':'아직 이 학교에 올라온 글이 없습니다.','Update failed. Refresh and check your sign-in.':'업데이트에 실패했습니다. 새로고침 후 로그인 상태를 확인하세요.',
    ' reply':'개 답글',' replies':'개 답글','Reopen':'다시 열기','Close listing':'마감하기','Reported':'신고됨','Report':'신고',
    'Delete':'삭제','Remove topic and hide replies?':'글을 삭제하고 모든 답글을 숨길까요?','Delete this entry?':'이 기록을 삭제할까요?',
    'Could not delete. Refresh and retry.':'삭제하지 못했습니다. 새로고침 후 다시 시도하세요.','Entries ':'기록 ','No entries':'기록 없음',
    'Guest':'게스트','Sign in':'로그인','No events this month. Share a talk or club activity.':'이번 달 행사가 없습니다. 강연이나 동아리 활동을 공유해 보세요.',
    'No entries this month.':'이번 달 일지가 없습니다.','Sign in to see private entries.':'개인 일지를 보려면 로그인하세요.',
    'Private journals are unavailable in this preview.':'이 미리보기에서는 개인 일지를 지원하지 않습니다.','Write here':'내용을 입력하세요',
    'Sign in via the planner to post or write a journal?':'글이나 일지를 쓰려면 로그인이 필요합니다. 플래너로 이동할까요?',
    'Date':'날짜','Only your account can view this':'내 계정에서만 볼 수 있습니다',
    ' · Username and post will be public. Avoid personal details.':' · 사용자 이름과 내용은 공개됩니다. 개인정보는 올리지 마세요.',
    'Please complete all fields.':'모든 항목을 입력해 주세요.','The topic is closed or unavailable.':'마감되었거나 볼 수 없는 글입니다.',
    'Try again in a minute.':'요청이 너무 많습니다. 잠시 후 다시 시도하세요.','Check your account and content.':'저장하지 못했습니다. 계정과 내용을 확인하세요.',
    'Connection lost. Refresh to verify.':'연결이 끊겼습니다. 새로고침해 확인하세요.','Campus time · ':'현지 시간 · ',' · Campus':' · 캠퍼스',
    'All provinces':'모든 지역','All locations':'모든 위치',' schools · Select to switch':'개 학교 · 선택하여 전환',
    'No matches':'일치하는 학교 없음','Choose school':'학교 선택','Could not load schools. Reload this page.':'학교 목록을 불러오지 못했습니다. 새로고침하세요.',
    'Community unavailable. Try refreshing.':'커뮤니티를 불러오지 못했습니다. 새로고침하세요.',
    'Example · fictional':'예시 · 가상 게시물','Blue thermos':'파란 보온병','Library · Monday':'도서관 · 월요일',
    'There is a sticker on the lid.':'뚜껑에 스티커가 붙어 있습니다.','Folding umbrella':'접이식 우산','Dining hall · Wednesday':'식당 · 수요일',
    'At the service desk. Please identify the colour.':'안내 데스크에 맡겼습니다. 색상을 알려 주세요.','Calculus textbook':'미적분학 교재','Free':'무료',
    'Light annotations, suitable for first-year students.':'필기가 조금 있으며 1학년에 적합합니다.','Mandarin':'중국어','English':'영어',
    'Online on weekends, 20 minutes per language.':'주말 온라인, 언어당 20분씩.','Linear algebra review':'선형대수 복습',
    'Sat 14:00 · campus time':'토 14:00 · 현지 시간','Practice matrix operations together.':'함께 행렬 연산을 연습해요.',
    'Are independent events mutually exclusive?':'독립 사건은 항상 배반 사건인가요?','Probability':'확률론',
    'I tried two coin flips. How do I check this?':'동전을 두 번 던져 봤는데 어떻게 확인하는지 모르겠어요.',
    'Intro to programming':'프로그래밍 입문','First semester':'1학기','Is any prior coding experience required?':'코딩 경험이 없어도 수강할 수 있나요?',
    'Residence to library':'기숙사에서 도서관까지','Walking':'도보','Is there a covered route on rainy days?':'비 오는 날 지붕이 있는 길이 있나요?',
    'Exchange orientation':'교환학생 오리엔테이션','New term':'새 학기','Where can I pick up a student card?':'학생증은 어디에서 받나요?',
    'Campus photo walk':'캠퍼스 사진 산책','Sun 10:00 campus time':'일 10:00 현지 시간',
    'Bring a phone camera. Meet at the library entrance.':'휴대폰 카메라로 참여 가능. 도서관 입구에서 만나요.',
    'Reading group · select the 15th to see this event':'독서 모임 · 15일을 선택해 행사를 확인하세요',
    'How can I check weekend library hours?':'처음 도서관에 가는데 주말 운영 시간은 어디서 확인하나요?',
    'Use the Hours link on the library card. Check branch and holiday notices.':'도서관 카드의 운영 시간 링크를 확인하고 분관 및 휴일 공지를 확인하세요.',
  },
  es: {
    'Campus Assistant':'Asistente del campus',
    'Campus':'Plaza estudiantil','Campus chat':'Consultas','Student planner':'Planificador','Credits':'Créditos','Books':'Libros','All regions':'Todas las regiones','Library':'Biblioteca','Map':'Mapa','Calendar':'Calendario','Events':'Eventos','My journal':'Mi diario','Community':'Comunidad',
    'Search':'Buscar','Campus map':'Mapa del campus','Show map':'Mostrar mapa',
    'Loading sends the school and location to Google Maps. Check the campus. If unavailable, use a map link.':'Al cargar se envía la universidad y el lugar a Google Maps. Comprueba el campus o usa los enlaces de arriba.',
    'Today':'Hoy','Account':'Cuenta','Refresh':'Actualizar','School moderation':'Moderación','View hidden':'Ver ocultos',
    'Campus events':'Eventos del campus','Community events for the selected month. Verify dates with the university.':'Eventos publicados por estudiantes para el mes elegido. Verifica las fechas con la universidad.',
    'Share an event':'Compartir evento','Only visible to your account. Pick a calendar date to write an entry.':'Solo visible para tu cuenta. Elige una fecha en el calendario para escribir.',
    'New entry':'Nueva entrada','Community board':'Tablón comunitario','Post':'Publicar','All posts':'Todas','Unanswered':'Sin respuesta','Active':'Activas',
    'Saved':'Guardadas','Open':'Abiertas','Closed':'Cerradas','My posts':'Mis publicaciones',
    'Up to 50 recent topics per category. Usernames are public. Affiliations are unverified.':'Hasta 50 temas recientes por categoría. Los usuarios son públicos; la afiliación no está verificada.',
    'Clear filters':'Limpiar filtros','Saved post IDs are shared by everyone using this browser profile.':'Los ID guardados se comparten con quien use este perfil del navegador.',
    'Regional order uses THE reputation data and editorial judgment.':'El orden regional usa datos de reputación THE y criterio editorial.',
    'Suggest a school or feature ↗':'Sugerir universidad o función ↗','Category':'Categoría','Cancel':'Cancelar','Confirm':'Confirmar',
    'Report public content':'Denunciar contenido público','Reason':'Motivo',
    'The author will not see your report. Each account may report a post once.':'El autor no verá tu denuncia. Cada cuenta puede denunciar una vez.',
    'Submit report':'Enviar denuncia','Search schools':'Buscar universidades','Search the library site':'Buscar en la biblioteca','Campus or building':'Campus o edificio',
    'School':'Universidad','Region':'Región','Province or country':'Provincia o país','Next month':'Mes siguiente','Previous month':'Mes anterior','Content':'Contenido',
    'Discussion':'Conversación','Q&A':'Dudas','Courses':'Cursos','Housing':'Vivienda','New arrivals':'Nuevos alumnos','Clubs':'Clubes',
    'Lost':'Perdidos','Found':'Encontrados','Secondhand':'Segunda mano','Language exchange':'Intercambio de idiomas','Study groups':'Grupos de estudio',
    'All':'Todo','Posts, replies or usernames':'Publicaciones, respuestas o usuarios','Filter posts':'Filtrar publicaciones',
    'Event':'Evento','Journal':'Diario','New topic':'Nuevo tema','Reply':'Responder',
    'Spam':'Correo no deseado','Harassment':'Acoso','Exposed personal data':'Datos personales expuestos','Misleading information':'Información engañosa','Other':'Otro',
    'Please try again later.':'Inténtalo de nuevo más tarde.','Refresh and check your sign-in.':'Actualiza y revisa tu sesión.',
    'Loading…':'Cargando…','No hidden posts.':'No hay publicaciones ocultas.','No pending reports.':'No hay denuncias pendientes.',
    ' reports':' denuncias','Restore':'Restaurar','Dismiss':'Descartar','Hide':'Ocultar',
    'Unable to load reports. Refresh to retry.':'No se pudieron cargar las denuncias. Actualiza para reintentar.',
    'Hours':'Horario',' search':' buscar','Official calendar':'Calendario oficial','Find calendar':'Buscar calendario',
    'University':'Universidad','News':'Noticias','Find news':'Buscar noticias','From university news':'Noticias universitarias',
    '★ Saved':'★ Guardado','☆ Save':'☆ Guardar',' result':' resultado',' results':' resultados',' · Latest reply first':' · Respuesta más reciente',
    'No matches. Try a different keyword or clear filters.':'Sin coincidencias. Prueba otra palabra o limpia los filtros.',
    'Sign in to see your posts.':'Inicia sesión para ver tus publicaciones.',
    'No posts at this school yet.':'Aún no hay publicaciones en esta universidad.',
    ' reply':' respuesta',' replies':' respuestas','Reopen':'Reabrir','Close listing':'Cerrar','Reported':'Denunciado','Report':'Denunciar',
    'Delete':'Eliminar','Entries ':'Entradas ','No entries':'Sin entradas','Guest':'Invitado','Sign in':'Iniciar sesión',
    'No events this month. Share a talk or club activity.':'Sin eventos este mes. Comparte una charla o actividad.',
    'No entries this month.':'Sin entradas este mes.','Sign in to see private entries.':'Inicia sesión para ver tus entradas privadas.',
    'Private journals are unavailable in this preview.':'El diario privado no está disponible en esta vista previa.',
    'Write here':'Escribe aquí','Date':'Fecha','Only your account can view this':'Solo tu cuenta puede ver esto',
    'Campus time · ':'Hora del campus · ','All provinces':'Todas las provincias','All locations':'Todas las ubicaciones',
    ' schools · Select to switch':' universidades · Selecciona para cambiar','No matches':'Sin resultados','Choose school':'Elegir universidad',
    'Could not load schools. Reload this page.':'No se pudieron cargar las universidades. Recarga la página.',
    'Community unavailable. Try refreshing.':'Comunidad no disponible. Intenta actualizar.',
    ' · Campus':' · Plaza estudiantil','Amap':'Amap','Baidu':'Baidu','Google Maps':'Google Maps',
    ' · Username and post will be public. Avoid personal details.':' · El usuario y la publicación serán públicos. Evita datos personales.',
    'Concept or question':'Concepto o pregunta','Course or subject':'Curso o asignatura',
    'Describe your attempt and where you got stuck. No restricted exam content or requests for completed assignments.':'Describe tu intento y dónde te atascaste. No subas exámenes ni pidas tareas resueltas.',
    'Course name or code':'Nombre o código del curso','Department and term':'Departamento y semestre',
    'Share prerequisites, language of instruction, workload or registration tips.':'Comparte requisitos, idioma, carga de trabajo o consejos de matrícula.',
    'Area of interest':'Zona de interés','Campus or transport':'Campus o transporte',
    'Share housing and travel tips. No exact addresses, personal contacts or payment requests.':'Comparte consejos de alojamiento y transporte. Sin direcciones exactas ni contactos personales.',
    'Arrival question':'Pregunta de llegada','Campus and intake':'Campus y periodo de ingreso',
    'Ask about orientation, student cards, libraries or language support. Keep ID details private.':'Pregunta sobre orientación, carné, biblioteca o idiomas. Mantén privados tus documentos.',
    'Club or event':'Club o evento','Date, time and time zone':'Fecha, hora y zona horaria',
    'Describe who can join, language, accessibility and meeting area.':'Indica requisitos, idioma, accesibilidad y punto de encuentro.',
    'Lost item':'Objeto perdido','Approximate location and date':'Lugar y fecha aproximados',
    'Describe the item. Keep one detail private for verification.':'Describe el objeto y reserva un detalle para verificar.',
    'Found item':'Objeto encontrado','Area and date found':'Lugar y fecha del hallazgo',
    'Name the service desk. Leave out ID numbers.':'Indica el mostrador donde se entregó. Omite números de documento.',
    'Item name':'Nombre del artículo','Price and currency, or free':'Precio y moneda, o gratis',
    'Describe condition and pickup area. No payments are processed here.':'Describe el estado y el lugar de recogida. Aquí no se procesan pagos.',
    'Language offered':'Idioma que ofreces','Language wanted':'Idioma que quieres practicar',
    'Share a practice format, time zone and availability.':'Indica formato de práctica, zona horaria y disponibilidad.',
    'Course or goal':'Curso u objetivo','Schedule and time zone':'Horario y zona horaria',
    'Describe your plan, group size and preferred meeting format.':'Describe tu plan, tamaño del grupo y formato preferido.',
    'Hide this content and replies? You can restore it later.':'¿Ocultar este contenido y sus respuestas? Podrás restaurarlo después.',
    'Review changed or failed. Check the queue again.':'La revisión cambió o falló. Revisa la lista de nuevo.',
    'Pending reports':'Denuncias pendientes',
    'Could not update saved posts. Check browser storage settings.':'No se pudieron actualizar los guardados. Revisa el almacenamiento del navegador.',
    'Your saved posts are outside this school’s recent visible posts.':'Tus publicaciones guardadas no están entre las recientes visibles.',
    'Select ☆ Save on a post to find it here.':'Pulsa ☆ Guardar en una publicación para encontrarla aquí.',
    'No open posts have replies yet.':'Aún no hay publicaciones abiertas con respuestas.',
    'No open posts are waiting for a first reply.':'No hay publicaciones esperando una primera respuesta.',
    'Update failed. Refresh and check your sign-in.':'Error al actualizar. Recarga y revisa tu sesión.',
    'Remove topic and hide replies?':'¿Eliminar el tema y ocultar las respuestas?','Delete this entry?':'¿Eliminar esta entrada?',
    'Could not delete. Refresh and retry.':'No se pudo eliminar. Actualiza y reintenta.',
    'Write here':'Escribe aquí','Sign in via the planner to post or write a journal?':'¿Ir a la agenda para iniciar sesión y publicar?',
    'Please complete all fields.':'Completa todos los campos.','The topic is closed or unavailable.':'El tema está cerrado o no disponible.',
    'Try again in a minute.':'Inténtalo de nuevo en un minuto.','Check your account and content.':'Revisa tu cuenta y el contenido.',
    'Connection lost. Refresh to verify.':'Conexión perdida. Actualiza para verificar.',
    'Example · fictional':'Ejemplo · ficticio','Blue thermos':'Termo azul','Library · Monday':'Biblioteca · lunes',
    'There is a sticker on the lid.':'Tiene una pegatina en la tapa.','Folding umbrella':'Paraguas plegable','Dining hall · Wednesday':'Comedor · miércoles',
    'At the service desk. Please identify the colour.':'En el mostrador. Indica el color.','Calculus textbook':'Libro de cálculo','Free':'Gratis',
    'Light annotations, suitable for first-year students.':'Pocas notas, útil para primer curso.','Mandarin':'Chino mandarín','English':'Inglés',
    'Online on weekends, 20 minutes per language.':'En línea los fines de semana, 20 minutos por idioma.','Linear algebra review':'Repaso de álgebra lineal',
    'Sat 14:00 · campus time':'Sáb 14:00 · hora del campus','Practice matrix operations together.':'Practicar operaciones con matrices.',
    'Are independent events mutually exclusive?':'¿Los eventos independientes son excluyentes?','Probability':'Probabilidad',
    'I tried two coin flips. How do I check this?':'Probé lanzando dos monedas, ¿cómo lo compruebo?',
    'Intro to programming':'Introducción a la programación','First semester':'Primer semestre','Is any prior coding experience required?':'¿Se necesita experiencia previa?',
    'Residence to library':'Residencia a biblioteca','Walking':'A pie','Is there a covered route on rainy days?':'¿Hay una ruta cubierta cuando llueve?',
    'Exchange orientation':'Orientación de intercambio','New term':'Nuevo semestre','Where can I pick up a student card?':'¿Dónde recojo el carné estudiantil?',
    'Campus photo walk':'Paseo fotográfico','Sun 10:00 campus time':'Dom 10:00 hora del campus',
    'Bring a phone camera. Meet at the library entrance.':'Trae tu móvil. Encuentro en la entrada de la biblioteca.',
    'Reading group · select the 15th to see this event':'Club de lectura · elige el día 15 para ver el evento',
    'How can I check weekend library hours?':'¿Cómo consulto el horario de fin de semana de la biblioteca?',
    'Use the Hours link on the library card. Check branch and holiday notices.':'Usa el enlace Horario en la tarjeta de biblioteca y revisa avisos festivos.',
    'APEC university leaders forum':'Foro APEC de rectores universitarios',
    'Geography and environment forum':'Foro de geografía, medio ambiente y jóvenes',
    'International communication and leadership forum':'Foro de comunicación internacional y liderazgo',
  },
  fr: {
    'Campus Assistant':'Assistant du campus',
    'Campus':'Place étudiante','Campus chat':'Échanges','Student planner':'Planificateur','Credits':'Crédits','Books':'Livres','All regions':'Toutes les régions','Library':'Bibliothèque','Map':'Plan','Calendar':'Calendrier','Events':'Événements','My journal':'Mon journal','Community':'Communauté',
    'Search':'Rechercher','Campus map':'Plan du campus','Show map':'Afficher la carte',
    'Loading sends the school and location to Google Maps. Check the campus. If unavailable, use a map link.':'Le chargement envoie l’université et le lieu à Google Maps. Vérifiez le campus ou utilisez les liens ci-dessus.',
    'Today':'Aujourd’hui','Account':'Compte','Refresh':'Actualiser','School moderation':'Modération','View hidden':'Voir masqués',
    'Campus events':'Événements du campus','Community events for the selected month. Verify dates with the university.':'Événements proposés pour le mois choisi. Vérifiez les dates auprès de l’université.',
    'Share an event':'Partager un événement','Only visible to your account. Pick a calendar date to write an entry.':'Visible uniquement par votre compte. Choisissez une date pour écrire.',
    'New entry':'Nouvelle entrée','Community board':'Forum communautaire','Post':'Publier','All posts':'Toutes','Unanswered':'Sans réponse','Active':'Actives',
    'Saved':'Enregistrées','Open':'Ouvertes','Closed':'Fermées','My posts':'Mes publications',
    'Up to 50 recent topics per category. Usernames are public. Affiliations are unverified.':'Jusqu’à 50 sujets récents par catégorie. Les pseudos sont publics ; l’affiliation n’est pas vérifiée.',
    'Clear filters':'Effacer les filtres','Saved post IDs are shared by everyone using this browser profile.':'Les identifiants enregistrés sont partagés dans ce profil de navigateur.',
    'Regional order uses THE reputation data and editorial judgment.':'L’ordre régional repose sur les données de réputation THE et un choix éditorial.',
    'Suggest a school or feature ↗':'Suggérer une université ↗','Category':'Catégorie','Cancel':'Annuler','Confirm':'Confirmer',
    'Report public content':'Signaler un contenu','Reason':'Motif',
    'The author will not see your report. Each account may report a post once.':'L’auteur ne verra pas votre signalement. Un signalement par compte.',
    'Submit report':'Envoyer','Search schools':'Rechercher une université','Search the library site':'Chercher sur la bibliothèque','Campus or building':'Campus ou bâtiment',
    'School':'Université','Region':'Région','Province or country':'Province ou pays','Next month':'Mois suivant','Previous month':'Mois précédent','Content':'Contenu',
    'Discussion':'Échanges','Q&A':'Questions','Courses':'Cours','Housing':'Logement','New arrivals':'Nouveaux arrivants','Clubs':'Associations',
    'Lost':'Perdus','Found':'Trouvés','Secondhand':'Occasion','Language exchange':'Échange linguistique','Study groups':'Groupes d’étude',
    'All':'Tout','Posts, replies or usernames':'Messages, réponses ou pseudos','Filter posts':'Filtrer les messages',
    'Event':'Événement','Journal':'Journal intime','New topic':'Nouveau sujet','Reply':'Répondre',
    'Spam':'Pourriel','Harassment':'Harcèlement','Exposed personal data':'Données personnelles','Misleading information':'Information trompeuse','Other':'Autre',
    'Please try again later.':'Veuillez réessayer plus tard.','Refresh and check your sign-in.':'Actualisez et vérifiez votre connexion.',
    'Loading…':'Chargement…','No hidden posts.':'Aucun message masqué.','No pending reports.':'Aucun signalement en attente.',
    ' reports':' signalements','Restore':'Restaurer','Dismiss':'Ignorer','Hide':'Masquer',
    'Unable to load reports. Refresh to retry.':'Impossible de charger les signalements.',
    'Hours':'Horaires',' search':' rechercher','Official calendar':'Calendrier officiel','Find calendar':'Trouver le calendrier',
    'University':'Université','News':'Actualités','Find news':'Chercher des actualités','From university news':'À la une de l’université',
    '★ Saved':'★ Enregistré','☆ Save':'☆ Enregistrer',' result':' résultat',' results':' résultats',' · Latest reply first':' · Dernière réponse',
    'No matches. Try a different keyword or clear filters.':'Aucun résultat. Essayez un autre mot-clé ou effacez les filtres.',
    'Sign in to see your posts.':'Connectez-vous pour voir vos publications.',
    'No posts at this school yet.':'Aucune publication pour cette université.',
    ' reply':' réponse',' replies':' réponses','Reopen':'Rouvrir','Close listing':'Clôturer','Reported':'Signalé','Report':'Signaler',
    'Delete':'Supprimer','Entries ':'Entrées ','No entries':'Aucune entrée','Guest':'Invité','Sign in':'Connexion',
    'No events this month. Share a talk or club activity.':'Aucun événement ce mois-ci. Partagez une conférence ou activité.',
    'No entries this month.':'Aucune entrée ce mois-ci.','Sign in to see private entries.':'Connectez-vous pour voir votre journal privé.',
    'Private journals are unavailable in this preview.':'Le journal privé n’est pas disponible dans cet aperçu.',
    'Write here':'Écrivez ici','Date':'Date','Only your account can view this':'Visible uniquement par votre compte',
    'Campus time · ':'Heure du campus · ','All provinces':'Toutes les provinces','All locations':'Tous les lieux',
    ' schools · Select to switch':' universités · Sélectionner pour changer','No matches':'Aucun résultat','Choose school':'Choisir une université',
    'Could not load schools. Reload this page.':'Impossible de charger les universités. Rechargez la page.',
    'Community unavailable. Try refreshing.':'Communauté indisponible. Essayez d’actualiser.',
    ' · Campus':' · Place étudiante','Amap':'Amap','Baidu':'Baidu','Google Maps':'Google Maps',
    ' · Username and post will be public. Avoid personal details.':' · Le pseudo et le message seront publics. Évitez les données personnelles.',
    'Concept or question':'Notion ou question','Course or subject':'Cours ou matière',
    'Describe your attempt and where you got stuck. No restricted exam content or requests for completed assignments.':'Décrivez votre essai et ce qui vous bloque. Pas de sujets d’examen ni de devoirs tout faits.',
    'Course name or code':'Nom ou code du cours','Department and term':'Département et semestre',
    'Share prerequisites, language of instruction, workload or registration tips.':'Partagez prérequis, langue, charge de travail ou conseils d’inscription.',
    'Area of interest':'Quartier souhaité','Campus or transport':'Campus ou transport',
    'Share housing and travel tips. No exact addresses, personal contacts or payment requests.':'Partagez vos conseils logement et trajet. Sans adresses exactes ni coordonnées.',
    'Arrival question':'Question d’arrivée','Campus and intake':'Campus et rentrée',
    'Ask about orientation, student cards, libraries or language support. Keep ID details private.':'Orientation, carte étudiante, bibliothèque ou langues. Gardez vos papiers privés.',
    'Club or event':'Association ou événement','Date, time and time zone':'Date, heure et fuseau horaire',
    'Describe who can join, language, accessibility and meeting area.':'Précisez accès, langue, accessibilité et lieu de rendez-vous.',
    'Lost item':'Objet perdu','Approximate location and date':'Lieu et date approximatifs',
    'Describe the item. Keep one detail private for verification.':'Décrivez l’objet en gardant un détail pour vérification.',
    'Found item':'Objet trouvé','Area and date found':'Lieu et date de découverte',
    'Name the service desk. Leave out ID numbers.':'Indiquez l’accueil concerné, sans numéro de pièce d’identité.',
    'Item name':'Nom de l’article','Price and currency, or free':'Prix et devise, ou gratuit',
    'Describe condition and pickup area. No payments are processed here.':'Décrivez l’état et le lieu de retrait. Aucun paiement ici.',
    'Language offered':'Langue proposée','Language wanted':'Langue souhaitée',
    'Share a practice format, time zone and availability.':'Indiquez le format, le fuseau horaire et vos disponibilités.',
    'Course or goal':'Cours ou objectif','Schedule and time zone':'Horaire et fuseau horaire',
    'Describe your plan, group size and preferred meeting format.':'Décrivez votre plan, la taille du groupe et le format souhaité.',
    'Hide this content and replies? You can restore it later.':'Masquer ce contenu et ses réponses ? Restauration possible ensuite.',
    'Review changed or failed. Check the queue again.':'La modération a changé ou échoué. Vérifiez la file.',
    'Pending reports':'Signalements en attente',
    'Could not update saved posts. Check browser storage settings.':'Impossible de mettre à jour les favoris. Vérifiez le stockage du navigateur.',
    'Your saved posts are outside this school’s recent visible posts.':'Vos favoris ne figurent plus parmi les publications récentes visibles.',
    'Select ☆ Save on a post to find it here.':'Cliquez sur ☆ Enregistrer sur une publication pour la retrouver ici.',
    'No open posts have replies yet.':'Aucune publication ouverte n’a encore de réponse.',
    'No open posts are waiting for a first reply.':'Aucune publication n’attend une première réponse.',
    'Update failed. Refresh and check your sign-in.':'Échec de la mise à jour. Actualisez et vérifiez votre connexion.',
    'Remove topic and hide replies?':'Supprimer le sujet et masquer les réponses ?','Delete this entry?':'Supprimer cette entrée ?',
    'Could not delete. Refresh and retry.':'Suppression impossible. Actualisez et réessayez.',
    'Write here':'Écrivez ici','Sign in via the planner to post or write a journal?':'Aller sur l’agenda pour vous connecter et publier ?',
    'Please complete all fields.':'Veuillez remplir tous les champs.','The topic is closed or unavailable.':'Ce sujet est fermé ou indisponible.',
    'Try again in a minute.':'Réessayez dans une minute.','Check your account and content.':'Vérifiez votre compte et le contenu.',
    'Connection lost. Refresh to verify.':'Connexion perdue. Actualisez pour vérifier.',
    'Example · fictional':'Exemple · fictif','Blue thermos':'Thermos bleu','Library · Monday':'Bibliothèque · lundi',
    'There is a sticker on the lid.':'Un autocollant est sur le couvercle.','Folding umbrella':'Parapluie pliant','Dining hall · Wednesday':'Cantine · mercredi',
    'At the service desk. Please identify the colour.':'Déposé à l’accueil. Précisez la couleur.','Calculus textbook':'Manuel d’analyse','Free':'Gratuit',
    'Light annotations, suitable for first-year students.':'Quelques notes, adapté à la première année.','Mandarin':'Chinois mandarin','English':'Anglais',
    'Online on weekends, 20 minutes per language.':'En ligne le week-end, 20 min par langue.','Linear algebra review':'Révision d’algèbre linéaire',
    'Sat 14:00 · campus time':'Sam 14:00 · heure du campus','Practice matrix operations together.':'Réviser les opérations matricielles ensemble.',
    'Are independent events mutually exclusive?':'Des événements indépendants sont-ils incompatibles ?','Probability':'Probabilités',
    'I tried two coin flips. How do I check this?':'J’ai testé deux lancers de pièce, comment vérifier ?',
    'Intro to programming':'Introduction à la programmation','First semester':'Premier semestre','Is any prior coding experience required?':'Faut-il déjà savoir coder ?',
    'Residence to library':'Résidence vers bibliothèque','Walking':'À pied','Is there a covered route on rainy days?':'Existe-t-il un chemin couvert quand il pleut ?',
    'Exchange orientation':'Accueil des étudiants en échange','New term':'Nouveau semestre','Where can I pick up a student card?':'Où récupérer la carte étudiante ?',
    'Campus photo walk':'Balade photo du campus','Sun 10:00 campus time':'Dim 10:00 heure du campus',
    'Bring a phone camera. Meet at the library entrance.':'Smartphone bienvenu. Rendez-vous à l’entrée de la bibliothèque.',
    'Reading group · select the 15th to see this event':'Club de lecture · choisissez le 15 pour voir l’événement',
    'How can I check weekend library hours?':'Comment vérifier les horaires de la bibliothèque le week-end ?',
    'Use the Hours link on the library card. Check branch and holiday notices.':'Utilisez le lien Horaires sur la carte bibliothèque et consultez les avis.',
    'APEC university leaders forum':'Forum APEC des présidents d’université',
    'Geography and environment forum':'Forum de géographie, environnement et jeunesse',
    'International communication and leadership forum':'Forum international de communication et leadership',
  },
};
const t = (cn,en) => zhCN ? cn : (COPY[language]?.[en] ?? en);
const input = id => $(id).querySelector('input');
const dialog = document.querySelector('dialog');
const frame = document.querySelector('iframe');
const area = document.querySelector('textarea');
const url = new URL(location.href);
const demo = document.body.hasAttribute('data-demo');
const sections = {
  general:[t('校友交流','Discussion')],
  question:[t('课程答疑','Q&A'),t('想弄懂的知识点','Concept or question'),t('课程或学科','Course or subject'),t('写下你的尝试和卡住的步骤。请勿上传考试题或代写请求。','Describe your attempt and where you got stuck. No restricted exam content or requests for completed assignments.')],
  course:[t('选课经验','Courses'),t('课程名称或代码','Course name or code'),t('院系与学期','Department and term'),t('分享先修要求、授课语言、作业量或选课建议。','Share prerequisites, language of instruction, workload or registration tips.')],
  housing:[t('住宿通勤','Housing'),t('想了解的区域','Area of interest'),t('校区或交通方式','Campus or transport'),t('交流住宿和通勤体验。请勿发布具体门牌、个人联系方式或付款要求。','Share housing and travel tips. No exact addresses, personal contacts or payment requests.')],
  arrival:[t('新生与交换','New arrivals'),t('入学问题','Arrival question'),t('校区与入学学期','Campus and intake'),t('交流报到、校园卡、图书馆和语言支持。请勿公开证件信息。','Ask about orientation, student cards, libraries or language support. Keep ID details private.')],
  club:[t('社团活动','Clubs'),t('社团或活动','Club or event'),t('日期、时间与时区','Date, time and time zone'),t('说明参加条件、活动语言、无障碍条件和集合区域。','Describe who can join, language, accessibility and meeting area.')],
  lost:[t('寻物','Lost'),t('丢失物品','Lost item'),t('大致地点与日期','Approximate location and date'),t('描述外观，保留一项特征用于核对。','Describe the item. Keep one detail private for verification.')],
  found:[t('招领','Found'),t('捡到的物品','Found item'),t('拾取区域与日期','Area and date found'),t('写明交给了哪个服务台，请勿公开证件号码。','Name the service desk. Leave out ID numbers.')],
  sale:[t('二手','Secondhand'),t('物品名称','Item name'),t('价格与币种，或免费','Price and currency, or free'),t('描述成色和交接区域。平台不处理支付。','Describe condition and pickup area. No payments are processed here.')],
  exchange:[t('语言互换','Language exchange'),t('我可以教的语言','Language offered'),t('我想练习的语言','Language wanted'),t('写下交流方式、时区和方便的时间。','Share a practice format, time zone and availability.')],
  study:[t('学习搭子','Study groups'),t('课程或学习目标','Course or goal'),t('时间和时区','Schedule and time zone'),t('写下学习计划、人数和线上或线下偏好。','Describe your plan, group size and preferred meeting format.')],
};
let category = 'all';
const labels = {all:t('全部','All'),...Object.fromEntries(Object.entries(sections).map(([key,values])=>[key,values[0]]))};
for (const [key,label] of Object.entries(labels)) {
  const chip = button(label, () => { category = key; renderTopics(); });
  chip.dataset.category = key;
  chip.className = 'secondary';
  $('categories').append(chip);
  if (key !== 'all') $('category').add(new Option(label,key));
}
$('topic-search').ariaLabel = $('topic-search').placeholder = t('搜索帖子、回复或用户名','Posts, replies or usernames');
$('topic-filter').ariaLabel = t('筛选帖子','Filter posts');
$('topic-search').oninput = renderTopics;
$('topic-filter').onchange = renderTopics;
$('topic-filter').querySelector('[value=mine]').hidden = demo;
$('language').textContent = languages[language];
$('language').onclick = () => {
  const next = new URL(location.href);
  const code = zh ? 'en' : 'zh-CN';
  try {
    localStorage.setItem('campus-agent:language',code);
    next.searchParams.delete('lang');
  } catch { next.searchParams.set('lang',code); }
  if (next.href === location.href) location.reload();
  else location.assign(next.href);
};
let schools = [], school, schoolPhotos = {}, entries = [], user, pending, version = 0;
let selected = new Date();
const refreshPreference = schoolPreference($('remember-school'), () => school?.id ?? window.__campusInitial?.id ?? '', language);
const types = { event:t('校园活动','Event'), journal:t('个人日志','Journal'), topic:t('发起讨论','New topic'), reply:t('回复','Reply') };
const reasons = {spam:t('广告或刷屏','Spam'), abuse:t('侮辱或骚扰','Harassment'), privacy:t('泄露隐私','Exposed personal data'),
  misleading:t('虚假信息','Misleading information'), other:t('其他','Other')};
let hiddenQueue = false;
let queueRequest = 0;
const reportDialog = $('report-dialog');
for (const [value,label] of Object.entries(reasons)) $('report-reason').add(new Option(label,value));
$('report-cancel').onclick = () => reportDialog.close();
reportDialog.oncancel = e => { if ($('report-submit').disabled) e.preventDefault(); };
function reportEntry(entry) {
  const author = user;
  const scope = school.id;
  $('report-preview').textContent = [entry.title,entry.detail,entry.body].filter(Boolean).join(' · ');
  $('report-status').textContent = '';
  $('report-reason').selectedIndex = -1;
  $('report-form').onsubmit = async event => {
    event.preventDefault();
    if ($('report-submit').disabled) return;
    $('report-submit').disabled = $('report-cancel').disabled = true;
    try {
      const response = await fetch('/api/campus/' + scope + '/' + entry.id + '/report', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({username:author,reason:$('report-reason').value}),
      });
      if (response.status === 429) {
        $('report-status').textContent = t('请稍后再试。','Please try again later.');
        return;
      }
      if (!response.ok) throw new Error();
      reportDialog.close();
      await refresh();
    } catch {
      $('report-status').textContent = t('提交失败，请刷新并确认登录状态。','Refresh and check your sign-in.');
    } finally { $('report-submit').disabled = $('report-cancel').disabled = false; }
  };
  reportDialog.showModal();
}

async function reviewEntry(entry,action) {
  if (action === 'hidden' && !confirm(t('隐藏这条内容及其回复？可在已隐藏列表恢复。','Hide this content and replies? You can restore it later.'))) return;
  try {
    const response = await fetch('/api/campus/' + school.id + '/' + entry.id + '/review', {
      method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({username:user,action}),
    });
    if (!response.ok) throw new Error();
  } catch {
    alert(t('审核状态已变化或操作失败，请重新核对。','Review changed or failed. Check the queue again.'));
  }
  await refresh();
}
async function loadReviews() {
  const request = ++queueRequest;
  const list = $('review-items');
  $('reviews').hidden = false;
  $('review-filter').textContent = hiddenQueue ? t('返回待审核','Pending reports') : t('查看已隐藏','View hidden');
  list.textContent = t('加载中…','Loading…');
  try {
    const response = await fetch('/api/campus/' + school.id + '/reviews?hidden=' + hiddenQueue,{cache:'no-store'});
    if (!response.ok) throw new Error();
    const {items} = await response.json();
    if (request !== queueRequest) return;
    list.replaceChildren();
    if (!items.length) list.textContent = hiddenQueue ? t('没有已隐藏的内容。','No hidden posts.') : t('暂无待处理举报。','No pending reports.');
    for (const entry of items) {
      const card = article(entry,false);
      const codes = entry.reasons.split(',');
      card.append(node('small', [codes.length + t(' 次举报',' reports'), ...new Set(codes.map(code=>reasons[code]))].join(' · ')));
      if (hiddenQueue) card.append(button(t('恢复公开','Restore'),()=>reviewEntry(entry,'restored')));
      else card.append(button(t('保留内容','Dismiss'),()=>reviewEntry(entry,'dismissed')),
        button(t('隐藏内容','Hide'),()=>reviewEntry(entry,'hidden')));
      list.append(card);
    }
  } catch {
    if (request === queueRequest) list.textContent = t('无法加载审核队列，请刷新。','Unable to load reports. Refresh to retry.');
  }
}
$('review-filter').onclick = () => { hiddenQueue = !hiddenQueue; loadReviews(); };
const encode = encodeURIComponent;
if (!zhCN) {
  document.documentElement.lang = language;
  const navLabels = NAV_I18N[language] ?? NAV_I18N.en;
  const navPaths = ['/', '/campus', '/life', '/learn', '/studio', '/planner', '/degree', '/books'];
  document.querySelectorAll('nav a').forEach((node) => { if (navPaths.includes(node.pathname)) node.textContent = navLabels[navPaths.indexOf(node.pathname)]; });
  for (const el of document.querySelectorAll('[data-en]')) {
    if (el.closest('nav')) continue;
    if (el.id === 'name' && (el.classList.contains('name-loading') || window.__campusPrepaint?.schoolTitle)) continue;
    el.textContent = t(el.textContent, el.dataset.en);
  }
  for (const [field, label] of [
    [$('search'), t('搜索学校','Search schools')],
    [input('lookup'), t('检索图书馆网站，如借阅规则','Search the library site')],
    [input('locate'), t('校区、食堂或教学楼','Campus or building')],
  ]) {
    field.placeholder = field.ariaLabel = label;
  }
  $('school').ariaLabel = t('切换学校','School');
  $('continent').ariaLabel = t('地区','Region');
  $('area').ariaLabel = t('省市或国家','Province or country');
  $('next').ariaLabel = t('下月','Next month');
  $('prev').ariaLabel = t('上月','Previous month');
  area.ariaLabel = t('内容','Content');
  $('entry-date').ariaLabel = t('日期','Date');
  frame.title = t('Google 地图','Google Maps');
  if ($('campus-loading')) $('campus-loading').setAttribute('aria-label', t('加载中…','Loading…'));
}
function node(tag, value) {
  const item = document.createElement(tag);
  item.textContent = value;
  return item;
}
function button(title, action) {
  const item = node('button', title);
  item.type = 'button';
  item.onclick = action;
  return item;
}
function link(title, href, target = node('a', title)) {
  target.textContent = title + ' ↗';
  target.href = href;
  target.target = '_blank';
  target.rel = 'noopener noreferrer';
  return target;
}
function siteSearch(source, query) {
  const search = 'site:' + new URL(source).hostname + ' ' + query;
  return 'https://www.bing.com/search?q=' + encode(search);
}
function updateMaps(show = false) {
  const place = input('locate').value.trim();
  const query = encode((school.region === '中国内地' ? school.name : school.english_name) + ' ' + place);
  $('maps').replaceChildren(
    link(t('高德地图','Amap'), 'https://uri.amap.com/search?keyword=' + query + '&callnative=0'),
    link(t('百度地图','Baidu'), 'https://map.baidu.com/search/' + query),
    link(t('Google 地图','Google Maps'), 'https://www.google.com/maps/search/?api=1&query=' + query)
  );
  frame.hidden = !show;
  if (show) frame.src = 'https://maps.google.com/maps?q=' + query + '&z=16&output=embed';
  else frame.removeAttribute('src');
}
$('locate').onsubmit = e => { e.preventDefault(); updateMaps(true); };
input('locate').oninput = () => updateMaps();
for (const place of PLACES_I18N[language] ?? PLACES_I18N.en) {
  const shortcut = button(place, () => { input('locate').value = place; updateMaps(); });
  shortcut.className = 'secondary';
  $('places').append(shortcut);
}
$('lookup').onsubmit = e => {
  e.preventDefault();
  window.open(siteSearch(school.services.library, input('lookup').value), '_blank', 'noopener,noreferrer');
};
function services() {
  const {library,library_hours,homepage,calendar} = school.services;
  const localTerms = {
    Japan:['開館時間','学年暦','ニュース'], 'South Korea':['도서관 이용시간','학사 일정','뉴스'],
    Germany:['Öffnungszeiten','Semestertermine','Nachrichten'], France:['horaires','calendrier universitaire','actualités'],
    Brazil:['horário de funcionamento','calendário acadêmico','notícias'],
    Taiwan:['開館時間','行事曆','校園新聞'],
  };
  const country = school.area?.en;
  const [hours,terms,newsQuery] = school.region === '中国内地' ? ['开放时间','校历','校园新闻'] :
    ['Chile','Mexico','Argentina'].includes(country) ? ['horarios','calendario académico','noticias'] :
    localTerms[country] ?? ['opening hours','academic calendar','campus news'];
  $('resources').replaceChildren(link(t('图书馆官网','Library'),library),
    link(t('开放时间','Hours') + (library_hours ? '' : t('检索',' search')),library_hours || siteSearch(library,hours)));
  link(calendar ? t('官方校历','Official calendar') : t('官网查校历','Find calendar'),
    calendar || siteSearch(homepage,terms), $('official'));
  const news = {tsinghua:'https://www.tsinghua.edu.cn/news.htm',pku:'https://news.pku.edu.cn/',
    fudan:'https://news.fudan.edu.cn/'}[school.id];
  const highlight = {
    tsinghua:['清华与港中大（深圳）联合主办 APEC 大学领导人论坛','APEC university leaders forum','https://www.tsinghua.edu.cn/info/1177/129390.htm'],
    pku:['北大地理与环境讲坛暨国际青年论坛','Geography and environment forum','https://news.pku.edu.cn/info/7921/3347501.htm'],
    fudan:['复旦举办国际传播与全球领导力论坛','International communication and leadership forum','https://news.fudan.edu.cn/2026/1130/c1268a151319/page.htm'],
  }[school.id];
  $('highlight').hidden = !highlight;
  $('highlight').replaceChildren();
  if (highlight) $('highlight').append(node('small', t('校方报道精选','From university news')),
    link(t(highlight[0],highlight[1]),highlight[2]));
  $('news').replaceChildren(link(t('学校官网','University'), homepage),
    link(news ? t('新闻中心','News') : t('检索新闻','Find news'), news || siteSearch(homepage,newsQuery)));
  updateMaps();
}

function savedKey() {
  return 'campus-agent:saved-topics:' + (demo ? 'demo:' : 'live:') + school.id;
}
function savedTopics() {
  try {
    const ids = JSON.parse(localStorage.getItem(savedKey()));
    return new Set(Array.isArray(ids) ? ids.filter(Number.isSafeInteger) : []);
  } catch { return new Set(); }
}
function saveButton(id, saved) {
  const control = button('', () => {
    const ids = savedTopics();
    if (saved) ids.delete(id);
    else ids.add(id);
    try {
      if (ids.size) localStorage.setItem(savedKey(), JSON.stringify([...ids]));
      else localStorage.removeItem(savedKey());
    } catch {
      $('save-status').textContent = t('无法更新收藏，请检查浏览器存储设置。','Could not update saved posts. Check browser storage settings.');
      return;
    }
    $('save-status').textContent = '';
    saved = !saved;
    if (!saved && $('topic-filter').value === 'saved') {
      renderTopics();
      $('topic-filter').focus();
    } else update();
  });
  function update() {
    control.textContent = saved ? t('★ 已收藏','★ Saved') : t('☆ 收藏','☆ Save');
    control.setAttribute('aria-pressed', String(saved));
  }
  control.className = 'topic-save';
  update();
  return control;
}
$('topic-reset').onclick = () => {
  category = 'all';
  $('topic-filter').value = 'all';
  $('topic-search').value = '';
  renderTopics();
  $('topic-search').focus();
};
function renderTopics() {
  const filter = $('topic-filter').value;
  const query = normalizeSchoolQuery($('topic-search').value);
  const terms = query.split(' ');
  const saved = savedTopics();
  const replies = new Map();
  for (const entry of entries) {
    if (entry.kind !== 'reply') continue;
    if (!replies.has(entry.parent)) replies.set(entry.parent, []);
    replies.get(entry.parent).push(entry);
  }
  for (const list of replies.values()) list.sort((a,b) => a.created - b.created);
  for (const chip of $('categories').children) chip.setAttribute('aria-pressed',String(chip.dataset.category === category));
  const result = entries.filter(entry => {
    const kind = entry.category || 'general';
    if (entry.kind !== 'topic' || (category !== 'all' && kind !== category)) return false;
    const thread = replies.get(entry.id) || [];
    if (filter === 'mine' && !entry.mine) return false;
    if (filter === 'saved' && !saved.has(entry.id)) return false;
    if (filter === 'closed' && !entry.closed) return false;
    if (filter === 'open' && entry.closed) return false;
    if (filter === 'unanswered' && (entry.closed || thread.length)) return false;
    if (filter === 'active' && (entry.closed || !thread.length)) return false;
    if (!query) return true;
    const text = normalizeSchoolQuery([labels[kind],entry.title,entry.detail,entry.body,entry.author,
      ...thread.flatMap(reply => [reply.body,reply.author])].join(' '));
    return terms.every(term => text.includes(term));
  });
  if (filter === 'active') {
    const latest = entry => replies.get(entry.id).at(-1).created;
    result.sort((a,b) => latest(b) - latest(a));
  }
  const narrowed = category !== 'all' || !!query;
  $('topic-reset').hidden = !narrowed && filter === 'all';
  $('topic-count').textContent = result.length + t(' 条结果',result.length === 1 ? ' result' : ' results') +
    (filter === 'active' ? t(' · 按最新回复排序',' · Latest reply first') : '');
  $('topics').replaceChildren(...result.map(entry => article(entry,true,replies.get(entry.id),saved.has(entry.id))));
  if (!result.length) {
    let message = t('没有匹配的帖子，请换个关键词或清除筛选。','No matches. Try a different keyword or clear filters.');
    if (filter === 'mine' && !user) message = t('登录后查看自己的帖子。','Sign in to see your posts.');
    else if (!narrowed && filter === 'saved') message = saved.size
      ? t('收藏的帖子已不在本校最近的可见帖子中。','Your saved posts are outside this school’s recent visible posts.')
      : t('点击帖子下的“☆ 收藏”，即可在这里找到它。','Select ☆ Save on a post to find it here.');
    else if (!narrowed && filter === 'active') message = t('暂无收到回复的进行中帖子。','No open posts have replies yet.');
    else if (!narrowed && filter === 'unanswered') message = t('暂无等待首次回复的帖子。','No open posts are waiting for a first reply.');
    else if (!narrowed && filter === 'all') message = t('本校暂无帖子。','No posts at this school yet.');
    const empty = node('p',message);
    empty.className = 'section-note';
    $('topics').append(empty);
  }
}
async function changeStatus(entry) {
  const scope = school.id;
  try {
    const response = await fetch('/api/campus/' + scope + '/' + entry.id + '/listing', {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:user,closed:!entry.closed}),
    });
    if (!response.ok) throw new Error();
    if (school.id === scope) await refresh();
  } catch { alert(t('更新失败，请刷新并检查登录状态。','Update failed. Refresh and check your sign-in.')); }
}
function article(entry, actions = true, replies = [], saved = false) {
  const card = node('article','');
  const stamp = new Date(entry.created*1000).toLocaleString(language, {dateStyle:'short',timeStyle:'short'});
  card.append(node('small', [labels[entry.category],entry.day,entry.author,entry.day ? '' : stamp,
    actions && entry.kind === 'topic' ? replies.length + t(' 条回复', replies.length === 1 ? ' reply' : ' replies') : '',
    entry.closed ? t('已结束','Closed') : ''].filter(Boolean).join(' · ')));
  if (entry.category) {
    const title = node('strong',entry.category === 'exchange' ? sections.exchange[1]+' · '+entry.title : entry.title);
    const detail = node('span',entry.category === 'exchange' ? sections.exchange[2]+' · '+entry.detail : entry.detail);
    title.className = 'listing-title';
    detail.className = 'listing-detail';
    card.classList.toggle('closed',!!entry.closed);
    card.append(title,detail);
  }
  card.append(node('p',entry.body));
  if (actions && entry.kind === 'topic' && !entry.closed) {
    card.append(button(types.reply, () => compose('reply',entry.id)));
  }
  if (actions && entry.category && entry.mine) {
    card.append(button(entry.closed ? t('重新开放','Reopen') : t('标记结束','Close listing'), () => changeStatus(entry)));
  }
  if (actions && entry.mine) card.append(removeButton(entry));
  if (actions && user && !entry.mine && entry.kind !== 'journal') {
    const report = button(entry.reported ? t('已举报','Reported') : t('举报','Report'), () => reportEntry(entry));
    report.disabled = !!entry.reported;
    card.append(report);
  }
  if (actions && entry.kind === 'topic') {
    card.append(saveButton(entry.id,saved));
    for (const reply of replies) card.append(article(reply));
  }
  return card;
}
function removeButton(entry) {
  const remove = button(t('删除','Delete'), async () => {
    if (!confirm(entry.kind === 'topic' ? t('删除话题并隐藏全部回复？','Remove topic and hide replies?') : t('确认删除这条记录？','Delete this entry?'))) return;
    remove.disabled = true;
    const current = version;
    try {
      const result = await fetch('/api/campus/' + school.id + '/' + entry.id + '/remove', {method:'POST'});
      if (current !== version) return;
      if (!result.ok) throw new Error();
      await refresh();
    } catch {
      remove.disabled = false;
      alert(t('删除失败，请刷新重试。','Could not delete. Refresh and retry.'));
    }
  });
  remove.className = 'remove';
  return remove;
}
function list(kind,id,empty) {
  const items = entries.filter(entry => entry.kind === kind);
  if (kind === 'event') items.sort((a,b) => a.day.localeCompare(b.day));
  const target = $(id);
  target.replaceChildren(...items.map(item => article(item)));
  if (!items.length) {
    const p = node('p',empty);
    p.className = 'section-note';
    target.append(p);
  }
}
function drawCalendar() {
  const year = selected.getFullYear(), month = selected.getMonth();
  const day = localDateISO(selected);
  const first = new Date(year,month,1);
  $('month').textContent = selected.toLocaleDateString(language,{year:'numeric',month:'long'});
  const grid = $('days');
  grid.replaceChildren();
  for (const label of WEEKDAYS_I18N[language] ?? WEEKDAYS_I18N.en) grid.append(node('span',label));
  for (let i=0; i<(first.getDay()+6)%7; i++) grid.append(node('span',''));
  const marked = new Set(entries.map(item => item.day));
  for (let n=1; n<=new Date(year,month+1,0).getDate(); n++) {
    const date = new Date(year,month,n);
    const iso = localDateISO(date);
    const cell = button(n, () => { selected = date; drawCalendar(); $('days').querySelector('[aria-pressed=true]').focus({preventScroll:true}); });
    cell.setAttribute('aria-pressed',String(iso === day));
    cell.setAttribute('aria-label',iso);
    if (iso === localDateISO()) cell.setAttribute('aria-current','date');
    if (marked.has(iso)) cell.className = 'marked';
    grid.append(cell);
  }
  const daily = entries.filter(e => e.day === day);
  $('selection').textContent = day + ' · ' + (daily.length ? t('活动及日志 ','Entries ') + daily.length : t('暂无活动或日志','No entries'));
  $('daily').replaceChildren(...daily.map(e => article(e,false)));
}
function render() {
  ++queueRequest;
  $('reviews').hidden = true;
  $('review-items').replaceChildren();
  $('user').textContent = user || t('访客浏览','Guest');
  $('login').textContent = user ? t('账号管理','Account') : t('登录或注册','Sign in');
  drawCalendar();
  list('event','event-list',t('本月暂无活动，欢迎分享讲座、比赛或社团招新。','No events this month. Share a talk or club activity.'));
  list('journal','journal-list',user ? t('本月还没有日志。','No entries this month.') : t('登录后查看个人日志。','Sign in to see private entries.'));
  renderTopics();
}
async function refresh() {
  const request = ++version;
  user = null;
  entries = [];
  if (demo) {
    const day = localDateISO(selected).slice(0,7) + '-15';
    const author = t('示例 · 非真实投稿', 'Example · fictional');
    entries = [
      ...[
        ['lost',t('蓝色保温杯','Blue thermos'),t('图书馆 · 周一','Library · Monday'),t('杯盖上有一张贴纸。','There is a sticker on the lid.')],
        ['found',t('折叠伞','Folding umbrella'),t('食堂 · 周三','Dining hall · Wednesday'),t('已交至服务台，请核对颜色。','At the service desk. Please identify the colour.')],
        ['sale',t('微积分教材','Calculus textbook'),t('免费','Free'),t('有少量笔记，适合大一同学。','Light annotations, suitable for first-year students.')],
        ['exchange',t('普通话','Mandarin'),t('英语','English'),t('周末线上练习，每种语言各 20 分钟。','Online on weekends, 20 minutes per language.')],
        ['study',t('线性代数复习','Linear algebra review'),t('周六 14:00 · 学校当地时间','Sat 14:00 · campus time'),t('一起练习矩阵运算。','Practice matrix operations together.')],
        ['question',t('独立事件一定互斥吗？','Are independent events mutually exclusive?'),t('概率论','Probability'),t('我想到抛两次硬币，但不知道如何验证。','I tried two coin flips. How do I check this?')],
        ['course',t('编程入门','Intro to programming'),t('第一学期','First semester'),t('没有编程经验可以选这门课吗？','Is any prior coding experience required?')],
        ['housing',t('从宿舍到图书馆','Residence to library'),t('步行','Walking'),t('下雨天有没有带顶棚的路线？','Is there a covered route on rainy days?')],
        ['arrival',t('交换生报到','Exchange orientation'),t('新学期','New term'),t('在哪里领取校园卡？','Where can I pick up a student card?')],
        ['club',t('校园摄影散步','Campus photo walk'),t('周日 10:00 校园当地时间','Sun 10:00 campus time'),t('欢迎用手机参加，集合点在图书馆入口。','Bring a phone camera. Meet at the library entrance.')],
      ].map(([category,title,detail,body],i)=>({kind:'topic',id:i+2,category,title,detail,body,author,created:Date.now()/1000})),
      {kind:'event', day, author, body:t('校园读书会 · 点击日历的 15 日查看活动', 'Reading group · select the 15th to see this event')},
      {kind:'topic', id:1, day:'', author, created:Date.now()/1000,
        body:t('第一次去图书馆，怎么查周末的开放时间？', 'How can I check weekend library hours?')},
      {kind:'reply', parent:1, day:'', author, created:Date.now()/1000,
        body:t('在图书馆卡片点开放时间，留意分馆和假期公告。', 'Use the Hours link on the library card. Check branch and holiday notices.')},
    ];
    render();
    $('journal-list').textContent = t('体验版不接入个人日志。','Private journals are unavailable in this preview.');
    return;
  }
  render();
  $('status').textContent = t('加载中…','Loading…');
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const response = await fetch('/api/campus/' + school.id + '?month=' + localDateISO(selected).slice(0,7), {cache:'no-store', signal: controller.signal});
    clearTimeout(timeout);
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (request !== version) return;
    user = data.username;
    entries = data.entries;
    $('status').textContent = '';
    render();
    if (data.moderator) loadReviews();
  } catch {
    if (request === version) $('status').textContent = t('社区数据加载失败，请刷新重试。','Community unavailable. Try refreshing.');
  }
}
function listingFields() {
  const fields = sections[$('category').value];
  const active = pending.kind === 'topic' && fields.length>1;
  for (const [index,id] of ['listing-title','listing-detail'].entries()) {
    $(id).hidden = !active;
    input(id).required = active;
    input(id).disabled = !active;
    input(id).value = '';
    $(id).querySelector('span').textContent = active ? fields[index+1] : '';
  }
  area.placeholder = active ? fields[3] : t('填写内容','Write here');
}
$('category').onchange = listingFields;
function compose(kind,parent = null) {
  if (demo) return;
  if (!user) {
    if (confirm(t('登录后才能发布或写日志。前往工作台登录？','Sign in via the planner to post or write a journal?'))) location.assign($('login').href);
    return;
  }
  const day = ['event','journal'].includes(kind) ? localDateISO(selected) : '';
  pending = {kind,day,parent,username:user};
  $('topic-type').hidden = kind !== 'topic';
  $('category').value = category === 'all' ? 'general' : category;
  listingFields();
  $('heading').textContent = [schoolName(school),types[kind]].join(' · ');
  $('entry-date').value = day;
  $('entry-date').required = !!day;
  $('entry-date').hidden = !day;
  $('entry-date').ariaLabel = t('日期','Date');
  $('privacy').textContent = kind === 'journal' ? t('仅本人账号可见','Only your account can view this') :
    user + t(' · 用户名和内容将公开，请勿发布个人联系方式或隐私信息。',' · Username and post will be public. Avoid personal details.');
  area.value = '';
  $('warning').textContent = '';
  dialog.showModal();
  if (!$('listing-title').hidden) input('listing-title').focus();
  else area.focus();
}
for (const control of document.querySelectorAll('[data-kind]')) control.onclick = () => compose(control.dataset.kind);
$('cancel').onclick = () => dialog.close();
dialog.oncancel = e => { if ($('submit').disabled) e.preventDefault(); };
$('editor').onsubmit = async e => {
  e.preventDefault();
  if ($('submit').disabled) return;
  const listing = $('listing-title').hidden ? null : {
    category:$('category').value,title:input('listing-title').value.trim(),detail:input('listing-detail').value.trim(),
  };
  if (!area.value.trim() || (listing && (!listing.title || !listing.detail))) {
    $('warning').textContent = t('请填写完整内容。','Please complete all fields.');
    return;
  }
  $('submit').disabled = $('cancel').disabled = true;
  if (pending.day) pending.day = $('entry-date').value;
  try {
    const response = await fetch('/api/campus/' + school.id, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...pending,listing,body:area.value}),
    });
    if (!response.ok) {
      $('warning').textContent = response.status === 404 ? t('原帖已结束或不可见。','The topic is closed or unavailable.') :
        response.status === 429 ? t('操作过于频繁，请稍后重试。','Try again in a minute.') :
        t('保存失败，请核对账号和内容。','Check your account and content.');
      return;
    }
    dialog.close();
    if (pending.kind === 'topic') {
      category = listing?.category ?? 'general';
      $('topic-filter').value = 'all';
      $('topic-search').value = '';
    }
    if (pending.day) selected = new Date(pending.day + 'T12:00:00');
    area.value = '';
    await refresh();
  } catch { $('warning').textContent = t('网络异常，请刷新核实。','Connection lost. Refresh to verify.'); }
  finally { $('submit').disabled = $('cancel').disabled = false; }
};
$('prev').onclick = () => { selected = new Date(selected.getFullYear(),selected.getMonth()-1,1); refresh(); };
$('next').onclick = () => { selected = new Date(selected.getFullYear(),selected.getMonth()+1,1); refresh(); };
$('today').onclick = () => { selected = new Date(); refresh(); };
$('refresh').onclick = refresh;
window.addEventListener('pageshow', event => { if (school && event.persisted) refresh(); });
document.addEventListener('visibilitychange', () => {
  if (!school) return;
  if (document.hidden) {
    ++version;
    entries = [];
    user = null;
    render();
  } else refresh();
});
function campusTime() {
  const zone = school?.area?.zone;
  if (!zone) return;
  const clock = new Intl.DateTimeFormat(language, {timeZone:zone,weekday:'short',month:'short',day:'numeric',
    hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
  $('campus-clock').textContent = t('学校当地时间 · ','Campus time · ') + clock.format(new Date());
}
setInterval(campusTime,30000);
async function renderHero(item) {
  const hero = $('campus-hero'), img = $('hero-photo'), credit = $('hero-attribution');
  const photo = schoolPhotos[item.id] || (window.__campusInitial?.id === item.id ? window.__campusInitial.photo : null) || item.photo;
  renderCampusHero({ hero, img, credit, item, photo, language });
}

function pick(item) {
  hiddenQueue = false;
  school = item;
  const bgPhotos = Object.keys(schoolPhotos).length ? schoolPhotos : (window.__campusInitial?.id === item.id && window.__campusInitial.photo ? { [item.id]: window.__campusInitial.photo } : null);
  setSchoolBackground(item.id, bgPhotos);
  refreshPreference();
  $('name').classList.remove('name-loading');
  $('name').removeAttribute('aria-busy');
  $('name').textContent = schoolName(item);
  document.title = schoolName(item) + t(' · 校园广场',' · Campus');
  $('region').textContent = [...new Set([regionName(item.region),areaName(item)])].join(' · ');
  campusTime();
  renderHero(item);
  for (const anchor of document.querySelectorAll('.masthead a,#login')) {
    const destination = new URL(anchor.href);
    if (destination.origin !== location.origin) continue;
    destination.searchParams.set('school',item.id);
    anchor.href = destination;
  }
  const here = new URL(location.href);
  here.searchParams.set('school',item.id);
  history.replaceState(null,'',here);
  input('locate').value = input('lookup').value = '';
  services();
  refresh();
}
function updateAreas() {
  const region = $('continent').value;
  const visible = schools.filter(s => !region || s.region === region);
  const areas = [...new Set(visible.map(areaName))].sort((a,b)=>a.localeCompare(b,language));
  $('area').replaceChildren(new Option(region==='中国内地' ? t('全部省市','All provinces') :
    t('全部所在地','All locations'),''), ...areas.map(area=>new Option(area,area)));
}
function filter() {
  const query = normalizeSchoolQuery($('search').value);
  const region = $('continent').value, area = $('area').value;
  const matches = schools.filter(s => (!region || region === s.region) && (!area || area === areaName(s)) &&
    s.searchText.includes(query));
  $('matches').textContent = matches.length + ' / ' + schools.length + t(' 所高校 · 选校后切换',' schools · Select to switch');
  $('school').replaceChildren(...matches.map(s => new Option(schoolName(s),s.id)));
  if (!matches.length) $('school').add(new Option(t('未找到学校','No matches'),''));
  else if (matches.includes(school)) $('school').value = school.id;
  else $('school').add(new Option(t('请选择学校','Choose school'),'',true,true),0);
  $('school').disabled = !matches.length;
  return matches;
}
$('search').oninput = filter;
$('continent').onchange = () => { updateAreas(); filter(); };
$('area').onchange = filter;
$('search').onkeydown = e => {
  if (e.key === 'Enter' && !e.isComposing) {
    const [item] = filter();
    if (item) { $('school').value = item.id; pick(item); }
  }
};
$('school').onchange = () => {
  const item = schools.find(s => s.id === $('school').value);
  if (item) pick(item);
};
try {
  const initialPhotos = window.__campusInitial?.id && window.__campusInitial?.photo
    ? { [window.__campusInitial.id]: window.__campusInitial.photo }
    : {};
  const photosPromise = fetch('/static/data/school-photos.json')
    .then(r => (r.ok ? r.json() : {}))
    .then(data => {
      if (data && typeof data === 'object') {
        schoolPhotos = data;
        if (school) {
          setSchoolBackground(school.id, schoolPhotos);
          if (!initialPhotos[school.id]) renderHero(school);
        }
      }
    })
    .catch(() => {});
  if (Object.keys(initialPhotos).length) schoolPhotos = initialPhotos;
  const res = await fetch(demo ? './schools.json' : `/campus/schools?lang=${encodeURIComponent(language)}`);
  const requested = entrySchool(requestedSchool());
  schools = visibleSchools(await res.json(), requested);
  document.querySelector('.switch').hidden = schools.length < 2;
  if (!Object.keys(initialPhotos).length) await photosPromise;
  for (const item of schools) item.searchText = schoolKeywords(item);
  for (const region of new Set(schools.map(s=>s.region))) $('continent').add(new Option(regionName(region),region));
  updateAreas();
  school = schools.find(s => s.id === requested) || schools[0];
  filter();
  if ($('campus-loading')) $('campus-loading').hidden = true;
  $('board').hidden = false;
  pick(school);
  if (['#calendar','#journal','#events','#forum','#library','#map'].includes(url.hash)) document.querySelector(url.hash).scrollIntoView();
} catch {
  if ($('campus-loading')) $('campus-loading').hidden = true;
  if ($('name').classList.contains('name-loading')) {
    $('name').classList.remove('name-loading');
    $('name').removeAttribute('aria-busy');
    $('name').textContent = t('校园广场','Campus');
  }
  $('status').textContent = t('学校目录加载失败，请刷新页面。','Could not load schools. Reload this page.');
}
