"use strict";

const STORAGE_KEY = "ref-desk.references.v1";
const sources = {
  x: { label: "X", symbol: "𝕏" },
  youtube: { label: "YouTube", symbol: "▶" },
  pinterest: { label: "Pinterest", symbol: "P" },
  other: { label: "その他", symbol: "◈" }
};
const categories = {
  animation: { label: "映像・アニメーション", color: "#ad95f0" },
  cg: { label: "3DCG", color: "#86c1ff" },
  illustration: { label: "イラスト", color: "#f1a9c9" },
  design: { label: "デザイン", color: "#eac477" },
  music: { label: "音楽・効果音", color: "#93ddc6" },
  research: { label: "論文・研究", color: "#98d7d9" },
  career: { label: "就活", color: "#eaa58d" },
  unsorted: { label: "未分類", color: "#acaec2" }
};
const softwareOptions = {
  maya: "Maya",
  blender: "Blender",
  ai: "Illustrator（Ai）",
  ae: "After Effects（Ae）",
  procreate: "Procreate",
  flstudio: "FL Studio"
};
const extensionTags = ["プラグイン", "アドオン"];
const { elementTypes, classifyElements } = ReferenceAnalysis;
const elementSymbols = { illustration: "✎", cg: "◇", photo: "▣", document: "▤", topic: "#", video: "▶", audio: "♪" };

const byId = id => document.getElementById(id);
const form = byId("reference-form");
const editor = byId("editor");
const removeDialog = byId("remove-dialog");
const search = byId("search");
const sort = byId("sort");
const softwareFilter = byId("software-filter");
const cards = byId("cards");
const dateFormat = new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium" });
const view = { section: "all", source: null, element: null, tag: null, editorId: null, removeId: null };
let references = [];
let tagFilterReferences;
let storageReadable = true;
const analysisState = { controller: null, proposal: null, basis: "" };
const serverReading = window.location.origin === "http://127.0.0.1:4319";
const localFile = window.location.protocol === "file:";
const { origin, pathname } = window.location;
const pagesReader =
  (origin === "https://ref-desk-dev.github.io" && /^\/(?:index\.html)?$/.test(pathname)) ||
  (origin === "https://kai051484moto-dev.github.io" && /^\/REF_DESK\/(?:index\.html)?$/.test(pathname));
const readerOrigin = localFile ? "null" : origin;
let extensionReady = false;
let readerRequestNumber = 0;

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function button(className, content) {
  const node = element("button", className, content);
  node.type = "button";
  return node;
}

function parseLink(value) {
  try {
    const link = new URL(value);
    return ["http:", "https:"].includes(link.protocol) && !link.username && !link.password ? link : null;
  } catch {
    return null;
  }
}

function fromDomain(hostname, domain) {
  return hostname === domain || hostname.endsWith("." + domain);
}

function identifySource(link) {
  const host = link.hostname;
  if (fromDomain(host, "x.com") || fromDomain(host, "twitter.com")) return "x";
  if (fromDomain(host, "youtube.com") || host === "youtu.be") return "youtube";
  if (fromDomain(host, "pinterest.com") || fromDomain(host, "pinterest.jp") || host === "pin.it") return "pinterest";
  return "other";
}

function youtubeId(link) {
  if (identifySource(link) !== "youtube") return null;
  const path = link.pathname.split("/").filter(Boolean);
  const id = link.hostname === "youtu.be" ? path[0] :
    link.searchParams.get("v") || (["shorts", "embed", "live"].includes(path[0]) ? path[1] : null);
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

function linkKey(entry) {
  if (!entry.url) return "reference:" + entry.id;
  const link = new URL(entry.url);
  const video = youtubeId(link);
  if (video) return "youtube:" + video;
  if (entry.source === "x") {
    const post = link.pathname.match(/\/status\/(\d+)(?:\/|$)/);
    if (post) return "x:" + post[1];
  }
  if (entry.source === "pinterest") {
    const pin = link.pathname.match(/\/pin\/(\d+)(?:\/|$)/);
    if (pin) return "pinterest:" + pin[1];
  }
  return link.href;
}

function cleanText(value, limit) {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function splitTags(value) {
  return value.split(/[,、，\n]/).map(tag => tag.trim()).filter(Boolean);
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}

function normalizeReference(value) {
  if (!value || typeof value !== "object") throw new Error("資料の形式を確認してください。");
  const url = cleanText(value.url, 4096);
  const link = parseLink(url);
  if (url && !link) throw new Error("http:// または https:// から始まるURLを入力してください。");
  const title = cleanText(value.title, 160);
  if (!link && !title) throw new Error("元のリンクがない場合は、タイトルを入力してください。");
  const thumbnail = cleanText(value.thumbnail, 4096);
  if (thumbnail && !parseLink(thumbnail)) throw new Error("サムネイルには http:// または https:// の画像URLを入力してください。");
  const tagValues = Array.isArray(value.tags) ? value.tags : splitTags(cleanText(value.tags, 1000));
  const source = link ? identifySource(link) : "other";
  const date = new Date(value.createdAt ?? Date.now());
  const autoElements = value.autoElements === true || !Array.isArray(value.elements);
  const item = {
    id: cleanText(value.id, 100) || makeId(),
    url: link?.href ?? "",
    source,
    title: title || (source === "other" ? link.hostname : sources[source].label + "の資料"),
    category: Object.hasOwn(categories, value.category) ? value.category : "unsorted",
    software: Object.hasOwn(softwareOptions, value.software) ? value.software : "",
    tags: [...new Set(tagValues.map(tag => cleanText(tag, 48)).filter(Boolean))].slice(0, 20),
    notes: cleanText(value.notes, 5000),
    summary: cleanText(value.summary, 2000),
    guidance: cleanText(value.guidance, 3000),
    analysisBasis: cleanText(value.analysisBasis, 180),
    thumbnail: thumbnail ? parseLink(thumbnail).href : "",
    favorite: value.favorite === true,
    createdAt: Number.isFinite(date.getTime()) ? date.toISOString() : new Date().toISOString()
  };
  item.autoElements = autoElements;
  item.elements = autoElements
    ? classifyElements({ ...item, title, path: link?.pathname })
    : Object.keys(elementTypes).filter(key => value.elements.includes(key));
  return item;
}

function showStatus(message, error = false) {
  const status = byId("status");
  status.textContent = message;
  status.classList.toggle("error", error);
  status.hidden = !message;
}

function readStoredReferences() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === null) return [];
  const data = JSON.parse(saved);
  if (!Array.isArray(data)) throw new TypeError("Invalid reference data");
  const items = data.map(normalizeReference);
  if (new Set(items.map(item => item.id)).size !== items.length) throw new TypeError("Duplicate reference IDs");
  return items;
}

