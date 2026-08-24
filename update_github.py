# -*- coding: utf-8 -*-
"""
一键更新工作台 GitHub 热门榜单（手动触发用）。
抓取今日 GitHub Trending 前 10 名，写入 data/github.json。
用法：
  python update_github.py            # 默认抓 10 条
  python update_github.py 15          # 自定义条数
"""
import io
import json
import os
import subprocess
import sys
import datetime

BASE = os.path.dirname(os.path.abspath(__file__))
PY = r"C:\Users\廖丽君\.workbuddy\binaries\python\versions\3.13.12\python.exe"
TRENDING = r"C:\Users\廖丽君\.workbuddy\skills\github-trending-cn\scripts\github_trending.py"
OUT = os.path.join(BASE, "data", "github.json")

LIMIT = int(sys.argv[1]) if len(sys.argv) > 1 else 10


def fetch():
    # 输出写到临时文件，避免 [INFO] 日志混入 stdout
    tmp = os.path.join(BASE, "data", "_gh_raw.json")
    with open(tmp, "w", encoding="utf-8") as f:
        proc = subprocess.run(
            [PY, TRENDING, "--period", "daily", "--limit", str(LIMIT), "--json"],
            stdout=f, stderr=subprocess.PIPE, timeout=120,
        )
    if proc.returncode != 0:
        raise RuntimeError("抓取脚本退出码 %d：%s" % (proc.returncode, proc.stderr.decode("utf-8", "ignore")[-300:]))
    raw = open(tmp, encoding="utf-8").read()
    # 注：不删除临时文件（沙箱环境会拦截 os.remove），下次运行直接覆盖
    start = raw.find("[\n")
    if start < 0:
        raise RuntimeError("未在输出中找到 JSON 数据（可能被限流），前 200 字符：" + raw[:200])
    return json.loads(raw[start:])


def main():
    repos = fetch()
    items = []
    for r in repos[:LIMIT]:
        items.append({
            "rank": r.get("rank"),
            "name": r.get("name"),
            "url": r.get("url"),
            "description": r.get("description") or "",
            "language": r.get("language") or "",
            "stars": r.get("stars"),
            "starsToday": r.get("stars_today") if r.get("stars_today") is not None else r.get("starsToday"),
            "forks": r.get("forks"),
        })
    out = {
        "updated_at": datetime.datetime.now(datetime.timezone.utc).astimezone().isoformat(timespec="seconds"),
        "period": "daily",
        "repos": items,
    }
    # 保留打卡相关字段（打卡驱动的更新规则依赖它们）
    if os.path.exists(OUT):
        try:
            old = json.load(open(OUT, encoding="utf-8"))
            for k in ("checkins", "last_refresh_checkin"):
                if isinstance(old, dict) and k in old:
                    out[k] = old[k]
        except Exception:
            pass
    with io.open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("OK 已写入 %d 条项目 -> %s" % (len(items), OUT))
    for r in items[:3]:
        print("  #%s %s (stars: %s)" % (r["rank"], r["name"], r["stars"]))


if __name__ == "__main__":
    main()
