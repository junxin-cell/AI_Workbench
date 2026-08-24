# -*- coding: utf-8 -*-
"""
解析 daily_english_script/materials 下的 100 篇 TED 双语 PDF，
生成 workbench/data/english-bank.json 题库。

资料有两种排版：
- A（中英对照）：英文段落 + 中文译文交替
- B（纯英文）：仅英文段落，零星中文（对话处），生词行无空格（如 "testiclen.睾丸"）

每篇输出：
{
  "title": 文件名（去 .pdf）,
  "file": 原 PDF 文件名,
  "bilingual": true/false,
  "segments": [ {"en": 英文段落, "zh": 对应中文译文（纯英文版为空或零星）} ],
  "vocab": [ {"word": 词, "meaning": 释义} ]
}
"""
import glob
import io
import json
import logging
import re
import unicodedata

from pypdf import PdfReader

logging.getLogger('pypdf').setLevel(logging.ERROR)

MATERIALS = r'D:/projects/workpace/workbench/daily_english_script/materials'
OUT = r'D:/projects/workpace/workbench/data/english-bank.json'

# 舞台提示
STAGE_CUES = re.compile(
    r'[（(]\s*(?:笑声|掌声|大笑|欢呼|音乐|视频|结束|沉默|旁白|Laughter|Applause|Music|Video|Laughter and applause)[^）)]*[）)]')

POS = r'(?:n|v|vt|vi|adj|adv|phr|prep|conj|pron|num|art|abbr|aux)\.'
# 带词性、有空格：tremulous adj.颤抖的
VOCAB_P1 = re.compile(r"^([A-Za-z][A-Za-z'\- ]{0,30}?)\s+(" + POS + r")([\u4e00-\u9fff].*)$")
# 带词性、无空格：wellnessn.健康
VOCAB_P2 = re.compile(r"^([A-Za-z][A-Za-z'\-]{0,30}?)(" + POS + r")([\u4e00-\u9fff].*)$")
# 无词性：cancerous tumor mass癌变肿瘤团块
VOCAB_P3 = re.compile(r"^([A-Za-z][A-Za-z'\- ]{0,40}?)\s*([\u4e00-\u9fff][\u4e00-\u9fff，。；：、（）\s·]{0,40})$")

ZH_PREFIX_RE = re.compile(r'^[\u4e00-\u9fff，。；：、（）\s·]+')
CJK_IDEO = re.compile(r'[\u4e00-\u9fff]')
ASCII_WORD_RE = re.compile(r'[A-Za-z]')
# 视为"中文侧"的字符：汉字 + 全宽标点/符号
CJK_PUNCT = set('，。；：、（）【】《》！？·""～￥…—％')


def is_cjk_ish(ch):
    return ('\u4e00' <= ch <= '\u9fff') or ('\u3000' <= ch <= '\u303f') \
        or ('\uff00' <= ch <= '\uffef') or ch in CJK_PUNCT
# TED + 乱码前缀（如 "TEDᄍᦖ My seven-year-old..."）
TED_PREFIX = re.compile(r'^TED[^\x00-\x7f\u4e00-\u9fff]+\s*')
# TED + 中文开头的元信息行（"TED睡眠是你的超能力题目：..."）
TED_HEADER = re.compile(r'^TED[\u4e00-\u9fff]')


def fix_cjk(s):
    """康熙部首/兼容字符 → 标准汉字（⼦→子 等）"""
    out = []
    for ch in s:
        o = ord(ch)
        if 0x2E80 <= o <= 0x2FDF:
            n = unicodedata.normalize('NFKC', ch)
            if len(n) == 1 and '\u4e00' <= n <= '\u9fff':
                out.append(n)
                continue
        out.append(ch)
    return ''.join(out)


def clean_line(line):
    line = fix_cjk(line)
    line = TED_PREFIX.sub('', line)
    line = STAGE_CUES.sub('', line)
    line = re.sub(
        r'(?<=[\u4e00-\u9fff，。；：、""？！（）])\s+(?=[\u4e00-\u9fff，。；：、""？！（）])',
        '', line)
    return line.strip()


