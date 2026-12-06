#!/usr/bin/env python3
"""compress_session.py — 会话记录机械压缩（context-compaction 技能附随脚本，适用于任意编码 Agent）

剥离工具输出噪声，生成供模型做语义压缩的素材文件。
只做机械降噪，不做语义总结（语义压缩由模型按 SKILL.md 完成）。

用法:
    python compress_session.py <session_file> [--out 输出路径] [--max-chars N] [--user-max-chars N]

输入格式（自动识别）:
    1. JSONL: 每行一个消息对象 {"role": "...", "content": "..."}，
       content 允许为字符串或 [{"type": "...", "text": "..."}] 数组（OpenAI 兼容格式）。
    2. 纯文本 / Markdown: 按空行分块处理。

输出: Markdown 素材文件，含用户消息（截断保留）、assistant 要点、工具输出单行摘要。
仅使用标准库；UTF-8 读写；Windows 兼容。
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

TOOL_ROLES = {"tool", "tool_result", "function", "system_tool"}
DEFAULT_MAX_CHARS = 2000       # assistant/单条消息保留上限
DEFAULT_USER_MAX_CHARS = 8000  # 用户消息保留上限（更完整）
MAX_INPUT_BYTES = 256 * 1024 * 1024
MAX_OUTPUT_BYTES = 16 * 1024 * 1024
MAX_MESSAGES = 100000
MAX_LINE_CHARS = 1024 * 1024
MAX_CHUNK_CHARS = 1024 * 1024


def extract_text(content) -> str:
    """从 content（字符串或多模态数组）提取纯文本。"""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, dict):
                if item.get("type") in ("text", "output_text") and "text" in item:
                    parts.append(str(item["text"]))
                elif "content" in item and isinstance(item["content"], str):
                    parts.append(item["content"])
            elif isinstance(item, str):
                parts.append(item)
        return "\n".join(parts)
    return "" if content is None else str(content)


def clip(text: str, limit: int) -> str:
    """超长截断：保留首尾，中间标注省略。"""
    text = text.strip()
    if len(text) <= limit:
        return text
    head, tail = limit * 2 // 3, limit // 3
    return f"{text[:head]}\n…[截断 {len(text) - limit} 字符]…\n{text[-tail:]}"


def one_line(text: str, limit: int = 160) -> str:
    # 有界扫描：跳过前导空白、合并内部空白，取够 limit 个规范化字符即停止。
    out = []
    pending_space = False
    for index, ch in enumerate(text):
        if ch.isspace():
            if out:
                pending_space = True
            continue
        if pending_space:
            if len(out) >= limit - 1:
                return "".join(out) + " …"
            out.append(" ")
            pending_space = False
        out.append(ch)
        if len(out) >= limit:
            truncated = any(not item.isspace() for item in text[index + 1:])
            return "".join(out) + ("…" if truncated else "")
    return "".join(out)


def looks_jsonl(path: Path) -> bool:
    try:
        for line in iter_bounded_lines(path):
            line = line.strip()
            if not line:
                continue
            obj = json.loads(line)
            return isinstance(obj, dict) and ("role" in obj or "messages" in obj)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return False
    return False


def iter_bounded_lines(path: Path):
    """逐行读取，单行超过 MAX_LINE_CHARS 时丢弃该行，避免整行无界分配。"""
    with path.open("r", encoding="utf-8", errors="replace") as handle:
        while True:
            line = handle.readline(MAX_LINE_CHARS + 1)
            if not line:
                break
            if len(line) > MAX_LINE_CHARS:
                while line and not line.endswith("\n"):
                    line = handle.readline(MAX_LINE_CHARS + 1)
                continue
            yield line


def parse_jsonl(path: Path):
    """流式解析 JSONL，逐条 yield (role, text)。"""
    for line in iter_bounded_lines(path):
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            continue
        messages = obj.get("messages") if isinstance(obj, dict) and isinstance(obj.get("messages"), list) else [obj]
        for message in messages:
            if not isinstance(message, dict):
                continue
            role = str(message.get("role", "unknown")).lower()
            text = extract_text(message.get("content"))
            if message.get("tool_calls"):
                names = [tc.get("function", {}).get("name", "?") if isinstance(tc, dict) else "?"
                         for tc in message["tool_calls"]]
                text = f"[工具调用: {', '.join(names)}] " + text
            yield role, text


def parse_plaintext(path: Path):
    """流式按空行分块；块大小和单行长度均有界。"""
    role_pat = re.compile(r"^(user|assistant|助手|ai|系统|system)\s*[:：]\s*", re.I)
    block = []
    block_len = 0
    for line in iter_bounded_lines(path):
        if not line.strip():
            if block:
                yield _plaintext_block("".join(block), role_pat)
                block, block_len = [], 0
            continue
        if block_len + len(line) > MAX_CHUNK_CHARS:
            yield _plaintext_block("".join(block), role_pat)
            block, block_len = [], 0
        block.append(line)
        block_len += len(line)
    if block:
        yield _plaintext_block("".join(block), role_pat)


def _plaintext_block(block: str, role_pat) -> tuple[str, str]:
    block = block.strip()
    first = block.splitlines()[0]
    match = role_pat.match(first)
    if match:
        role = match.group(1).lower()
        if role in ("助手", "ai"):
            role = "assistant"
        elif role == "系统":
            role = "system"
        return role, role_pat.sub("", block, count=1)
    return "assistant", block


def main() -> int:
    ap = argparse.ArgumentParser(description="会话记录机械压缩")
    ap.add_argument("input", help="会话记录文件（JSONL 或纯文本/Markdown）")
    ap.add_argument("--out", default=None, help="输出路径（默认 <输入名>.compact.md）")
    ap.add_argument("--max-chars", type=int, default=DEFAULT_MAX_CHARS)
    ap.add_argument("--user-max-chars", type=int, default=DEFAULT_USER_MAX_CHARS)
    args = ap.parse_args()
    args.max_chars = max(1, min(args.max_chars, MAX_CHUNK_CHARS))
    args.user_max_chars = max(1, min(args.user_max_chars, MAX_CHUNK_CHARS))

    src = Path(args.input)
    if not src.is_file():
        print(f"错误: 输入文件不存在: {src}", file=sys.stderr)
        return 1
    if src.stat().st_size > MAX_INPUT_BYTES:
        print(f"错误: 输入文件超过 {MAX_INPUT_BYTES // (1024 * 1024)} MB 上限", file=sys.stderr)
        return 1

    messages = parse_jsonl(src) if looks_jsonl(src) else parse_plaintext(src)

    out_path = Path(args.out) if args.out else src.with_suffix(".compact.md")
    stats = {"user": 0, "assistant": 0, "tool": 0}
    lines = [
        "# 会话机械压缩素材",
        "",
        f"- 来源: `{src.name}`",
        f"- 生成: 机械压缩（工具输出已降噪），语义快照请由模型按 SKILL.md §3 模板完成",
        "",
    ]

    output_bytes = 0
    seen_messages = 0
    for role, text in messages:
        if seen_messages >= MAX_MESSAGES:
            print(f"警告: 消息数超过 {MAX_MESSAGES}，已截断", file=sys.stderr)
            break
        seen_messages += 1
        if not text.strip():
            continue
        if role in TOOL_ROLES:
            chunk = f"- 【工具输出】{one_line(text)}"
            stat_key = "tool"
        elif role == "user":
            chunk = f"## 用户 #{stats['user'] + 1}\n\n{clip(text, args.user_max_chars)}\n"
            stat_key = "user"
        else:
            chunk = f"### assistant #{stats['assistant'] + 1}\n\n{clip(text, args.max_chars)}\n"
            stat_key = "assistant"
        chunk_bytes = len(chunk.encode("utf-8"))
        if output_bytes + chunk_bytes > MAX_OUTPUT_BYTES:
            print("警告: 输出超过 16 MB 上限，已截断", file=sys.stderr)
            break
        lines.append(chunk)
        output_bytes += chunk_bytes
        stats[stat_key] += 1
    if seen_messages == 0:
        print("警告: 未解析出任何消息，输出空骨架。", file=sys.stderr)

    lines.insert(4, f"- 统计: 用户 {stats['user']} 条 / assistant {stats['assistant']} 条 / 工具输出 {stats['tool']} 条（已单行化）")
    lines.insert(5, "")
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    in_kb = src.stat().st_size / 1024
    out_kb = out_path.stat().st_size / 1024
    print(f"完成: {out_path} ({out_kb:.1f} KB, 原始 {in_kb:.1f} KB, 压缩至 {out_kb / in_kb * 100:.0f}%)" if in_kb else f"完成: {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
