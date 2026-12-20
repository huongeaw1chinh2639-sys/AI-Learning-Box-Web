// Use fixed assets only. No inference endpoint or API credentials.
const base = new URL("./", self.location.href).href;
async function readSource(url, limit) {
  if (new URL(url).protocol !== "https:") throw Error("https");
  const response = await fetch(url, {credentials:"omit", referrerPolicy:"no-referrer", cache:"no-store"});
  if (!response.ok || !response.body || /html|json/i.test(response.headers.get("content-type"))) throw Error("format");
  const reader = response.body.getReader();
  let length = 0;
  const chunks = [];
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw Error("size");
    }
    chunks.push(value);
  }
  postMessage({file:new Blob(chunks)});
}

self.onmessage = async ({data}) => {
  if (data.url) {
    try { await readSource(data.url, data.limit); }
    catch (e) { postMessage({error:e.message === "size" ? "文件过大，请裁剪后再试。" :
      "无法读取该直链。请确认链接公开且允许跨域读取，或选择已保存的本地文件。"}); }
    return;
  }
  let loaded = false;
  try {
    const {pipeline,env} = await import(base + "speech/transformers.min.js");
    env.allowRemoteModels = false;
    env.localModelPath = base;
    env.backends.onnx.wasm.wasmPaths = base + "speech/";
    env.backends.onnx.wasm.numThreads = 1;
    const bytes = new Map();
    let last = 0;
    const transcribe = await pipeline("automatic-speech-recognition", "speech", {
      quantized:true,
      progress_callback(p) {
        if (p.status !== "progress") return;
        bytes.set(p.file, p.loaded);
        const mb = Math.floor([...bytes.values()].reduce((a,b) => a+b,0) / 1048576);
        if (mb > last) {
          postMessage({status:"正在加载语音模型，已读取 " + mb + " MB…"});
          last = mb;
        }
      }
    });
    loaded = true;
    postMessage({status:"正在此设备上转录，请保持页面打开…"});
    const result = await transcribe(data.audio, {
      language:"chinese", task:"transcribe", chunk_length_s:25, stride_length_s:4,
      return_timestamps:true
    });
    const text = result.text.trim();
    if (!text) throw Error("empty");
    postMessage({text});
  } catch (e) {
    console.warn("Speech worker", e.message);
    postMessage({error:loaded ? "未能完成转录，请确认有清晰人声或使用较短片段。" :
      "语音模型加载失败，请检查网络和可用内存，或使用本机完整版。"});
  }
};
