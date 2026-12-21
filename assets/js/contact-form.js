/* ───────────────────────────────────────────────
 * お問い合わせフォーム（2026-12-11〜）
 *
 * メールソフトを開く方式（mailto）をやめ、ページの中で送信を完了させる。
 * 送信先は Google Apps Script のウェブアプリ（ハーベストの Google アカウントで動く）。
 *   - 施設には「ご相談者のお名前」を差出人名、ご相談者のメールアドレスを返信先にしたメールが届く
 *     → 施設側は「返信」を押すだけで、ご相談者本人のアドレスに返事ができる
 *   - ご相談者には受付確認メールが自動で届く
 * スクリプト本体：docs/お問い合わせフォーム/Code.gs
 *
 * data-compose="ラベル" を付けた欄は本文の先頭に「■ラベル：値」としてまとめて送る（採用の応募フォームで使用）。
 *
 * 使い方：<form data-contact-form data-endpoint="https://script.google.com/macros/s/…/exec" data-facility="デイサービス">
 * data-endpoint が空のあいだは、送信ボタンを押すと電話での連絡をお願いする案内を出す
 * （メールソフトは開かない）。
 * ─────────────────────────────────────────────── */
(function () {
  'use strict';

  var TEL = '099-296-9844';

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  function setNotice(box, kind, html) {
    if (!box) return;
    box.className = 'contact-notice contact-notice--' + kind;
    box.innerHTML = html;
    box.hidden = false;
    box.setAttribute('tabindex', '-1');
    try { box.focus({ preventScroll: false }); } catch (e) { box.focus(); }
  }

  function telLink() {
    return '<a href="tel:' + TEL.replace(/-/g, '') + '">' + TEL + '</a>';
  }

  ready(function () {
    var forms = document.querySelectorAll('form[data-contact-form]');
    Array.prototype.forEach.call(forms, function (form) {
      var box = form.querySelector('[data-contact-notice]');
      var btn = form.querySelector('button[type="submit"]');
      var startedAt = Date.now();

      form.addEventListener('submit', function (e) {
        e.preventDefault();

        if (typeof form.reportValidity === 'function' && !form.reportValidity()) return;

        var endpoint = (form.getAttribute('data-endpoint') || '').trim();
        if (!endpoint) {
          setNotice(box, 'error',
            '申し訳ありません。ただいまフォームからの送信を準備しています。<br>お手数ですが ' +
            telLink() + ' までお電話ください。');
          return;
        }

        var data = new URLSearchParams();
        Array.prototype.forEach.call(form.elements, function (el) {
          if (!el.name || el.disabled) return;
          if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return;
          data.append(el.name, String(el.value || '').trim());
        });
        // data-compose="ラベル" の欄（name なし）は、本文の先頭に「■ラベル：値」としてまとめる。
        // 受付スクリプト（Code.gs）を作り直さずに、ページごとの項目（採用の職種・資格など）を届けるため。
        var composed = [], order = [], groups = {};
        Array.prototype.forEach.call(form.querySelectorAll('[data-compose]'), function (el) {
          var label = el.getAttribute('data-compose');
          if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) { if (!groups[label]) { groups[label] = []; order.push(label); } return; }
          var v = String(el.value || '').trim();
          if (el.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
            var dt = new Date(v + 'T00:00:00');
            v = dt.getFullYear() + '年' + (dt.getMonth() + 1) + '月' + dt.getDate() + '日（' + '日月火水木金土'.charAt(dt.getDay()) + '）';
          }
          if (v && el.getAttribute('data-compose-suffix')) v += el.getAttribute('data-compose-suffix');
          if (!groups[label]) { groups[label] = []; order.push(label); }
          if (v) groups[label].push(v);
        });
        order.forEach(function (label) {
          if (!groups[label].length && form.querySelector('[data-compose="' + label + '"][data-compose-omit-empty]')) return;
          composed.push('■ ' + label + '：' + (groups[label].length ? groups[label].join('、') : '（未記入）'));
        });
        if (composed.length) {
          var msg = data.get('message') || '';
          data.set('message', composed.join('\n') + (msg ? '\n\n' + msg : ''));
        }
        data.append('facility', form.getAttribute('data-facility') || '');
        data.append('page', location.pathname.split('/').pop() || 'index.html');
        data.append('elapsed', String(Math.round((Date.now() - startedAt) / 1000)));

        if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = '送信しています…'; }

        var timer;
        var timeout = new Promise(function (_, reject) {
          timer = setTimeout(function () { reject(new Error('timeout')); }, 20000);
        });

        Promise.race([
          fetch(endpoint, { method: 'POST', body: data, redirect: 'follow' }),
          timeout
        ])
          .then(function (res) { return res.json(); })
          .then(function (json) {
            clearTimeout(timer);
            if (json && json.ok) {
              form.reset();
              setNotice(box, 'success',
                '<strong>送信しました。お問い合わせありがとうございます。</strong><br>' +
                'ご入力のメールアドレスに受付確認のメールをお送りしました。' +
                '担当者より折り返しご連絡いたします。<br>' +
                '確認メールが届かない場合は、お手数ですが ' + telLink() + ' までお電話ください。');
            } else {
              throw new Error((json && json.error) || 'failed');
            }
          })
          .catch(function (err) {
            clearTimeout(timer);
            var msg = (err && err.message && err.message.indexOf('入力') === 0) ? err.message + '<br>' : '';
            setNotice(box, 'error',
              msg + '送信できませんでした。お手数ですが、時間をおいてもう一度お試しいただくか、' +
              telLink() + ' までお電話ください。');
          })
          .then(function () {
            if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || '送信する'; }
          });
      });
    });
  });
})();