function loadReferences() {
  try {
    references = readStoredReferences();
  } catch {
    references = [];
    storageReadable = false;
    showStatus("保存済みのデータを読み込めませんでした。ブラウザーの保存設定を確認してください。", true);
  }
}

function saveReferences(next) {
  if (!storageReadable) throw new Error("保存領域にアクセスできません。ブラウザーの保存設定を確認してください。");
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    throw new Error("資料を保存できませんでした。ブラウザーの保存設定や空き容量を確認してください。");
  }
  references = next;
}

function updateReferences(change) {
  const write = () => {
    let current;
    try {
      if (!storageReadable) throw new Error();
      current = readStoredReferences();
    } catch {
      throw new Error("保存済みの資料を読み取れないため、変更を中断しました。");
    }
    const { next, result } = change(current);
    if (next === current) references = current;
    else saveReferences(next);
    return result;
  };
  return navigator.locks ? navigator.locks.request(STORAGE_KEY, write) : Promise.resolve().then(write);
}

function sourceIcon(source) {
  const icon = element("span", "source-icon", sources[source].symbol);
  icon.setAttribute("aria-hidden", "true");
  return icon;
}

function initializeFilters() {
  for (const [key, label] of Object.entries(softwareOptions)) {
    softwareFilter.add(new Option(label, key));
    byId("editor-software").add(new Option(label, key));
  }
  for (const tag of extensionTags) {
    const preset = button("tag", "#" + tag);
    preset.dataset.tag = tag;
    preset.addEventListener("click", () => {
      const field = form.elements.tags;
      const tags = splitTags(field.value);
      const next = tags.includes(tag) ? tags.filter(value => value !== tag) : [...tags, tag];
      if (next.length > 20 || next.join(", ").length > field.maxLength) return;
      field.value = next.join(", ");
      updateTagPresets();
    });
    byId("editor-tag-presets").append(preset);
  }
  for (const [key, value] of Object.entries(categories)) {
    const entry = button("nav-button");
    const dot = element("span", "category-dot");
    dot.style.setProperty("--dot", value.color);
    dot.setAttribute("aria-hidden", "true");
    entry.dataset.view = key;
    entry.append(dot, document.createTextNode(value.label));
    byId("category-nav").append(entry);
    byId("editor-category").add(new Option(value.label, key));
  }
  for (const [key, value] of Object.entries(sources)) {
    const entry = button("source-filter");
    entry.dataset.source = key;
    entry.append(sourceIcon(key), element("span", "", value.label), element("small"));
    entry.addEventListener("click", () => {
      view.source = view.source === key ? null : key;
      render();
    });
    byId("source-filters").append(entry);
  }
  for (const [key, { label }] of Object.entries(elementTypes)) {
    const entry = button("source-filter");
    entry.dataset.element = key;
    const icon = element("span", "source-icon element-icon", elementSymbols[key]);
    icon.setAttribute("aria-hidden", "true");
    entry.append(icon, element("span", "", label), element("small"));
    entry.addEventListener("click", () => {
      view.element = view.element === key ? null : key;
      render();
    });
    byId("element-filters").append(entry);
    const choice = element("label", "element-option");
    const input = element("input");
    input.type = "checkbox";
    input.name = "elements";
    input.value = key;
    choice.append(input, document.createTextNode(label));
    byId("editor-elements").append(choice);
  }
  for (const entry of document.querySelectorAll("[data-view]")) {
    entry.addEventListener("click", () => {
      view.section = entry.dataset.view;
      view.source = null;
      view.element = null;
      view.tag = null;
      softwareFilter.value = "";
      search.value = "";
      render();
    });
  }
}

