"""Public chat messages and the languages accepted by the chat API."""
from typing import Literal

ChatLanguage = Literal["zh-CN", "zh-TW", "en", "ja", "ko", "es", "fr"]
LANGUAGE_NAMES = {
    "zh-CN": "Simplified Chinese", "zh-TW": "Traditional Chinese", "en": "English", "ja": "Japanese",
    "ko": "Korean", "es": "Spanish", "fr": "French",
}

_KEYS = (
    "ambiguous", "sources", "unlisted", "no_school", "no_match", "demo", "time", "calculation",
    "unavailable", "incomplete", "tool_limit",
)
_COPY = {
    "zh-CN": (
        "校名简称有多个匹配：{names}。请使用学校全名重新提问。",
        "可参考这些学校官方入口：{titles}。最新开放时间、安排和办理要求请以官网为准。",
        "问题中的校名未全部匹配到目录。请确认学校全名，或从目录选择学校后重新提问。",
        "暂无匹配的校园资料。请先选择学校，或在问题中写出校名和要找的校园服务。",
        "暂无匹配的校园资料。可以试试图书馆、教务等主题，或查看所选学校的资料入口。",
        "[演示模式：未连接模型]", "tool get_time -> {result}", "tool calculator({expression}) -> {result}",
        "模型服务暂时不可用，请稍后重试。", "模型响应中断或不完整，请重试。",
        "工具调用次数已达上限，模型未能给出最终回答。请简化问题后重试。",
    ),
    "zh-TW": (
        "這個校名簡稱可能指：{names}。請使用學校全名重新提問。",
        "請參考這些學校官方入口：{titles}。開放時間、行程和辦理要求以官網為準。",
        "問題中的部分校名未在目錄中找到。請確認學校全名或從目錄選擇。",
        "沒有找到校園資料。請選擇學校，或在問題中寫出校名和所需的服務。",
        "沒有找到相關資料。可試著詢問圖書館、教務，或查看所選學校的入口。",
        "[示範模式：尚未連線至模型]", "目前時間：{result}", "計算 {expression}：{result}",
        "模型服務暫時無法使用，請稍後重試。", "模型回覆中斷或不完整，請重試。",
        "已達工具使用上限。請簡化問題後重試。",
    ),
    "en": (
        "That abbreviation could refer to {names}. Please use the full university name.",
        "Try these official university links: {titles}. Check the official sites for current hours, dates, and requirements.",
        "Some university names could not be matched. Check the full name or select a university from the directory.",
        "No matching campus information. Choose a university or include its name and the service you need.",
        "No matching information. Try asking about the library or browse the selected university's links.",
        "[Demo mode: no model connected]", "Current time: {result}", "Calculation {expression}: {result}",
        "The model service is temporarily unavailable. Try again later.", "The model response was interrupted or incomplete. Try again.",
        "The model reached the tool limit. Try asking a simpler question.",
    ),
    "ja": (
        "略称の候補は {names} です。大学の正式名称を使ってください。",
        "大学の公式リンクをご覧ください：{titles}。最新の開館時間、日程、手続きは公式サイトで確認できます。",
        "一覧に見つからない大学名があります。正式名称を確認するか一覧から選んでください。",
        "該当する情報がありません。大学を選ぶか、大学名と必要なサービスを入力してください。",
        "該当する情報がありません。図書館について質問するか、選択した大学の公式リンクをご覧ください。",
        "[デモモード：モデル未接続]", "現在時刻：{result}", "計算 {expression}：{result}",
        "現在モデルサービスを利用できません。しばらくしてから再試行してください。", "モデルの応答が中断されたか不完全です。再試行してください。",
        "ツールの利用上限に達しました。質問を簡潔にして再試行してください。",
    ),
    "ko": (
        "이 약칭은 {names}을 가리킬 수 있습니다. 학교의 정식 명칭을 입력하세요.",
        "학교 공식 링크를 확인하세요: {titles}. 최신 운영 시간과 일정, 절차는 공식 사이트에서 확인할 수 있습니다.",
        "목록에서 찾을 수 없는 학교가 있습니다. 학교 정식 명칭을 확인하거나 목록에서 선택하세요.",
        "일치하는 학교 정보가 없습니다. 학교를 선택하거나 학교 이름과 필요한 서비스를 입력하세요.",
        "일치하는 정보가 없습니다. 도서관을 검색하거나 선택한 학교의 공식 링크를 확인하세요.",
        "[데모 모드: 모델 미연결]", "현재 시각: {result}", "계산 {expression}: {result}",
        "모델 서비스를 잠시 사용할 수 없습니다. 나중에 다시 시도하세요.", "모델 응답이 중단되었거나 불완전합니다. 다시 시도하세요.",
        "도구 사용 한도에 도달했습니다. 질문을 간단히 바꿔 다시 시도하세요.",
    ),
    "es": (
        "La sigla puede referirse a {names}. Escribe el nombre completo de la universidad.",
        "Consulta estos enlaces oficiales: {titles}. Revisa los sitios oficiales para conocer los horarios, fechas y requisitos vigentes.",
        "Algunos nombres no aparecen en el directorio. Comprueba el nombre completo o elige una universidad de la lista.",
        "No se encontró información. Elige una universidad o indica su nombre y el servicio que buscas.",
        "No se encontró información. Prueba con la biblioteca o explora los enlaces de la universidad seleccionada.",
        "[Modo de demostración: sin conexión al modelo]", "Hora actual: {result}", "Cálculo de {expression}: {result}",
        "El servicio del modelo no está disponible en este momento. Inténtalo más tarde.", "La respuesta del modelo se interrumpió o está incompleta. Inténtalo de nuevo.",
        "El modelo alcanzó el límite de herramientas. Intenta hacer una pregunta más sencilla.",
    ),
    "fr": (
        "Cette abréviation peut désigner {names}. Utilisez le nom complet de l’université.",
        "Consultez ces liens officiels : {titles}. Vérifiez les horaires, dates et démarches sur les sites officiels.",
        "Certains noms sont introuvables dans l’annuaire. Vérifiez le nom complet ou sélectionnez une université dans la liste.",
        "Aucun résultat. Choisissez une université ou indiquez son nom et le service recherché.",
        "Aucun résultat. Essayez de demander la bibliothèque ou consultez les liens de l’université sélectionnée.",
        "[Mode démo : aucun modèle connecté]", "Heure actuelle : {result}", "Calcul de {expression} : {result}",
        "Le service du modèle est temporairement indisponible. Réessayez plus tard.", "La réponse du modèle est interrompue ou incomplète. Réessayez.",
        "Le modèle a atteint la limite d’outils. Essayez une question plus simple.",
    ),
}
_MESSAGES = {language: dict(zip(_KEYS, messages, strict=True)) for language, messages in _COPY.items()}


def chat_text(language: ChatLanguage | None, key: str, **variables: str) -> str:
    return _MESSAGES[language or "zh-CN"][key].format(**variables)
