"use strict";

importScripts("read-public.js");

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const senderUrl = sender.url || "";
  const localPage = /^file:\/\/\/c:\/ai_development\/reference\/index\.html(?:[?#]|$)/i.test(senderUrl);
  const oldPagesSite = /^https:\/\/kai051484moto-dev\.github\.io\/REF_DESK\/(?:index\.html)?(?:[?#]|$)/.test(senderUrl);
  const newPagesSite = /^https:\/\/ref-desk-dev\.github\.io\/(?:index\.html)?(?:[?#]|$)/.test(senderUrl);
  if (sender.frameId !== 0 || !(localPage || oldPagesSite || newPagesSite)) return;
  if (message?.action === "ping") {
    reply({ connected: true });
    return;
  }
  if (message?.action !== "read" || typeof message.url !== "string" || message.url.length > 4096) return;
  RefDeskReader.readReference(message.url).then(result => {
    if (!result.description && !result.body && (!result.title || /^(Pinterest|YouTube|ログイン|Sign in|Log in)$/i.test(result.title))) {
      reply({ error: "公開テキストを取得できませんでした。本文・字幕を貼り付けて解析できます。" });
      return;
    }
    reply({ result });
  }).catch(error => {
    reply({ error: error instanceof TypeError || error.name === "TimeoutError"
      ? "公開ページに接続できませんでした。URLを確認するか、本文・字幕を貼り付けてください。"
      : error.message });
  });
  return true;
});