function matchingReferences() {
  const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return references.filter(item => {
    if (view.section === "favorites" && !item.favorite) return false;
    if (Object.hasOwn(categories, view.section) && item.category !== view.section) return false;
    if (view.source && item.source !== view.source) return false;
    if (view.element && !item.elements.includes(view.element)) return false;
    if (softwareFilter.value && item.software !== softwareFilter.value) return false;
    if (view.tag && !item.tags.includes(view.tag)) return false;
    const text = [item.title, item.notes, item.summary, item.guidance, item.url, softwareOptions[item.software],
      ...item.elements.map(key => elementTypes[key].label), ...item.tags].join(" ").toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  }).sort((left, right) => {
    if (sort.value === "title") return left.title.localeCompare(right.title, "ja");
    const order = left.createdAt.localeCompare(right.createdAt);
    return sort.value === "oldest" ? order : -order;
  });
}

function externalLink(url, label) {
  const link = element("a", "", label);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function makeTagButton(tag, count) {
  const control = count === undefined ? button("tag", "#" + tag) : button("tag-filter");
  if (count !== undefined) {
    control.append(element("span", "", "#" + tag), element("small", "", count));
    control.setAttribute("aria-label", "#" + tag + "、" + count + " 件");
  }
  control.dataset.tag = tag;
  control.setAttribute("aria-pressed", String(view.tag === tag));
  control.addEventListener("click", () => {
    const insideCard = control.closest(".card");
    view.tag = view.tag === tag ? null : tag;
    render();
    if (insideCard) byId("collection-title").focus();
  });
  return control;
}

function renderTagFilters() {
  const filters = byId("tag-filters");
  if (tagFilterReferences !== references) {
    tagFilterReferences = references;
    const counts = new Map();
    for (const item of references) {
      for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    if (view.tag && !counts.has(view.tag)) view.tag = null;
    const entries = [...counts].sort(([tagA, countA], [tagB, countB]) => countB - countA || tagA.localeCompare(tagB, "ja"));
    filters.replaceChildren(...entries.map(([tag, count]) => makeTagButton(tag, count)));
    byId("tag-filters-empty").hidden = entries.length > 0;
    filters.hidden = entries.length === 0;
  }
  for (const control of filters.children) {
    control.setAttribute("aria-pressed", String(view.tag === control.dataset.tag));
  }
}

function updateTagPresets() {
  const tags = splitTags(form.elements.tags.value);
  for (const control of byId("editor-tag-presets").children) {
    control.setAttribute("aria-pressed", String(tags.includes(control.dataset.tag)));
  }
}

function card(item) {
  const article = element("article", "card");
  article.dataset.id = item.id;
  article.dataset.source = item.source;
  const cover = element("div", "card-cover");
  cover.append(sourceIcon(item.source));
  const video = item.url && youtubeId(new URL(item.url));
  const thumbnail = item.thumbnail || (video ? "https://i.ytimg.com/vi/" + video + "/hqdefault.jpg" : "");
  if (thumbnail) {
    const image = element("img");
    image.alt = "";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => image.remove());
    image.src = thumbnail;
    cover.append(image);
  }
  const body = element("div", "card-body");
  const meta = element("div", "card-meta");
  const date = element("time", "", dateFormat.format(new Date(item.createdAt)));
  date.dateTime = item.createdAt;
  if (item.url) meta.append(element("span", "", sources[item.source].label));
  for (const key of item.elements) meta.append(element("span", "element-badge", elementTypes[key].label));
  if (item.category !== "unsorted" || !item.elements.length) meta.append(element("span", "", categories[item.category].label));
  if (item.software) meta.append(element("span", "", softwareOptions[item.software]));
  meta.append(date);
  const title = element("h3");
  if (item.url) title.append(externalLink(item.url, item.title));
  else title.textContent = item.title;
  body.append(meta, title);
  if (item.notes) body.append(element("p", "card-notes", item.notes));
  if (item.summary || item.guidance) {
    const detail = element("details", "card-analysis");
    detail.append(element("summary", "", "要点・制作の着眼点"));
    if (item.analysisBasis) detail.append(element("p", "card-meta", "参照した範囲　" + item.analysisBasis));
    if (item.summary) detail.append(element("h4", "", "資料の要点"), element("p", "card-notes", item.summary));
    if (item.guidance) detail.append(element("h4", "", "制作の着眼点"), element("p", "card-notes", item.guidance));
    body.append(detail);
  }
  if (item.tags.length) {
    const tags = element("div", "tags");
    tags.append(...item.tags.map(tag => makeTagButton(tag)));
    body.append(tags);
  }
  const footer = element("footer", "card-footer");
  const actions = element("div", "card-actions");
  const favorite = button("icon-button", item.favorite ? "★" : "☆");
  favorite.dataset.action = "favorite";
  favorite.setAttribute("aria-label", "お気に入り");
  favorite.setAttribute("aria-pressed", String(item.favorite));
  favorite.addEventListener("click", () => toggleFavorite(item));
  const edit = button("text-button", "編集");
  edit.dataset.action = "edit";
  edit.addEventListener("click", () => openEditor(item));
  const remove = button("text-button", "削除");
  remove.addEventListener("click", () => {
    view.removeId = item.id;
    byId("remove-name").textContent = item.title;
    removeDialog.returnValue = "";
    removeDialog.showModal();
  });
  actions.append(favorite, edit, remove);
  if (item.url) footer.append(externalLink(item.url, "元の投稿を見る"));
  footer.append(actions);
  article.append(cover, body, footer);
  return article;
}

function render() {
  renderTagFilters();
  for (const entry of document.querySelectorAll("[data-view]")) {
    entry.setAttribute("aria-pressed", String(view.section === entry.dataset.view));
  }
  for (const entry of byId("source-filters").children) {
    const source = entry.dataset.source;
    entry.setAttribute("aria-pressed", String(view.source === source));
    entry.querySelector("small").textContent = references.filter(item => item.source === source).length;
  }
  for (const entry of byId("element-filters").children) {
    const key = entry.dataset.element;
    entry.setAttribute("aria-pressed", String(view.element === key));
    entry.querySelector("small").textContent = references.filter(item => item.elements.includes(key)).length;
  }
  byId("all-count").textContent = references.length;
  byId("favorite-count").textContent = references.filter(item => item.favorite).length;
  const heading = byId("collection-title");
  heading.tabIndex = -1;
  const section = categories[view.section]?.label || (view.section === "favorites" ? "お気に入り" : "すべての資料");
  heading.textContent = [section, view.source && sources[view.source].label, elementTypes[view.element]?.label,
    softwareOptions[softwareFilter.value], view.tag && "#" + view.tag].filter(Boolean).join(" / ");
  const matches = matchingReferences();
  byId("result-count").textContent = matches.length + " 件";
  cards.replaceChildren(...matches.map(card));
  renderEmpty(matches.length);
}

function renderEmpty(count) {
  byId("empty-state").hidden = count > 0;
  if (count) return;
  const noReferences = references.length === 0;
  const filtered = view.section !== "all" || view.source || view.element || view.tag || softwareFilter.value || search.value.trim();
  const reset = filtered && !noReferences;
  byId("empty-title").textContent = noReferences ? "まだ資料がありません" : "該当する資料がありません";
  byId("empty-copy").textContent = reset ? "絞り込み条件を変更すると、ほかの資料を表示できます。" : "気になった投稿や動画のURLを保存しましょう。";
  const action = byId("empty-action");
  action.textContent = reset ? "絞り込みを解除" : "最初の資料を追加";
  action.onclick = reset ? resetFilters : () => openEditor();
}

function resetFilters() {
  softwareFilter.value = "";
  view.section = "all";
  view.source = null;
  view.element = null;
  view.tag = null;
  search.value = "";
  render();
}

function focusCard(id, action) {
  const match = Array.from(cards.children).find(entry => entry.dataset.id === id);
  (match?.querySelector('[data-action="' + action + '"]') ?? byId("collection-title")).focus();
}

async function toggleFavorite(item) {
  try {
    await updateReferences(current => ({
      next: current.map(entry => entry.id === item.id ? { ...entry, favorite: !entry.favorite } : entry)
    }));
    render();
    focusCard(item.id, "favorite");
  } catch (error) {
    showStatus(error.message, true);
  }
}

function updateSourceHint() {
  const link = parseLink(form.elements.url.value.trim());
  byId("source-hint").textContent = link ? "出典は「" + sources[identifySource(link)].label + "」です。" : "リンクがない場合は、タイトルを入力してください。";
}

function setEditorElements(elements) {
  for (const input of byId("editor-elements").querySelectorAll("input")) {
    input.checked = elements.includes(input.value);
  }
}

function updateEditorElements() {
  if (!byId("auto-elements").checked) return;
  const fields = form.elements;
  const link = parseLink(fields.url.value.trim());
  setEditorElements(classifyElements({
    title: fields.title.value, tags: fields.tags.value, notes: fields.notes.value, summary: fields.summary.value,
    category: fields.category.value, software: fields.software.value, source: link && identifySource(link), path: link?.pathname
  }));
}

function openEditor(item) {
  form.reset();
  clearAnalysisProposal();
  byId("analysis-input").value = "";
  byId("analysis-tools").open = false;
  byId("analysis-fields").open = Boolean(item?.summary || item?.guidance);
  analysisState.basis = item?.analysisBasis || "";
  updateReaderMode();
  view.editorId = item?.id ?? null;
  byId("editor-title").textContent = item ? "資料を編集" : "資料を追加";
  byId("form-error").hidden = true;
  form.elements.category.value = item?.category ?? (Object.hasOwn(categories, view.section) ? view.section : "unsorted");
  form.elements.software.value = item?.software ?? softwareFilter.value;
  if (item) {
    for (const field of ["url", "title", "notes", "thumbnail", "summary", "guidance"]) form.elements[field].value = item[field];
    form.elements.tags.value = item.tags.join(", ");
  }
  byId("auto-elements").checked = item?.autoElements ?? true;
  setEditorElements(item?.elements ?? []);
  updateEditorElements();
  updateSourceHint();
  updateTagPresets();
  editor.showModal();
}

async function submitReference(event) {
  event.preventDefault();
  const editingId = view.editorId;
  const data = new FormData(form);
  const fields = Object.fromEntries(data);
  fields.autoElements = byId("auto-elements").checked;
  fields.elements = data.getAll("elements");
  const analysisBasis = fields.summary.trim() || fields.guidance.trim() ? analysisState.basis : "";
  try {
    const item = await updateReferences(current => {
      const previous = current.find(entry => entry.id === editingId);
      if (editingId && !previous) throw new Error("編集中の資料が見つかりません。");
      const item = normalizeReference({ ...previous, ...fields, analysisBasis });
      if (item.url && current.some(entry => entry.id !== item.id && linkKey(entry) === linkKey(item))) {
        throw new Error("この投稿や動画はすでに登録されています。");
      }
      return {
        next: previous ? current.map(entry => entry.id === item.id ? item : entry) : [item, ...current],
        result: item
      };
    });
    editor.close();
    if (editingId) render();
    else resetFilters();
    showStatus(editingId ? "資料を更新しました。" : "資料を追加しました。");
    focusCard(item.id, "edit");
  } catch (error) {
    const message = byId("form-error");
    message.textContent = error.message;
    message.hidden = false;
  }
}

function clearAnalysisProposal() {
  analysisState.controller?.abort();
  analysisState.controller = null;
  analysisState.proposal = null;
  byId("run-analysis").disabled = false;
  byId("analysis-proposal").hidden = true;
  byId("analysis-status").textContent = "";
}

function requestReader(action, url, signal) {
  const id = Date.now().toString(36) + "-" + (++readerRequestNumber);
  return new Promise((resolve, reject) => {
    function finish(error, result) {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      signal?.removeEventListener("abort", cancel);
      if (error) reject(new Error(error));
      else resolve(result);
    }
    function receive(event) {
      const message = event.data;
      if (event.source !== window || event.origin !== readerOrigin ||
          message?.type !== "ref-desk-reader-response" || message.id !== id) return;
      finish(message.response?.error, message.response);
    }
    function cancel() {
      finish("読み取りをキャンセルしました。");
    }
    const timer = setTimeout(() => finish("Edgeの公開資料リーダーに接続できませんでした。"), action === "ping" ? 1800 : 14500);
    if (signal?.aborted) {
      cancel();
      return;
    }
    signal?.addEventListener("abort", cancel, { once: true });
    window.addEventListener("message", receive);
    window.postMessage({ type: "ref-desk-reader-request", id, action, url }, localFile ? "*" : readerOrigin);
  });
}

function updateReaderMode() {
  const ready = serverReading || extensionReady;
  byId("reader-setup").hidden = ready || !(localFile || pagesReader);
  byId("reader-file-permission").hidden = !localFile;
  byId("analysis-mode").textContent = ready
    ? "URLから公開テキストを読み取れます。動画は説明欄が対象です。本文や字幕を貼り付けると、その文章を優先します。"
    : "公開URLの自動読み取りを使うには、Edgeで初回設定が必要です。本文・字幕の貼り付け解析はすぐ使えます。";
}

async function readSource(url, signal) {
  if (serverReading) {
    const response = await fetch("/api/read?url=" + encodeURIComponent(url.href), {
      signal,
      headers: { "X-Ref-Desk": "read" }
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "公開テキストを取得できませんでした。");
    return result;
  }
  if (!(localFile || pagesReader) || !extensionReady) {
    byId("reader-setup").open = localFile || pagesReader;
    throw new Error("URLを自動で読み取るには、Edgeの初回設定を行ってください。");
  }
  const response = await requestReader("read", url.href, signal);
  if (!response?.result) throw new Error("Edgeの公開資料リーダーから結果が届きませんでした。");
  return response.result;
}

async function runAnalysis() {
  clearAnalysisProposal();
  const signalSource = new AbortController();
  analysisState.controller = signalSource;
  const status = byId("analysis-status");
  const supplied = byId("analysis-input").value.trim();
  const title = form.elements.title.value.trim();
  const url = parseLink(form.elements.url.value.trim());
  const isVideo = url && identifySource(url) === "youtube";
  let data = {};
  let fetchMessage = "";
  byId("run-analysis").disabled = true;
  try {
    if (!supplied && url) {
      status.textContent = "公開テキストを取得しています…";
      try {
        data = await readSource(url, signalSource.signal);
        if (signalSource.signal.aborted) return;
      } catch (error) {
        if (signalSource.signal.aborted) return;
        fetchMessage = error instanceof TypeError ? "公開テキストを取得できませんでした。" : error.message;
      }
    }
    if (!supplied && !data.title && !data.description && !data.body && !title) {
      status.textContent = fetchMessage || "URL読み取りで取得できる公開テキスト、または貼り付けた本文・字幕が必要です。";
      return;
    }
    const proposal = ReferenceAnalysis.analyze({ ...data, title: data.title || title, supplied });
    analysisState.proposal = { ...proposal, title: data.title || "", thumbnail: data.thumbnail || "" };
    byId("proposal-classification").textContent =
      "ジャンル候補　" + categories[proposal.category].label +
      "\n要素候補　" + (proposal.elements.map(key => elementTypes[key].label).join("、") || "なし") +
      "\nソフト候補　" + (softwareOptions[proposal.software] || "なし") +
      "\nタグ候補　" + (proposal.tags.join("、") || "なし");
    byId("proposal-summary").textContent = "要点　" + proposal.summary;
    byId("proposal-guidance").textContent = "制作の着眼点\n" + proposal.guidance;
    byId("analysis-proposal").hidden = false;
    const scopeNote = isVideo && !supplied ? "映像・音声の内容を文章から分析する場合は、字幕や文字起こしを貼り付けてください。" : "";
    status.textContent = [fetchMessage, "参照した範囲　" + proposal.basis, scopeNote].filter(Boolean).join("\n");
  } finally {
    if (analysisState.controller === signalSource) {
      analysisState.controller = null;
      byId("run-analysis").disabled = false;
    }
  }
}

function applyAnalysis() {
  const proposal = analysisState.proposal;
  if (!proposal) return;
  const fields = form.elements;
  if (!fields.title.value.trim()) fields.title.value = proposal.title;
  if (!fields.thumbnail.value.trim() && parseLink(proposal.thumbnail)) fields.thumbnail.value = proposal.thumbnail;
  if (proposal.category !== "unsorted") fields.category.value = proposal.category;
  if (proposal.software && !fields.software.value) fields.software.value = proposal.software;
  const existingTags = splitTags(fields.tags.value);
  fields.tags.value = [...new Set([...existingTags, ...proposal.tags])].slice(0, 20).join(", ");
  updateTagPresets();
  fields.summary.value = proposal.summary;
  fields.guidance.value = proposal.guidance;
  if (byId("auto-elements").checked) {
    updateEditorElements();
    const inputs = Array.from(byId("editor-elements").querySelectorAll("input"));
    const automatic = inputs.filter(input => input.checked).map(input => input.value);
    const additions = proposal.elements.filter(key => !automatic.includes(key));
    if (additions.length) {
      setEditorElements([...automatic, ...additions]);
      byId("auto-elements").checked = false;
    }
  }
  analysisState.basis = proposal.basis;
  byId("analysis-fields").open = true;
  byId("analysis-status").textContent = "編集欄に反映しました。内容を確認し、「保存する」を押してください。";
}

async function deleteReference() {
  const id = view.removeId;
  view.removeId = null;
  if (removeDialog.returnValue !== "remove") return;
  try {
    await updateReferences(current => ({ next: current.filter(item => item.id !== id) }));
    render();
    showStatus("資料を削除しました。");
    byId("collection-title").focus();
  } catch (error) {
    showStatus(error.message, true);
  }
}

function exportReferences() {
  if (!storageReadable) {
    showStatus("保存済みの資料を読み込めなかったため、書き出せませんでした。", true);
    return;
  }
  const data = JSON.stringify({ version: 1, references }, null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  const download = element("a");
  download.href = url;
  download.download = "ref-desk-backup.json";
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showStatus(references.length + " 件の資料を書き出しました。");
}

async function importReferences(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const result = await mergeBackupText(await file.text());
    resetFilters();
    showStatus(importResultMessage(result));
  } catch (error) {
    showStatus(error.message, true);
  }
}

async function mergeBackupText(text) {
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("JSONの構文が正しくありません。");
  }
  if (data?.version !== 1 || !Array.isArray(data.references)) {
    throw new Error("バックアップ形式が違います。REF DESK の version 1 のJSONを使ってください。");
  }
  const imported = data.references.map((entry, index) => {
    try {
      return normalizeReference(entry);
    } catch (error) {
      throw new Error((index + 1) + "件目の資料を読み込めません。 " + error.message);
    }
  });
  return updateReferences(current => {
    const known = new Set(current.map(linkKey));
    const ids = new Set(current.map(item => item.id));
    const additions = [];
    for (const item of imported) {
      const key = linkKey(item);
      if (known.has(key)) continue;
      while (ids.has(item.id)) item.id = makeId();
      known.add(key);
      ids.add(item.id);
      additions.push(item);
    }
    return {
      next: additions.length ? [...additions, ...current] : current,
      result: { added: additions.length, skipped: imported.length - additions.length }
    };
  });
}

function importResultMessage({ added, skipped }) {
  return added + " 件を読み込みました。重複 " + skipped + " 件。";
}

window.addEventListener("storage", event => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  storageReadable = true;
  references = [];
  loadReferences();
  render();
});
form.elements.url.addEventListener("input", () => {
  updateSourceHint();
  clearAnalysisProposal();
});
byId("analysis-input").addEventListener("input", clearAnalysisProposal);
byId("run-analysis").addEventListener("click", runAnalysis);
byId("apply-analysis").addEventListener("click", applyAnalysis);
editor.addEventListener("close", clearAnalysisProposal);
if (localFile || pagesReader) {
  requestReader("ping").then(response => {
    extensionReady = response?.connected === true;
    updateReaderMode();
  }).catch(updateReaderMode);
}
form.addEventListener("submit", submitReference);
byId("add-reference").addEventListener("click", () => openEditor());
for (const control of document.querySelectorAll("[data-close]")) {
  control.addEventListener("click", () => byId(control.dataset.close).close());
}
removeDialog.addEventListener("close", deleteReference);
search.addEventListener("input", render);
sort.addEventListener("change", render);
softwareFilter.addEventListener("change", render);
form.elements.tags.addEventListener("input", updateTagPresets);
form.addEventListener("input", event => {
  if (event.target.name === "elements") byId("auto-elements").checked = false;
  updateEditorElements();
});
byId("export-button").addEventListener("click", exportReferences);
byId("import-button").addEventListener("click", () => byId("import-file").click());
byId("import-file").addEventListener("change", importReferences);