def is_garbled(line):
    if not line:
        return True
    cjk = len(CJK_IDEO.findall(line))
    asc = len(ASCII_WORD_RE.findall(line))
    other = len([c for c in line if ord(c) > 127 and not ('\u4e00' <= c <= '\u9fff')])
    return cjk == 0 and asc <= 2 and other >= 2


def try_vocab(line):
    """尝试把整行识别为生词条目。返回 (entry|None, en_tail)"""
    for pat in (VOCAB_P1, VOCAB_P2):
        m = pat.match(line)
        if m:
            word, pos, rest = m.group(1).strip(), m.group(2), m.group(3).strip()
            pm = ZH_PREFIX_RE.match(rest)
            zh = pm.group(0).strip() if pm else rest
            tail = rest[pm.end():].strip() if pm else ''
            if len(word) >= 2 and zh:
                return {'word': word, 'meaning': (pos + ' ' + zh).strip()}, tail
            return None, line
    if len(line) <= 60 and not re.search(r'[.!?:;,]', line):
        m = VOCAB_P3.match(line)
        if m:
            word, zh = m.group(1).strip(), m.group(2).strip()
            if len(word) >= 2 and zh:
                return {'word': word, 'meaning': zh}, ''
    return None, line


def split_runs(line):
    """把一行按中文/英文边界切成片段流，支持句级混排（EN句。中文译文。EN句…）"""
    items = []
    cur, cur_cjk = '', None
    for ch in line:
        c = is_cjk_ish(ch)
        if cur_cjk is None:
            cur_cjk, cur = c, ch
        elif c == cur_cjk:
            cur += ch
        else:
            items.append((cur_cjk, cur))
            cur_cjk, cur = c, ch
    if cur:
        items.append((cur_cjk, cur))
    out = []
    for c, s in items:
        s = s.strip().strip(' .,;')
        if not s:
            continue
        if c:
            out.append({'en': '', 'zh': s})
        else:
            # 无字母的英文侧碎片：若含数字且夹在中文之间（如 "61岁"），并入中文；否则丢弃
            if not ASCII_WORD_RE.search(s):
                if re.search(r'\d', s) and out and not out[-1]['en']:
                    out[-1]['zh'] = (out[-1]['zh'] + ' ' + s).strip()
                continue
            out.append({'en': s, 'zh': ''})
    # 纯标点的"中文侧"片段（如英文里夹的全角引号）并回相邻英文
    fixed = []
    pending = ''
    for it in out:
        if it['zh'] and not CJK_IDEO.search(it['zh']):
            pending += it['zh']
            continue
        if pending:
            if it['en']:
                it = {'en': pending + ' ' + it['en'], 'zh': it['zh']} if fixed and fixed[-1]['zh'] else {'en': it['en'] + pending, 'zh': it['zh']}
            elif fixed and fixed[-1]['en']:
                fixed[-1]['en'] = (fixed[-1]['en'] + ' ' + pending).strip()
            pending = ''
        fixed.append(it)
    if pending and fixed and fixed[-1]['en']:
        fixed[-1]['en'] = (fixed[-1]['en'] + ' ' + pending).strip()
    return fixed


