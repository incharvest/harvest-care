/**
 * ハーベスト ホームページのお問い合わせ受付（Google Apps Script）
 *
 * ホームページのフォーム（assets/js/contact-form.js）から送られた内容を、
 * 施設のメールアドレスへ届ける。あわせて、ご相談者へ受付確認メールを返す。
 *
 * - 施設に届くメールの「差出人名」はご相談者のお名前、「返信先」はご相談者のメールアドレス。
 *   施設側は Gmail で「返信」を押すだけで、ご相談者本人へ返事ができる。
 * - このファイルに秘密の情報は無い（public リポジトリに置いてよい）。
 *
 * 設置手順は同じフォルダの「設置手順.md」。
 */

var TO = 'ltd.harvest.resthome@gmail.com';   // 問い合わせを受け取るアドレス（ホームページに掲載済みのもの）
var TEL = '099-296-9844';
var LIMIT_PER_ADDRESS_PER_HOUR = 3;          // 同じメールアドレスからの送信は1時間に3件まで
var LIMIT_PER_DAY = 40;                      // 1日の受付は40件まで（いたずら対策）

function doGet(e) {
  // 監視bot用：受付が動いているかだけを返す（メールは送らない）
  return json_({ ok: true, service: 'harvest-contact', remaining: MailApp.getRemainingDailyQuota() });
}

function doPost(e) {
  try {
    var p = (e && e.parameter) || {};

    // いたずら対策：人には見えない欄に入力がある／入力が速すぎる → 受け付けたふりをして捨てる
    if (p.website) return json_({ ok: true });
    if (Number(p.elapsed || 0) < 3 && !p.test) return json_({ ok: true });

    var f = {
      facility: clip_(p.facility, 40),
      name: clip_(p.name, 60),
      relation: clip_(p.relation, 40),
      org: clip_(p.org, 100),
      target: clip_(p['target-name'], 60),
      tel: clip_(p.tel, 30),
      email: clip_(p.email, 120),
      time: clip_(p['contact-time'], 60),
      type: clip_(p['inquiry-type'], 40),
      message: clip_(p.message, 4000),
      page: clip_(p.page, 60)
    };

    if (!f.name) return json_({ ok: false, error: '入力：お名前をご記入ください' });
    if (!/^[0-9０-９\-－ー（）()\s+]{8,}$/.test(f.tel)) return json_({ ok: false, error: '入力：電話番号をご確認ください' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return json_({ ok: false, error: '入力：メールアドレスをご確認ください' });
    if (p['privacy-agree'] !== 'on') return json_({ ok: false, error: '入力：個人情報の取り扱いへの同意が必要です' });

    // 監視bot・動作確認用：検証だけしてメールは送らない
    if (p.test === '1') return json_({ ok: true, test: true });

    if (!withinLimits_(f.email)) {
      return json_({ ok: false, error: '入力：送信が集中しています。恐れ入りますがお電話ください' });
    }

    var isRecruit = (f.facility === '採用');  // recruit.html の応募フォーム（2026-12-17〜）

    var subject = '【ホームページ' + (f.facility ? '・' + f.facility : '') + '】' +
      (f.type || 'お問い合わせ') + '：' + f.name + '様' + (f.relation ? '（' + f.relation + '）' : '');

    var body = [
      'ホームページのお問い合わせフォームから届きました。',
      'このメールに「返信」すると、ご相談者のメールアドレス（' + f.email + '）へ送られます。',
      '',
      '■ ご相談者のお名前　：' + f.name,
      '■ ご関係　　　　　　：' + (f.relation || '（未記入）'),
    ].concat(isRecruit ? [] : [
      '■ 事業所名・ご所属　：' + (f.org || '（未記入）'),
      '■ ご利用を考えている方：' + (f.target || '（未記入）')
    ]).concat([
      '■ 電話番号　　　　　：' + f.tel,
      '■ メールアドレス　　：' + f.email,
      '■ 連絡しやすい時間帯：' + (f.time || '（未記入）'),
      '■ お問い合わせ種別　：' + (f.type || '（未記入）'),
      '',
      '【お問い合わせ内容】',
      f.message || '（未記入）',
      '',
      '----------------------------------------',
      '送信元ページ：' + f.page + '　受付日時：' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm')
    ]).join('\n');

    MailApp.sendEmail({
      to: TO,
      replyTo: f.email,
      name: f.name + '（ホームページより）',
      subject: subject,
      body: body
    });

    MailApp.sendEmail({
      to: f.email,
      replyTo: TO,
      name: 'ハーベスト',
      subject: '【ハーベスト】お問い合わせを受け付けました',
      body: [
        f.name + ' 様',
        '',
        'ハーベストへお問い合わせいただき、ありがとうございます。',
        '以下の内容で受け付けました。担当者より折り返しご連絡いたします。',
        'お急ぎの場合は、お電話（' + TEL + '）でもお気軽にどうぞ。',
        '',
        '――――――――――――',
        (isRecruit ? 'ご希望：' : 'お問い合わせ種別：') + (f.type || '（未記入）'),
      ].concat(isRecruit ? [] : ['ご利用を考えている方：' + (f.target || '（未記入）')]).concat([
        '',
        f.message || '（内容の記入なし）',
        '――――――――――――',
        '',
        '※ このメールは自動送信です。お心当たりのない場合は、お手数ですが破棄してください。',
        '',
        'マッサージ・リハビリ重視型デイサービス ハーベスト',
        '住宅型有料老人ホーム ハーベスト',
        '〒891-0113 鹿児島県鹿児島市東谷山2丁目40番15号',
        'TEL ' + TEL
      ]).join('\n')
    });

    return json_({ ok: true });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server' });
  }
}

function withinLimits_(email) {
  var cache = CacheService.getScriptCache();
  var day = 'day-' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd');
  var key = 'addr-' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, email.toLowerCase()));
  var nDay = Number(cache.get(day) || 0);
  var nAddr = Number(cache.get(key) || 0);
  if (nDay >= LIMIT_PER_DAY || nAddr >= LIMIT_PER_ADDRESS_PER_HOUR) return false;
  cache.put(day, String(nDay + 1), 21600);
  cache.put(key, String(nAddr + 1), 3600);
  return true;
}

function clip_(v, n) {
  return String(v || '').replace(/\r\n?/g, '\n').trim().slice(0, n);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
