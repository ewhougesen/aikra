const models = {
  quick: {label:'Quick', id:'Qwen3-0.6B', description:'Quick uses less memory and is suited to short answers.', maxTokens:384},
  focus: {label:'Focus', id:'Qwen3-1.7B', description:'Focus uses more memory and is suited to longer answers.', maxTokens:640}
};
const systemPrompt = 'You are Aikra, a helpful AI assistant. Be clear, concise and honest. Do not claim to have live web access or to perform transactions.';
const $ = selector => document.querySelector(selector);
const model = $('#model'), prompt = $('#prompt'), form = $('#composer');
const send = $('#send'), stop = $('#stop'), clear = $('#clearChat');
const status = $('#engineStatus'), usage = $('#usage'), errorBox = $('#chatError');
const progressArea = $('#progressArea'), loadProgress = $('#loadProgress'), progressText = $('#progressText');
const conversation = $('#conversation'), welcome = $('#welcome');
let messages = [];
let active = null;
let phase = 'idle';
let stopRequested = false;
let cancelLoad = null;
let supported = false;
let precision = 'q4f32_1';
const preferred = new URLSearchParams(location.search).get('model');
if (Object.hasOwn(models, preferred)) model.value = preferred;

function selectedModel() { return models[model.value]; }
function selectedModelId() { return `${selectedModel().id}-${precision}-MLC`; }
function updateModel() {
  const selected = selectedModel();
  $('#modelBadge').textContent = selected.label;
  $('#modelInfo').textContent = selected.description;
  if (supported) status.textContent = active?.modelId === selectedModelId() ? `${selected.label} ready` : `Ready to load ${selected.label}`;
}
function controls() {
  const busy = phase !== 'idle';
  send.disabled = busy || !supported || !prompt.value.trim();
  stop.hidden = !busy;
  model.disabled = busy;
  clear.disabled = busy || !conversation.querySelector('.message');
  prompt.disabled = busy || !supported;
}
function showError(message) {
  errorBox.hidden = !message;
  errorBox.textContent = message || '';
}
function scrollConversation() { conversation.scrollTop = conversation.scrollHeight; }
function messageView(role, text, label, details = '') {
  welcome.hidden = true;
  const card = document.createElement('article');
  card.className = `message ${role}`;
  const heading = document.createElement('div'); heading.className = 'messageLabel'; heading.textContent = label;
  const body = document.createElement('div'); body.className = 'messageText'; body.textContent = text;
  const meta = document.createElement('p'); meta.className = 'messageMeta'; meta.textContent = details;
  card.append(heading, body, meta); conversation.append(card); scrollConversation();
  return {card, body, meta};
}
function resetConversation() {
  messages = [];
  for (const card of conversation.querySelectorAll('.message')) card.remove();
  welcome.hidden = false;
  usage.textContent = 'Free on-device chat';
  showError(''); controls();
}
function discardEngine() {
  active?.worker.terminate();
  active = null;
}
function abortError() { return new DOMException('Stopped', 'AbortError'); }
function renderProgress(report) {
  loadProgress.value = Math.max(0,Math.min(100,(report.progress || 0) * 100));
  progressText.textContent = report.text || 'Loading model files…';
}
async function loadModel(modelId) {
  if (active?.modelId === modelId && active.engine) return active.engine;
  discardEngine();
  status.textContent = `Loading ${selectedModel().label}…`;
  progressArea.hidden = false;
  loadProgress.value = 0;
  progressText.textContent = 'Preparing model runtime…';
  const runtime = await import('./vendor/web-llm.js');
  if (stopRequested) throw abortError();
  const worker = new Worker(new URL('./chat-worker.js', import.meta.url), {type:'module'});
  active = {worker, engine:null, modelId};
  let timer;
  const interrupted = new Promise((_,reject) => {
    cancelLoad = () => { discardEngine(); reject(abortError()); };
    timer = setTimeout(() => { discardEngine(); reject(new Error('Model loading timed out. Try Quick or check your connection.')); }, 8 * 60 * 1000);
    worker.addEventListener('error', () => { discardEngine(); reject(new Error('The model worker failed. Try another WebGPU browser.')); }, {once:true});
  });
  try {
    const appConfig = {...runtime.prebuiltAppConfig,cacheBackend:'indexeddb'};
    const engine = await Promise.race([runtime.CreateWebWorkerMLCEngine(worker, modelId, {initProgressCallback:renderProgress, appConfig}, {context_window_size:4096}), interrupted]);
    if (stopRequested) throw abortError();
    active.engine = engine;
    return engine;
  } catch (error) {
    discardEngine();
    throw error;
  } finally {
    clearTimeout(timer);
    cancelLoad = null;
    progressArea.hidden = true;
  }
}
function recentContext(text) {
  const recent = [];
  let characters = text.length;
  for (let i = messages.length - 2; i >= 0; i -= 2) {
    const pair = messages.slice(i,i+2);
    const count = pair.reduce((total,m) => total + m.content.length,0);
    if (characters + count > 5500) break;
    recent.unshift(...pair);
    characters += count;
  }
  return [{role:'system',content:systemPrompt},...recent,{role:'user',content:text}];
}
function visibleAnswer(text) {
  return text.replace(/^\s*<think>\s*<\/think>\s*/,'').trimStart();
}
async function generate(text) {
  const selected = selectedModel();
  const modelId = selectedModelId();
  const input = recentContext(text);
  const user = messageView('user',text,'You');
  const assistant = messageView('assistant','Preparing Aikra…',`Aikra · ${selected.label}`);
  phase = 'loading'; stopRequested = false; showError(''); controls();
  prompt.value = '';
  let streamText = '', reportedUsage = null;
  try {
    const engine = await loadModel(modelId);
    if (stopRequested) throw abortError();
    phase = 'generating'; status.textContent = `${selected.label} is answering…`;
    assistant.body.textContent = 'Thinking…'; controls();
    const chunks = await engine.chat.completions.create({model:modelId,messages:input,stream:true,stream_options:{include_usage:true},max_tokens:selected.maxTokens,temperature:0.6,extra_body:{enable_thinking:false}});
    for await (const chunk of chunks) {
      streamText += chunk.choices?.[0]?.delta?.content || '';
      if (chunk.usage) reportedUsage = chunk.usage;
      const answer = visibleAnswer(streamText);
      if (answer) assistant.body.textContent = answer;
      scrollConversation();
    }
    if (stopRequested) throw abortError();
    const answer = visibleAnswer(streamText).trim();
    if (!answer) throw new Error('The model returned an empty answer. Please try again.');
    assistant.body.textContent = answer;
    messages.push({role:'user',content:text},{role:'assistant',content:answer});
    if (reportedUsage?.completion_tokens != null) {
      assistant.meta.textContent = `${reportedUsage.prompt_tokens} input · ${reportedUsage.completion_tokens} output tokens`;
      usage.textContent = `${reportedUsage.total_tokens} tokens in last request`;
    } else usage.textContent = 'Answered on your device';
  } catch (error) {
    const cancelled = error?.name === 'AbortError' || stopRequested;
    if (cancelled) {
      assistant.body.textContent = visibleAnswer(streamText) || 'Generation stopped.';
      assistant.meta.textContent = 'Stopped · omitted from later context';
    } else {
      discardEngine();
      assistant.card.remove(); user.card.remove();
      if (!conversation.querySelector('.message')) welcome.hidden = false;
      prompt.value = text;
      const detail = typeof error === 'string' ? error : error?.message;
      showError(detail ? `Could not complete the request. ${detail.slice(0,240)}` : 'Could not complete the request. Please try again.');
      console.warn('AIKRA model request failed:', error);
    }
  } finally {
    phase = 'idle'; cancelLoad = null; progressArea.hidden = true;
    updateModel(); controls(); prompt.focus();
  }
}
form.addEventListener('submit', event => {
  event.preventDefault();
  if (phase !== 'idle' || !supported) return;
  const text = prompt.value.trim();
  if (text) void generate(text);
});
prompt.addEventListener('input',controls);
prompt.addEventListener('keydown',event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!send.disabled) form.requestSubmit(); }
});
model.addEventListener('change',updateModel);
clear.addEventListener('click',resetConversation);
stop.addEventListener('click',() => {
  if (phase === 'idle') return;
  stopRequested = true;
  stop.disabled = true;
  status.textContent = 'Stopping…';
  if (phase === 'loading') cancelLoad?.();
  else active?.engine?.interruptGenerate();
  stop.disabled = false;
});
window.addEventListener('pagehide',discardEngine);
async function initialize() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw new Error('WebGPU is unavailable. Use a recent Chrome, Edge or other WebGPU-enabled browser.');
    precision = adapter.features.has('shader-f16') ? 'q4f16_1' : 'q4f32_1';
    supported = true;
    updateModel();
  } catch (error) {
    status.textContent = 'WebGPU unavailable';
    showError(error.message);
  } finally { controls(); }
}
updateModel(); controls(); void initialize();