def parse_pdf(path):
    r = PdfReader(path)
    text = '\n'.join((p.extract_text() or '') for p in r.pages)

    vocab = []
    items = []  # {'en': str, 'zh': str}，逐行/逐片段
    for raw in text.split('\n'):
        line = clean_line(raw)
        if not line:
            continue
        if is_garbled(line):
            continue
        if line in ('TED', 'TED.com', 'TED-talks') or TED_HEADER.match(line):
            continue
        if re.fullmatch(r'[-—_=~*.\s]+', line):
            continue

        entry, tail = try_vocab(line)
        if entry:
            vocab.append(entry)
            line = tail
            if not line:
                continue

        items.extend(split_runs(line))

    # 相邻同类型行合并为块
    blocks = []  # {'type': 'en'|'zh', 'en': ..., 'zh': ...}
    for it in items:
        t = 'en' if it['en'] else 'zh'
        if blocks and blocks[-1]['type'] == t:
            b = blocks[-1]
            if t == 'en':
                b['en'] = (b['en'] + ' ' + it['en']).strip()
                if it['zh']:
                    b['zh'] = (b['zh'] + it['zh']).strip()
            else:
                b['zh'] = (b['zh'] + it['zh']).strip()
        else:
            blocks.append({'type': t, 'en': it['en'], 'zh': it['zh']})

    en_n = sum(1 for b in blocks if b['type'] == 'en')
    zh_n = sum(1 for b in blocks if b['type'] == 'zh')
    bilingual = zh_n >= max(3, en_n * 0.2)

    segments = []
    if bilingual:
        # 格式 A：英文块与紧随的中文块配对
        i = 0
        while i < len(blocks):
            b = blocks[i]
            if b['type'] == 'en':
                seg = {'en': b['en'].strip(), 'zh': b['zh'].strip()}
                if i + 1 < len(blocks) and blocks[i + 1]['type'] == 'zh':
                    seg['zh'] = (seg['zh'] + blocks[i + 1]['zh']).strip()
                    i += 2
                else:
                    i += 1
                if seg['en']:
                    segments.append(seg)
            else:
                if segments:
                    segments[-1]['zh'] = (segments[-1]['zh'] + b['zh']).strip()
                i += 1
    else:
        # 格式 B：纯英文，零星中文挂在对应段落
        for b in blocks:
            if b['type'] == 'en' and b['en']:
                segments.append({'en': b['en'].strip(), 'zh': b['zh'].strip()})

    # 生词去重
    seen = set()
    uniq_vocab = []
    for v in vocab:
        k = v['word'].lower()
        if k not in seen:
            seen.add(k)
            uniq_vocab.append(v)

    return segments, uniq_vocab, bilingual


def main():
    files = sorted(glob.glob(MATERIALS + '/*.pdf'))
    articles = []
    problems = []
    en_only = []
    for f in files:
        name = f.replace('\\', '/').split('/')[-1]
        title = (name[:-4] if name.lower().endswith('.pdf') else name).strip()
        try:
            segs, vocab, bilingual = parse_pdf(f)
        except Exception as e:
            problems.append((title, '解析失败: %s' % e))
            continue
        if not segs:
            problems.append((title, '无有效段落'))
            continue
        if not bilingual:
            en_only.append(title)
            if not vocab:
                problems.append((title, '纯英文且无生词'))
        articles.append({
            'title': title, 'file': name,
            'bilingual': bilingual,
            'segments': segs, 'vocab': vocab
        })

    out = {
        'built_at': __import__('datetime').datetime.now(__import__('datetime').timezone.utc)
        .astimezone().isoformat(timespec='seconds'),
        'source': 'daily_english_script/materials',
        'articles': articles
    }
    with io.open(OUT, 'w', encoding='utf-8') as fp:
        json.dump(out, fp, ensure_ascii=False, indent=1)

    total_segs = sum(len(a['segments']) for a in articles)
    total_vocab = sum(len(a['vocab']) for a in articles)
    bi = [a for a in articles if a['bilingual']]
    no_zh = sum(1 for a in bi for s in a['segments'] if not s['zh'])
    print('文章数:', len(articles), '/', len(files))
    print('中英对照版:', len(bi), '| 纯英文版:', len(articles) - len(bi))
    print('总段落:', total_segs, '平均', round(total_segs / max(len(articles), 1), 1))
    print('对照版缺译文段落数:', no_zh)
    print('总生词:', total_vocab, '平均', round(total_vocab / max(len(articles), 1), 1))
    if en_only:
        print('--- 纯英文文章（无中文译文）---')
        for t in en_only:
            print(' -', t)
    if problems:
        print('--- 问题文章 ---')
        for t, p in problems:
            print(' !', t, '->', p)
    a = articles[0]
    print('--- 样例: %s | 段落 %d | 生词 %d ---' % (a['title'], len(a['segments']), len(a['vocab'])))
    s = a['segments'][0]
    print('EN:', s['en'][:130])
    print('ZH:', s['zh'][:130])
    print('VOCAB:', a['vocab'][:4])


if __name__ == '__main__':
    main()
