// Request a user-selected browser tab. Only audio enters the recorder.
function canRecordTab() {
  return !!navigator.mediaDevices?.getDisplayMedia && !!window.MediaRecorder?.isTypeSupported("audio/webm;codecs=opus");
}
async function recordTab(onReady) {
  let stream, timer;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video:{displaySurface:"browser"}, audio:true, selfBrowserSurface:"exclude",
      systemAudio:"exclude", surfaceSwitching:"exclude", monitorTypeSurfaces:"exclude"
    });
    const video = stream.getVideoTracks()[0];
    const audio = stream.getAudioTracks()[0];
    if (video?.getSettings().displaySurface !== "browser" || !audio)
      throw Error("请选择正在播放作品的浏览器标签页，并勾选「分享标签页音频」。");
    const rec = new MediaRecorder(new MediaStream([audio]), {mimeType:"audio/webm;codecs=opus"});
    const chunks = [];
    await new Promise((resolve,reject) => {
      function stop() { if (rec.state !== "inactive") rec.stop(); }
      video.onended = audio.onended = stop;
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = resolve;
      rec.onerror = () => reject(Error("录音中断，请重试。"));
      rec.start(1000);
      timer = setTimeout(stop, 600000);
      onReady(stop);
    });
    if (!chunks.length) throw Error("没有录到声音，请确认视频正在播放。");
    return new File(chunks, ["标签页录音-",Date.now(),".webm"].join(""), {type:"audio/webm"});
  } catch (e) {
    if (e instanceof DOMException) throw Error("未能录音。请允许分享有声音的视频标签页，或选用本地文件。");
    throw e;
  } finally {
    clearTimeout(timer);
    stream?.getTracks().forEach(track => track.stop());
  }
}

function directKind(parsed) {
  if (parsed.protocol !== "https:" || location.protocol === "file:") return "";
  if (/\.(srt|vtt|txt|md)$/i.test(parsed.pathname)) return "text";
  return mediaName(parsed.pathname) ? "media" : "";
}
function mediaName(name) {
  return /\.(wav|mp3|mp4|m4a|webm|mov|ogg|aac|flac)$/i.test(name);
}

const audioLimit = 60 * 1024 * 1024;
let speechTask = null;
function setSpeechBusy(busy) {
  $("speech-status").hidden = !busy;
  $("fields").disabled = busy || !db;
  for (const tab of document.querySelectorAll("[data-mode]")) tab.disabled = busy;
  $("finish-recording").hidden = true;
}
function stopTask(task) {
  task.stop?.();
  task.worker?.terminate();
  task.reject?.(Error("已取消转录。"));
  speechTask = null;
  setSpeechBusy(false);
}
$("stop-speech").onclick = () => {
  if (speechTask) stopTask(speechTask);
  message("已取消，原草稿已保留。");
};
function statusSpeech(text) {
  $("speech-info").textContent = text;
}
function runSpeechWorker(task, data) {
  if (speechTask !== task) throw Error("已取消");
  const worker = task.worker = new Worker("./speech-worker.js", {type:"module"});
  return new Promise((resolve,reject) => {
    task.reject = reject;
    worker.onerror = () => reject(Error("无法加载语音组件，请刷新页面或使用本机完整版。"));
    worker.onmessage = ({data}) => {
      if (task !== speechTask) return;
      if (data.status) statusSpeech(data.status);
      else if (data.error) reject(Error(data.error));
      else resolve(data.file || data.text);
    };
    worker.postMessage(data, data.audio ? [data.audio.buffer] : []);
  }).finally(() => {
    worker.terminate();
    task.worker = task.reject = null;
  });
}
async function monoAudio(file) {
  if (!file.size || file.size > audioLimit) throw Error("请选择 60 MB 以内的音视频文件。");
  let decoded;
  try {
    decoded = await new OfflineAudioContext(1,1,16000).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw Error("浏览器无法解码该文件，请改用 MP3、WAV 或使用本机版。");
  }
  if (decoded.duration > 602) throw Error("音频超过 10 分钟，请分段处理或使用本机版。");
  const audio = new Float32Array(decoded.length);
  for (let c=0;c<decoded.numberOfChannels;c++) {
    const channel = decoded.getChannelData(c);
    for (let i=0;i<audio.length;i++) audio[i] += channel[i] / decoded.numberOfChannels;
  }
  if (!audio.some(v => Math.abs(v) > 0.001)) throw Error("没有检测到声音，请检查音量和音频共享选项。");
  return audio;
}
async function transcribeHere({file, url, record} = {}) {
  if (speechTask) return;
  if (location.protocol === "file:") return message("离线单页不含语音模型，请打开在线版或本机版。",true);
  const previous = $("body").value.trim();
  if (previous && !confirm("将识别结果追加到当前正文末尾？")) return;
  readVersion++;
  const task = speechTask = {};
  setSpeechBusy(true);
  message("");
  try {
    if (record) {
      statusSpeech("请选择视频标签页并分享音频…");
      file = await recordTab(stop => {
        if (task !== speechTask) return stop();
        task.stop = stop;
        statusSpeech("正在录音，请播放视频。10 分钟后自动停止。");
        $("finish-recording").hidden = false;
        $("finish-recording").onclick = stop;
      });
      if (task !== speechTask) return;
      $("finish-recording").hidden = true;
    }
    if (url) {
      const parsed = new URL(url);
      const text = directKind(parsed) === "text";
      statusSpeech("正在读取文件链接…");
      const blob = await runSpeechWorker(task, {url, limit:text ? 2097152 : audioLimit});
      if (task !== speechTask) return;
      file = new File([blob],parsed.pathname.split("/").pop());
      $("url").value = url;
      if (text) {
        mode("note");
        await loadFile(file,true);
        return;
      }
    }
    statusSpeech("正在读取声音…");
    const audio = await monoAudio(file);
    if (task !== speechTask) return;
    statusSpeech("正在加载本地语音模型，首次约 52 MB…");
    const text = await runSpeechWorker(task,{audio});
    if (task !== speechTask) return;
    const combined = [previous,text].filter(Boolean).join("\n\n");
    if (combined.length > 100000) throw Error("追加后超过 10 万字，请先保存原草稿。");
    if (!$("title").value && !record) $("title").value = file.name.replace(/\.[^.]+$/, "").slice(0,160);
    if ($("url").value.trim()) $("url").value = extractShareUrl($("url").value);
    $("body").value = combined;
    mode("note");
    count();
    message("转录完成。请核对文字，确认后点击「" + $("save").textContent + "」。");
  } catch (error) {
    if (task === speechTask) message(error.message,true);
  } finally {
    if (task === speechTask) stopTask(task);
  }
}
$("record-tab").hidden = !canRecordTab() || location.protocol === "file:";
if ($("record-tab").hidden) $("record-help").textContent = location.protocol === "file:" ?
  "离线单页请搭配本机版使用。在线版支持浏览器语音转录。" :
  "可直接选择音视频文件转录中文，首次加载约 52 MB。录制标签页声音请用电脑端 Chrome 或 Edge。";
$("record-tab").onclick = () => transcribeHere({record:true});
$("pick-media").onclick = () => $("file").click();
