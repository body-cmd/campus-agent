// Pure helper for Day 70: parse pasted timetable text via existing POST /chat SSE contract.
// Zero backend changes, zero edu-system credentials/cookies, strict JSON validation before preview.

import { isTime, isWeekday } from "./timetable-import.js";

export const MAX_CHAT_MESSAGE_LEN = 4000;

const PROMPT_PREFIX = [
  "请将下方课表文本解析为严格 JSON 数组，不要输出任何解释或多余文字。",
  "每项格式：{\"name\":\"课程名\",\"weekday\":1,\"start\":\"08:30\",\"end\":\"10:05\",\"location\":\"教室\",\"weeks\":\"1-16周\"}。",
  "规则：weekday 为 1-7（周一=1）；start/end 为 24 小时制 HH:MM；无地点/周次填空字符串；无法识别返回 []。",
  "课表文本：",
].join("\n");

export function buildScheduleParsePrompt(rawText) {
  const cleaned = String(rawText ?? "").trim();
  if (!cleaned) {
    throw new Error("请先粘贴课表文本。");
  }
  const message = `${PROMPT_PREFIX}\n${cleaned}`;
  if (message.length > MAX_CHAT_MESSAGE_LEN) {
    const maxInput = MAX_CHAT_MESSAGE_LEN - PROMPT_PREFIX.length - 1;
    throw new Error(`粘贴文本过长，请控制在 ${maxInput} 字以内或分段解析。`);
  }
  return message;
}

function extractJsonArrayCandidate(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const target = fenced ? fenced[1].trim() : raw;
  try {
    const parsed = JSON.parse(target);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.courses)) return parsed.courses;
  } catch {
    // Fall through to bracket extraction.
  }
  const start = target.indexOf("[");
  const end = target.lastIndexOf("]");
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(target.slice(start, end + 1));
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return null;
    }
  }
  return null;
}

export function parseScheduleChatJson(replyText) {
  const list = extractJsonArrayCandidate(replyText);
  if (!list) {
    return {
      ok: false,
      error: "模型未返回合法的课程 JSON，请重试或改用规则解析。",
      candidates: [],
      warnings: [],
    };
  }
  if (!list.length) {
    return {
      ok: false,
      error: "未能从粘贴文本中识别出课程，请检查格式后重试。",
      candidates: [],
      warnings: [],
    };
  }

  const candidates = [];
  const warnings = [];
  list.forEach((item, idx) => {
    const rowNum = idx + 1;
    if (!item || typeof item !== "object") {
      warnings.push({ line: rowNum, code: "invalid", message: "条目格式无效，已跳过。" });
      return;
    }
    const name = String(item.name ?? "").trim();
    const weekday = Number(item.weekday);
    const start = String(item.start ?? "").trim();
    const end = String(item.end ?? "").trim();
    const location = String(item.location ?? "").trim();
    const weeks = String(item.weeks ?? "").trim();
    const parity = item.parity === "odd" || item.parity === "even" ? item.parity : undefined;

    if (!name) {
      warnings.push({ line: rowNum, code: "invalid", message: "缺少课程名称，已跳过。" });
      return;
    }
    if (!isWeekday(weekday)) {
      warnings.push({ line: rowNum, code: "invalid", message: `「${name}」星期无效，已跳过。` });
      return;
    }
    if (!isTime(start) || !isTime(end) || start >= end) {
      warnings.push({ line: rowNum, code: "invalid", message: `「${name}」时间无效（${start}-${end}），已跳过。` });
      return;
    }
    const course = { name, weekday, start, end, location };
    if (weeks) course.weeks = weeks;
    if (parity) course.parity = parity;
    candidates.push(course);
  });

  if (!candidates.length) {
    return {
      ok: false,
      error: "解析结果中没有合法课程，请检查文本或改用规则解析。",
      candidates: [],
      warnings,
    };
  }
  return { ok: true, error: null, candidates, warnings };
}

export async function readChatSseText(response) {
  if (!response?.body || typeof response.body.getReader !== "function") {
    const raw = await response.text();
    let combined = "";
    for (const line of raw.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const obj = JSON.parse(payload);
        if (typeof obj.content === "string") combined += obj.content;
      } catch {
        // Ignore malformed SSE lines.
      }
    }
    return combined;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let combined = "";
  let done = false;

  while (!done) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      if (payload === "[DONE]") {
        done = true;
        break;
      }
      try {
        const obj = JSON.parse(payload);
        if (typeof obj.content === "string") combined += obj.content;
      } catch {
        // Ignore partial/malformed SSE frames.
      }
    }
  }
  return combined;
}

export function courseDedupeKey(course) {
  return JSON.stringify([
    Number(course?.weekday),
    String(course?.start ?? "").trim(),
    String(course?.end ?? "").trim(),
    String(course?.name ?? "").trim().normalize("NFC"),
    String(course?.location ?? "").trim().normalize("NFC"),
    course?.parity === "odd" || course?.parity === "even" ? course.parity : "all",
  ]);
}

export function isDuplicateCourse(existingList, candidate) {
  if (!Array.isArray(existingList) || !candidate) return false;
  const targetKey = courseDedupeKey(candidate);
  return existingList.some(item => courseDedupeKey(item) === targetKey);
}

export async function parseScheduleViaChat(rawText, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const message = buildScheduleParsePrompt(rawText);
  const response = await fetchImpl("/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      history: [],
      school: options.school || null,
      language: options.language || "zh-CN",
    }),
  });
  if (response.status === 429) {
    return {
      ok: false,
      mode: "llm",
      error: "请求过于频繁，请稍后再试。",
      candidates: [],
      warnings: [],
    };
  }
  if (!response.ok) {
    return {
      ok: false,
      mode: "llm",
      error: "解析服务暂不可用，请稍后重试。",
      candidates: [],
      warnings: [],
    };
  }
  const replyText = await readChatSseText(response);
  const parsed = parseScheduleChatJson(replyText);
  return { ...parsed, mode: "llm" };
}
