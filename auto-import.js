"use strict";

(function initializeAutoImport() {
  const fileName = "ref-desk-backup.json";
  const panel = byId("auto-import");
  const connect = byId("auto-import-connect");
  const importNow = byId("auto-import-now");
  const disconnect = byId("auto-import-disconnect");
  const status = byId("auto-import-status");
  const supported = typeof window.showDirectoryPicker === "function" && Boolean(globalThis.crypto?.subtle);
  let folder = null;
  let busy = false;
  let database;

  function openDatabase() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open("ref-desk-auto-import", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("settings");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("フォルダー設定を開けません。REF DESKの別タブを閉じてください。"));
      }).catch(error => {
        database = null;
        throw error;
      });
    }
    return database;
  }

  async function setting(action, key, value) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("settings", action === "get" ? "readonly" : "readwrite");
      const store = transaction.objectStore("settings");
      const request = action === "put" ? store.put(value, key) : store[action](key);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || request.error);
    });
  }

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle("error", isError);
    if (isError) panel.open = true;
  }

  function updateControls() {
    connect.disabled = busy;
    importNow.disabled = busy;
    disconnect.disabled = busy;
    connect.textContent = folder ? "取り込みフォルダーを変更" : "取り込みフォルダーを設定";
    importNow.hidden = !folder;
    disconnect.hidden = !folder;
  }

  async function execute(operation) {
    if (busy) return;
    busy = true;
    updateControls();
    try {
      await operation();
    } catch (error) {
      setStatus(error?.message || "自動取り込みの設定を開けませんでした。", true);
    } finally {
      busy = false;
      updateControls();
    }
  }

  async function readFile(handle) {
    try {
      const fileHandle = await handle.getFileHandle(fileName);
      return await (await fileHandle.getFile()).text();
    } catch (error) {
      if (error.name === "NotFoundError") throw new Error("指定フォルダーに " + fileName + " がありません。");
      if (error.name === "NotAllowedError") throw new Error("フォルダーの読み取りが許可されていません。「今すぐ取り込む」で再許可できます。");
      if (error.name === "TypeMismatchError") throw new Error(fileName + " はファイルとして置いてください。");
      throw new Error("ファイルを開けませんでした。同期フォルダーの場合は、端末へのダウンロードが完了しているか確認してください。");
    }
  }

  async function importFolder(interactive) {
    const { handle, id } = folder;
    const permission = interactive
      ? await handle.requestPermission({ mode: "read" })
      : await handle.queryPermission({ mode: "read" });
    if (permission !== "granted") {
      setStatus("フォルダーへの読み取り許可が必要です。「今すぐ取り込む」から許可してください。", true);
      return;
    }
    const text = await readFile(handle);
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))),
      byte => byte.toString(16).padStart(2, "0")).join("");
    const lastImport = await setting("get", "last-import");
    if (!interactive && lastImport?.id === id && lastImport.digest === digest) {
      setStatus(handle.name + " のバックアップは取り込み済みです。");
      return;
    }
    const result = await mergeBackupText(text);
    render();
    const message = "フォルダーから " + importResultMessage(result);
    if (result.added) showStatus(message);
    try {
      await setting("put", "last-import", { id, digest });
      setStatus(message);
    } catch {
      setStatus(message + " 次回の重複読み取りを省くための記録を保存できませんでした。", true);
    }
  }

  function checkFolder() {
    return execute(async () => {
      folder = await setting("get", "folder");
      if (folder) await importFolder(false);
      else setStatus("");
    });
  }

  if (!supported) {
    connect.hidden = true;
    setStatus("このブラウザーではフォルダーの自動取り込みを利用できません。上の「読み込み」からJSONを選べます。");
    return;
  }

  connect.addEventListener("click", () => execute(async () => {
    let handle;
    try {
      handle = await window.showDirectoryPicker({ mode: "read", id: "ref-desk-import" });
    } catch (error) {
      if (error.name === "AbortError") return;
      throw new Error("フォルダーを選べませんでした。専用の受け取りフォルダーを選ぶか、手動で読み込んでください。");
    }
    const next = { handle, id: makeId() };
    await setting("put", "folder", next);
    folder = next;
    await importFolder(false);
  }));
  importNow.addEventListener("click", () => execute(() => importFolder(true)));
  disconnect.addEventListener("click", () => execute(async () => {
    await setting("delete", "folder");
    folder = null;
    setStatus("フォルダーの連携を解除しました。");
  }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkFolder();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) checkFolder();
  });
  checkFolder();
})();
