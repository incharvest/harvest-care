#!/usr/bin/env bash
#
# ホームページの死活・内容監視
#
# 公開中のサイトに外から実際にアクセスして、
#   1. 各ページが表示できるか
#   2. 消えたら困る文字（電話番号・送迎範囲など）が残っているか
#   3. お問い合わせフォームが正しい送信方式のままか
#   4. サイトマップに載せたURLがすべて開けるか
#   5. 見覚えのない外部読み込みが混ざっていないか（改ざん検知）
# を確かめる。
#
# 異常があれば monitor-ng という目印ファイルを作り、終了コード1で終わる。
# 結果は monitor-report.md に書き出す（GitHubのIssueに貼られる）。
#
# 手元で試すとき:  bash .github/scripts/check-site.sh

set -uo pipefail

BASE="https://incharvest.github.io/harvest-care"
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
say "## 3. お問い合わせフォームが送信できる状態か"
say ""
# 2026-12-08 formsubmit.co が停止し、問い合わせが届いていなかった。
# 2026-12-11 メールソフトを開く方式（mailto）もやめ、Google Apps Script で受ける方式にした。
# ここでは毎日、①フォームの送信先が設定されているか ②受付が動いているか
# ③入力チェックが通るか（test=1：メールは送らない）を実際に確かめる。
for page in dayservice.html resthome.html recruit.html; do
  f=$(cachefile "$page")
  if [ ! -s "$f" ]; then
    fail "$page を取得できていないため、フォームを確認できません"; continue
  fi
  if grep -qF 'formsubmit.co/' "$f"; then
    fail "$page が停止中の formsubmit.co を再び使っています"; continue
  fi
  ep=$(grep -o 'data-contact-form data-endpoint="[^"]*"' "$f" | head -1 | sed 's/.*data-endpoint="//; s/"$//')
  case "$ep" in
    https://script.google.com/macros/s/*/exec) ;;
    *) fail "$page のフォームに送信先が設定されていません（送信できない状態）"; continue ;;
  esac
  ping=$(curl -sSL --max-time 30 "$ep" 2>/dev/null || true)
  if ! printf '%s' "$ping" | grep -q '"ok":true'; then
    fail "$page のフォームの受付（Google Apps Script）が応答しません"; continue
  fi
  res=$(curl -sSL --max-time 30 "$ep" \
        --data-urlencode "test=1" --data-urlencode "name=監視bot" --data-urlencode "tel=099-296-9844" \
        --data-urlencode "email=monitor@example.com" --data-urlencode "privacy-agree=on" \
        --data-urlencode "elapsed=10" 2>/dev/null || true)
  if printf '%s' "$res" | grep -q '"test":true'; then
    ok "$page のフォームは送信できる状態です（受付の残り送信枠：$(printf '%s' "$ping" | grep -o '"remaining":[0-9]*' | cut -d: -f2) 通/日）"
  else
    fail "$page のフォームの受付が入力を受け付けません（応答：${res:0:120}）"
  fi
done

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
say "## 5. 見覚えのない外部読み込みが無いか（改ざん検知）"
say ""
# サイトが外部から読み込んでよいもの。ここに無いURLが出てきたら異常とみなす。
#
# ⚠️ ホームページに新しい外部サービス（動画の埋め込み、地図、解析タグなど）を
#    足したときは、このリストにも追記すること。しないと毎日異常として通知される。
ALLOW='https://cdnjs.cloudflare.com/ajax/libs/gsap/
https://maps.google.com/maps?'

found_bad=0
for f in "$CACHE"/*; do
  [ -s "$f" ] || continue
  case "$f" in *sitemap.xml|*robots.txt) continue ;; esac
  # src="http..." と、外部の .css 読み込みを拾う
  urls=$(grep -o 'src="https\?://[^"]*"\|href="https\?://[^"]*\.css"' "$f" 2>/dev/null \
         | sed 's/^[a-z]*="//; s/"$//' | sort -u)
  for u in $urls; do
    hit=0
    while IFS= read -r allow; do
      [ -z "$allow" ] && continue
      case "$u" in "$allow"*) hit=1; break ;; esac
    done <<< "$ALLOW"
    if [ "$hit" -eq 0 ]; then
      found_bad=1
      fail "見覚えのない外部読み込み： $(basename "$f") → ${u:0:120}"
    fi
  done
done
[ "$found_bad" -eq 0 ] && ok "許可した読み込み（GSAP・Googleマップ）以外は見つかりませんでした"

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
