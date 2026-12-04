"use strict";

const ReferenceAnalysis = (() => {
  const software = [
    ["maya", "cg", /\bmaya\b|Autodesk Maya/i],
    ["blender", "cg", /\bblender\b|ブレンダー/i],
    ["ai", "design", /\billustrator\b|アドビ\s*イラストレーター/i],
    ["ae", "animation", /after\s*effects|アフターエフェクツ|\baep?\b/i],
    ["procreate", "illustration", /\bprocreate\b|プロクリエイト/i],
    ["flstudio", "music", /\bfl\s*studio\b|フルーティー\s*ループス/i]
  ];
  const extensionTopics = [
    ["プラグイン", /プラグイン|\bplug[\s-]?ins?\b|\bvst[23i]?\b/i],
    ["アドオン", /アドオン|\badd[\s-]?ons?\b/i]
  ];
  const topics = [
    ["cg", "Maya", /\bmaya\b/i, "工程の前後で形状やシェーディングがどう変わるかを比較する。"],
    ["cg", "モデリング", /modeling|modelling|モデリング|造形/i, "まずシルエットと大きな面の分け方を見て、細部を加える順番を整理する。"],
    ["cg", "トポロジー", /topology|retopology|wireframe|トポロジー|ワイヤーフレーム/i, "曲面や可動部でエッジの流れと面の密度がどう変わるかを確認する。"],
    ["cg", "UV・テクスチャ", /\buv\b|texture|テクスチャ|質感|アンラップ/i, "UVの継ぎ目が見えにくい位置と、素材ごとの色・粗さの違いに注目する。"],
    ["cg", "ライティング", /arnold|\blighting\b|ライティング|レンダリング/i, "主光源の方向、影の硬さ、背景との明暗差をそれぞれ確認する。"],
    ["animation", "After Effects", /after\s*effects|アフターエフェクツ|\baep?\b/i, "素材を動かすレイヤーと、画面全体に効果を加えるレイヤーを分けて見る。"],
    ["animation", "モーショングラフィックス", /motion\s*(graphics|design)|モーション(グラフィックス|デザイン)|キネティック/i, "画面内で最初に視線が止まる位置と、次に視線が誘導される位置を追う。"],
    ["animation", "タイポグラフィ", /typography|text\s*animat|タイポグラフィ|文字アニメ/i, "文字の登場順、止まって読める時間、文字の移動とカットの同期を見る。"],
    ["animation", "イージング", /easing|keyframe|グラフエディタ|キーフレーム|イージング/i, "動き始め・中間・停止直前を見比べて、変化が急な区間と緩い区間を分ける。"],
    ["animation", "画面転換・合成", /transition|compositing|match cut|トランジション|画面転換|合成/i, "切り替えの前後で位置・明るさ・動く方向のどれがつながっているかを見る。"],
    ["illustration", "ポーズ", /gesture\s*drawing|figure\s*drawing|ポーズ|人体|クロッキー/i, "輪郭を写す前に、体の軸・重心・肩と腰の傾きを確認する。"],
    ["illustration", "構図", /composition|構図|視線誘導/i, "明暗を大きく二、三段階に分け、主役に視線を集めている配置を探す。"],
    ["illustration", "光と色", /color\s*(palette|study)|色彩|配色|色調|光と影/i, "明度差と色相差を分けて、光が当たる面と影の色を比較する。"],
    ["illustration", "背景美術", /environment\s*(concept|art)|background\s*art|背景美術|背景イラスト/i, "前景・中景・遠景の重なりと、遠ざかるにつれて変わるコントラストを見る。"],
    ["illustration", "キャラクターデザイン", /character\s*design|キャラクター(デザイン|設定)|立ち絵/i, "外形、衣装、小物が人物の役割や性格をどう伝えるかを見る。"],
    ["illustration", "イラスト", /illustration|digital\s*painting|デジタルイラスト|イラスト/i, "線の強弱、塗りの境界、見せたい箇所への描き込みの集中を確認する。"],
    ["design", "グラフィックデザイン", /graphic\s*design|グラフィックデザイン|紙面デザイン|ロゴデザイン/i, "余白、情報の大きさ、揃え方を見て、読む順序を作っている手がかりを探す。"],
    ["music", "音楽・効果音", /sound\s*design|sound\s*effect|効果音|\bBGM\b|作曲/i, "音の開始点・余韻・無音区間を、画面上の動きやカットと照らし合わせる。"],
    ["research", "論文・研究", /論文|学術|先行研究|研究(手法|方法|テーマ|結果|発表)|\b(?:thesis|dissertation|literature review|research paper)\b/i, "研究の問い、検証方法、結果と限界を整理し、自分のテーマに活かせる箇所を確認する。"],
    ["career", "就活", /就活|就職活動|新卒採用|企業研究|自己分析|職務経歴書|エントリーシート|面接|\b(?:job search|job interview|job application|cover letter)\b/i, "応募先が重視する経験やスキルを確認し、作品や制作工程で示せる具体例を探す。"]
  ];

  function cleanTranscript(value) {
    return String(value || "").split(/\r?\n/)
      .filter(line => !/^\s*(WEBVTT\b|Kind:|Language:)/i.test(line) && !/-->/.test(line) && !/^\s*\d+\s*$/.test(line))
      .map(line => line.replace(/<\/?(?:c[.\w-]*|v\b[^>]*|i|b|u|lang\b[^>]*|\d[\d:.]*)>/gi, "").trim())
      .filter(Boolean).filter((line, index, lines) => line !== lines[index - 1]).join("\n").slice(0, 15000);
  }

  const elementTypes = {
    illustration: { label: "イラスト", pattern: /イラスト(?!レーター)|立ち絵|線画|クロッキー|絵コンテ|\billustrations?\b|digital[ -]painting|concept[ -]art/i },
    cg: { label: "CG", pattern: /\b(?:3d(?:cg)?|cg|cgi)\b|モデリング|レンダリング|トポロジー|\b(?:rendering|topology|wireframe)\b/i },
    photo: { label: "写真", pattern: /写真|フォトグラフィー|\bphotos?\b|\bphotograph(?:s|y)?\b/i, file: /\.(?:dng|cr2|cr3|nef|arw|raf)$/i },
    document: { label: "資料", pattern: /資料|図解|手順書|マニュアル|チュートリアル|論文|\b(?:pdf|manual|tutorial|documentation|guide)\b/i, file: /\.(?:pdf|docx?|pptx?|xlsx?)$/i },
    topic: { label: "トピック", pattern: /トピック|話題|ニュース|議論|考察|新機能|アップデート|\b(?:news|discussion|announcement|changelog)\b/i },
    video: { label: "映像", pattern: /映像|動画|アニメーション|モーショングラフィックス|\b(?:videos?|animation|motion graphics)\b/i, file: /\.(?:mp4|mov|webm|mkv)$/i },
    audio: { label: "音声・音楽", pattern: /音声|音楽|効果音|\b(?:music|audio|sound effects?|BGM)\b/i, file: /\.(?:mp3|wav|flac|m4a|ogg)$/i }
  };

  function classifyElements({ title, tags, notes, summary, category, software: app, source, path } = {}) {
    const meaningfulTitle = /^(?:X|YouTube|Pinterest)の資料$/.test(title) ? "" : title;
    const text = [meaningfulTitle, Array.isArray(tags) ? tags.join(" ") : tags, notes, summary].join(" ");
    const hints = { animation: "video", music: "audio", illustration: "illustration", cg: "cg" };
    const appHints = { maya: "cg", blender: "cg", procreate: "illustration", ae: "video", flstudio: "audio" };
    return Object.entries(elementTypes)
      .filter(([key, type]) => hints[category] === key || appHints[app] === key ||
        (source === "youtube" && key === "video") || type.pattern.test(text) || (path && type.file?.test(path)))
      .map(([key]) => key);
  }

  function analyze({ title = "", description = "", body = "", supplied = "", scope = "" }) {
    const pasted = cleanTranscript(supplied);
    const text = pasted || body || description;
    const fullText = title + "\n" + text;
    const detectedSoftware = software.find(([, , pattern]) => pattern.test(title)) ||
      software.find(([, , pattern]) => pattern.test(text));
    const detectedExtensions = extensionTopics.filter(([, pattern]) => pattern.test(fullText)).map(([tag]) => tag);
    const matched = topics.filter(([, , pattern]) => pattern.test(fullText));
    const ranked = matched.map(topic => ({ topic, score: topic[2].test(title) ? 3 : 1 }))
      .sort((left, right) => right.score - left.score);
    const scores = new Map();
    for (const { topic: [category], score } of ranked) scores.set(category, (scores.get(category) || 0) + score);
    const category = [...scores].sort((left, right) => right[1] - left[1])[0]?.[0] || detectedSoftware?.[1] || "unsorted";
    const highlights = ranked.filter(({ topic }) => topic[0] === category).slice(0, 3);
    const sentences = [...new Set(text.split(/\n+|(?<=[。！？!?])|(?<=\.)\s+/)
      .map(sentence => sentence.replace(/https?:\/\/\S+/g, "").trim())
      .filter(sentence => sentence.length > 10))];
    const keySentences = sentences.map((sentence, i) => ({
      sentence,
      i,
      relevance: highlights.filter(({ topic }) => topic[2].test(sentence)).length
    })).sort((left, right) => right.relevance - left.relevance || left.i - right.i).slice(0, 3)
      .sort((left, right) => left.i - right.i);
    const summary = keySentences.length
      ? keySentences.map(({ sentence }) => sentence.length > 195 ? sentence.slice(0, 195) + "…" : sentence).join("\n")
      : text.trim().slice(0, 360) || (title ? "取得できた情報はタイトル「" + title + "」です。" : "");
    const guidance = highlights.length
      ? highlights.map(({ topic }) => "・" + topic[1] + "：" + topic[3]).join("\n")
      : detectedExtensions.length
        ? "対応ソフトとバージョン、追加される機能、制作工程のどこで使うかを確認する。"
        : "本文から制作テーマを特定できませんでした。制作に取り入れたい箇所や工程を確認し、ジャンルとタグを設定してください。";
    return {
      category,
      software: detectedSoftware?.[0] || "",
      elements: classifyElements({ title, summary: text, category, software: detectedSoftware?.[0] }),
      tags: [...detectedExtensions, ...ranked.map(({ topic }) => topic[1])].slice(0, 8),
      summary,
      guidance,
      basis: pasted ? "貼り付けた本文・字幕" : scope || "入力したタイトル"
    };
  }

  return { analyze, cleanTranscript, classifyElements, elementTypes };
})();