loadReferences();
initializeFilters();
render();

(function initializeDiscovery() {
  const plugin = ["プラグイン", "プラグイン 使い方", "plugin tutorial"];
  const addon = ["アドオン", "アドオン 使い方", "add-on tutorial"];
  const discoveryGuides = {
    maya: {
      prefix: "Maya",
      example: "オフロード車",
      topics: [
        ["モデリング", "モデリング チュートリアル", "3D modeling tutorial"],
        ["トポロジー", "トポロジー ワイヤーフレーム", "topology wireframe breakdown"],
        ["イメージプレーン", "イメージプレーン 三面図", "image plane orthographic reference"],
        ["UV・質感", "UV展開 テクスチャ", "UV mapping texturing workflow"],
        ["ライティング", "Arnold ライティング 作例", "Arnold lighting breakdown"],
        ["タイヤ溝の画像", "オフロード タイヤ トレッド 模様 真上", "off road tire tread pattern top view", false],
        plugin
      ],
      resources: [
        ["Maya Quick Start Guide", "Autodesk", "モデリング、アニメーション、Arnoldレンダリングの学習資料。", "https://www.autodesk.com/learn/ondemand/curated/maya-quick-start-guide"],
        ["Maya Learning Channel", "Autodesk / YouTube", "Mayaの操作や制作工程を動画で確認。", "https://www.youtube.com/channel/UCHmAXsicpLK2EHMZo5_BtDA"],
        ["Poly Haven", "3D素材・実写テクスチャ", "質感の比較に使えるテクスチャやHDRI、3Dモデル。", "https://polyhaven.com/all"]
      ]
    },
    blender: {
      prefix: "Blender",
      example: "プロシージャルな建物",
      topics: [
        ["モデリング", "モデリング チュートリアル", "modeling tutorial"],
        ["Geometry Nodes", "ジオメトリノード チュートリアル", "geometry nodes tutorial"],
        ["シェーダー", "シェーダーノード 質感", "shader nodes material breakdown"],
        ["アニメーション", "リギング アニメーション", "rigging animation workflow"],
        addon
      ],
      resources: [
        ["Poly Haven", "3D素材・実写テクスチャ", "質感の比較に使えるテクスチャやHDRI、3Dモデル。", "https://polyhaven.com/all"]
      ]
    },
    ai: {
      prefix: "Adobe Illustrator",
      example: "観光マップ",
      topics: [
        ["ベクター画像", "ベクターイラスト チュートリアル", "vector illustration tutorial"],
        ["パスと図形", "ペンツール パスファインダー", "pen tool pathfinder tutorial"],
        ["ロゴ・文字", "ロゴデザイン 文字組み", "logo design typography"],
        ["入稿・書き出し", "印刷 入稿 データ設定", "print production export workflow"],
        plugin
      ],
      resources: [
        ["Illustratorのチュートリアル", "Adobe Learn", "パスや図形など、Illustratorの制作手順を学ぶ。", "https://www.adobe.com/learn/illustrator"]
      ]
    },
    ae: {
      prefix: "After Effects",
      example: "観光CM",
      topics: [
        ["文字アニメーション", "タイポグラフィ アニメーション", "kinetic typography tutorial"],
        ["画面転換", "トランジション モーショングラフィックス", "motion graphics transition breakdown"],
        ["動きの緩急", "グラフエディター イージング", "graph editor easing tutorial"],
        ["図形の動き", "シェイプレイヤー アニメーション", "shape layer animation tutorial"],
        ["合成・トラッキング", "トラッキング 合成 チュートリアル", "tracking compositing tutorial"],
        ["CM・タイトル作例", "CM タイトル モーションデザイン 作例", "commercial title sequence motion design", false],
        plugin
      ],
      resources: [
        ["After Effectsの基本操作", "アドビ公式 / YouTube", "日本語で、基本操作からアニメーション制作まで。", "https://www.youtube.com/watch?v=pc3MoF0_TnE"],
        ["文字を動かすチュートリアル", "Adobe Learn", "テキストとキーフレームの作例。", "https://www.adobe.com/learn/after-effects/web/creating-animating-text"],
        ["Motionographer Quickies", "モーションデザイン作例", "タイトルや広告などの映像を探す入口。", "https://motionographer.com/quickie/"]
      ]
    },
    procreate: {
      prefix: "Procreate",
      example: "夕暮れの商店街",
      topics: [
        ["ブラシ・線画", "ブラシ 線画 チュートリアル", "brushes line art tutorial"],
        ["ポーズ", "人物 ポーズ ジェスチャードローイング", "figure gesture drawing pose reference", false],
        ["構図", "イラスト 構図 作例", "illustration composition thumbnails", false],
        ["光と色", "イラスト 光と影 配色", "illustration color and lighting study"],
        ["背景美術", "背景美術 コンセプトアート", "environment concept art"],
        ["キャラクターデザイン", "キャラクターデザイン 設定画 三面図", "character design turnaround sheet"]
      ],
      resources: [
        ["Procreate Handbook", "Procreate公式", "ブラシ、レイヤー、描画ガイドなどの機能を調べる。", "https://help.procreate.com/procreate/handbook/introduction"],
        ["Line of Action", "ポーズの練習", "写真を見ながら人物の動きや重心を描く練習。", "https://line-of-action.com/learn-to-draw"],
        ["ArtStation", "背景・キャラクター作例", "クリエイターの作品を見て背景やキャラクターの表現を比較。", "https://www.artstation.com/?view=Schedule"]
      ]
    },
    flstudio: {
      prefix: "FL Studio",
      example: "映像用アンビエントBGM",
      topics: [
        ["作曲・打ち込み", "作曲 ピアノロール チュートリアル", "music production piano roll tutorial"],
        ["編曲", "プレイリスト アレンジ", "playlist arrangement workflow"],
        ["ミックス", "ミキサー EQ コンプレッサー", "mixing EQ compressor tutorial"],
        ["音作り", "シンセ 音作り サウンドデザイン", "synthesis sound design tutorial"],
        ["VSTプラグイン", "VST プラグイン 使い方", "VST plugin tutorial"]
      ],
      resources: [
        ["FL Studioの基本ワークフロー", "Image-Line公式", "打ち込み・編曲・ミックス・書き出しの流れを確認する。", "https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/basics_workflow.htm"]
      ]
    }
  };
  const sites = [
    ["YouTube", "https://www.youtube.com/results", "search_query"],
    ["Pinterest", "https://www.pinterest.com/search/pins/", "q"],
    ["X", "https://x.com/search", "q"],
    ["Google 画像", "https://www.google.com/search?tbm=isch", "q"],
    ["ArtStationの作品", "https://www.google.com/search", "q", "site:artstation.com"]
  ];
  const panel = byId("discovery");
  const form = panel.querySelector("#discovery-form");
  const topics = panel.querySelector("#discovery-topics");
  const keyword = panel.querySelector("#discovery-keyword");
  let activeTopic = 0;

  for (const [key, label] of Object.entries(softwareOptions)) {
    const control = element("label", "discovery-option");
    const input = element("input");
    input.type = "radio";
    input.name = "category";
    input.value = key;
    input.checked = key === "maya";
    control.append(input, element("span", "", label));
    byId("discovery-software").append(control);
  }

  function selected(name) {
    return form.elements.namedItem(name).value;
  }

  function searchTerms(category, topic, language, extra) {
    const [, japanese, english, includePrefix = true] = category.topics[topic];
    return [includePrefix ? category.prefix : "", language === "en" ? english : japanese, extra.trim()]
      .filter(Boolean).join(" ");
  }

  function makeUrl(base, parameter, query) {
    const url = new URL(base);
    url.searchParams.set(parameter, query);
    return url.href;
  }

  function externalLink(label, url, className) {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = className;
    link.textContent = label;
    return link;
  }

  function currentQuery() {
    return searchTerms(discoveryGuides[selected("category")], activeTopic, selected("language"), keyword.value);
  }

  function updateSearchLinks() {
    const query = currentQuery();
    panel.querySelector("#discovery-preview").textContent = "検索語　" + query;
    const destinations = sites.map(([label, base, parameter, filter]) => {
      return externalLink(label, makeUrl(base, parameter, filter ? filter + " " + query : query), "discovery-destination");
    });
    panel.querySelector("#discovery-destinations").replaceChildren(...destinations);
    for (const [index, entry] of Array.from(topics.children).entries()) {
      entry.setAttribute("aria-pressed", String(index === activeTopic));
    }
  }

  function renderCategory() {
    const category = discoveryGuides[selected("category")];
    keyword.placeholder = "追加キーワード（例：" + category.example + "）";
    topics.replaceChildren(...category.topics.map(([label], index) => {
      const entry = document.createElement("button");
      entry.type = "button";
      entry.className = "discovery-topic";
      entry.textContent = label;
      entry.addEventListener("click", () => {
        activeTopic = index;
        updateSearchLinks();
      });
      return entry;
    }));
    panel.querySelector("#discovery-resources").replaceChildren(...category.resources.map(([title, source, description, url]) => {
      const link = externalLink("", url, "discovery-card");
      const name = document.createElement("strong");
      const credit = document.createElement("small");
      const summary = document.createElement("p");
      name.textContent = title;
      credit.textContent = source;
      summary.textContent = description;
      link.append(credit, name, summary);
      return link;
    }));
    updateSearchLinks();
  }

  form.addEventListener("change", event => {
    if (event.target.name === "category") {
      activeTopic = 0;
      renderCategory();
    } else {
      updateSearchLinks();
    }
  });
  keyword.addEventListener("input", updateSearchLinks);
  form.addEventListener("submit", event => {
    event.preventDefault();
    const link = externalLink("", makeUrl("https://www.google.com/search", "q", currentQuery()), "");
    link.click();
  });
  renderCategory();
})();
