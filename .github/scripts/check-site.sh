#!/usr/bin/env bash
#
# ホームページの死活・内容監視
#
# 公開中のサイトに外から実際にアクセスして、
#   1. 各ページが表示できるか
#   2. 消えたら困る文字（電話番号・送迎範囲など）が残っているか
#   3. お問い合わせフォームの送信先が生きているか
#   4. サイトマップに載せたURLがすべて開けるか
# を確かめる。
#
# 異常があれば monitor-ng という目印ファイルを作り、終了コード1で終わる。
# 結果は monitor-report.md に書き出す（GitHubのIssueに貼られる）。
#
# 手元で試すとき:  bash .github/scripts/check-site.sh

set -uo pipefail

BASE="https://incharvest.github.io/harvest-care"
FORM_HOST="https://formsubmit.co/"
REPORT="monitor-report.md"
CACHE="$(mktemp -d)"
trap 'rm -rf "$CACHE"' EXIT

NG=0
: > "$REPORT"
say()  { echo "$1" | tee -a "$REPORT"; }
ok()   { say "- ✅ $1"; }
fail() { NG=1; say "- ❌ **$1**"; }

# ページを1回だけ取得して保存する（同じ内容に対して以降の検査を行う）
cachefile() { # パス → 保存先のファイル名
  if [ -z "$1" ]; then echo "$CACHE/_root"; else echo "$CACHE/$(echo "$1" | tr '/' '_')"; fi
}
FETCH_CODE=000
fetch() { # fetch <パス> → $FETCH_FILE と $FETCH_CODE に結果を入れる
  FETCH_FILE=$(cachefile "$1")
  FETCH_CODE=$(curl -sS -o "$FETCH_FILE" -w '%{http_code}' --max-time 30 "$BASE/$1" 2>/dev/null || echo 000)
}

say "## 1. ページが表示できるか"
say ""
# 「パス|最低バイト数」
while IFS='|' read -r path min; do
  [ -z "${min-}" ] && continue
  fetch "$path"; size=$(wc -c < "$FETCH_FILE" | tr -d ' ')
  if [ "$FETCH_CODE" = "200" ] && [ "$size" -ge "$min" ]; then
    ok "/$path （${size}バイト）"
  else
    fail "/$path が表示できません（HTTP $FETCH_CODE・${size}バイト）"
  fi
done <<'PAGES'
|20000
dayservice.html|20000
resthome.html|20000
caremanager.html|20000
recruit.html|20000
thanks.html|1000
sitemap.xml|200
robots.txt|50
PAGES

say ""
say "## 2. 消えたら困る文字が残っているか"
say ""
# 「パス|探す文字|呼び名」
while IFS='|' read -r path needle label; do
  [ -z "${needle-}" ] && continue
  f=$(cachefile "$path")
  if [ ! -s "$f" ]; then
    fail "$path を取得できていないため「$label」を確認できません"
  elif grep -qF -- "$needle" "$f"; then
    ok "${path:-/} の「$label」"
  else
    fail "${path:-/} から「$label」が消えています（$needle）"
  fi
done <<'CHECKS'
|099-296-9844|代表電話
dayservice.html|099-296-9844|代表電話
dayservice.html|旧桜島町・旧喜入町・旧郡山町・松元地区|送迎範囲
caremanager.html|旧桜島町・旧喜入町・旧郡山町・松元地区|送迎範囲
resthome.html|住宅型有料老人ホーム ハーベスト|施設名
recruit.html|採用情報|見出し
CHECKS

say ""
say "## 3. お問い合わせフォームの送信先"
say ""
code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 30 "$FORM_HOST" 2>/dev/null || echo 000)
if [ "$code" -ge 200 ] && [ "$code" -lt 400 ]; then
  ok "formsubmit.co は応答しています（HTTP $code）"
else
  fail "formsubmit.co が応答しません（HTTP $code）→ お問い合わせが届いていない可能性があります"
fi

say ""
say "## 4. サイトマップに載せたURLがすべて開けるか"
say ""
urls=$(grep -o '<loc>[^<]*</loc>' "$CACHE/sitemap.xml" 2>/dev/null | sed 's/<[^>]*>//g')
if [ -z "$urls" ]; then
  fail "sitemap.xml からURLを読み取れません"
else
  for u in $urls; do
    code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 30 "$u" 2>/dev/null || echo 000)
    if [ "$code" = "200" ]; then ok "$u"; else fail "$u が開けません（HTTP $code）"; fi
  done
fi

say ""
if [ "$NG" -ne 0 ]; then
  touch monitor-ng
  say "---"
  say ""
  say "⚠️ **上の ❌ の項目を確認してください。**"
  exit 1
fi
say "すべて正常です。"
exit 0
