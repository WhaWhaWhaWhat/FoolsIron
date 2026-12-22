// 開発用：claude.ai の artifact に載せる一枚ものを組み立てる。本体（index.html ほか）には触れない。
//   node tools/artifact.mjs <出力.html>
// artifact の頁は囲いの中で開かれ、prompt/confirm とアドレスへの書き込みが効かない。そこを頁内の仕組みに差し替える。
// 発音部は blob → data → 頁の主スレッド、の順に載せ方を試す。
import { readFileSync, writeFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('差し替え箇所が一つに定まらない: ' + a.slice(0, 60)); return s.replace(a, () => b); };

let params = read('params.js'), engine = read('engine.js'), app = read('app.js'), css = read('style.css'), html = read('index.html');
const names = [...params.matchAll(/^export (?:const|function) (\w+)/gm)].map(m => m[1]);
params = params.replace(/^export /gm, '');
const pull = src => src.replace(/^import \{([^}]*)\} from '\.\/params\.js';/m, (_, n) => `const {${n}} = LIB;`);
engine = pull(engine); app = pull(app);

app = swap(app, "    await ctx.audioWorklet.addModule('engine.js');\n    node = new AudioWorkletNode(ctx, 'foolsiron', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });\n",
  "    node = await makeNode(ctx);\n");
app = swap(app, "async function start() {", `const ROUTE = { blob: '専用スレッド (blob)', data: '専用スレッド (data)', main: '主スレッド（消灯中は途切れる恐れ）' };
async function makeNode(ctx) {
  const src = '(' + ENGINE + ')((' + PARAM_LIB + ')(), sampleRate, AudioWorkletProcessor, registerProcessor);', fails = [];
  const urls = { blob: () => URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), data: () => 'data:text/javascript;charset=utf-8,' + encodeURIComponent(src) };
  for (const k in urls) {
    try {
      await ctx.audioWorklet.addModule(urls[k]());
      const n = new AudioWorkletNode(ctx, 'foolsiron', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      $('route').textContent = ROUTE[k];
      return n;
    } catch (e) { fails.push(k + ' 不可'); }
  }
  // 囲いに拒まれた場合の退避：頁の主スレッドで回す
  let Proc;
  const n = ctx.createScriptProcessor(4096, 0, 2);
  ENGINE(LIB, ctx.sampleRate, class { constructor() { this.port = { onmessage: null, postMessage: m => { if (n.port.onmessage) n.port.onmessage({ data: m }); } }; } }, (_, c) => { Proc = c; });
  const proc = new Proc();
  n.onaudioprocess = e => {
    const L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1);
    for (let i = 0; i < L.length; i += 128) proc.process([], [[L.subarray(i, i + 128), R.subarray(i, i + 128)]]);
  };
  Object.defineProperty(n, 'port', { value: { onmessage: null, postMessage: m => proc.port.onmessage({ data: m }) } });
  $('route').textContent = ROUTE.main + ' — ' + fails.join(' / ');
  return n;
}

async function start() {`);

// 小窓の代わり
app = swap(app, "$('save').onclick = () => {\n  let name = prompt('プリセットの名', state.name || '無題');",
`// 頁内の問い。text を渡せば名の入力、渡さねば可否。取り消しは null
function ask(title, ok, text) {
  return new Promise(res => {
    const d = $('ask'), inp = $('askText');
    $('askTitle').textContent = title; $('askOk').textContent = ok;
    inp.hidden = text === undefined; inp.value = text || '';
    let out = null;
    $('askOk').onclick = () => { out = text === undefined ? true : inp.value; d.close(); };
    $('askNo').onclick = () => d.close();
    inp.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) $('askOk').click(); };
    d.onclose = () => res(out);
    d.showModal();
    if (text !== undefined) inp.select();
  });
}

$('save').onclick = async () => {
  let name = await ask('プリセットの名', '保存', state.name || '無題');`);
app = swap(app, "if (!confirm('「' + name + '」を上書きする')) return;", "if (!await ask('「' + name + '」を上書きする', '上書き')) return;");
app = swap(app, "$('del').onclick = () => {", "$('del').onclick = async () => {");
app = swap(app, "if (!confirm('「' + user[i].name + '」を削除する')) return;", "if (!await ask('「' + user[i].name + '」を削除する', '削除')) return;");

// リンクの代わりに符号だけを渡す
app = swap(app, "'このリンクを別の端末で開くか、「読み込み」に貼ると、いまの設定が再現される。'", "'この符号を写し、別の端末の「読み込み」に貼ると、いまの設定が再現される。'");
app = swap(app, "location.origin + location.pathname + '#p=' + encode(state)", "encode(state)");
app = swap(app, "'書き出したリンク、またはその符号を貼る。'", "'書き出した符号を貼る。GitHub 版のリンクもそのまま読める。'");
app = swap(app, "リンクが欠けていないか", "符号が欠けていないか");
app = swap(app, '<div class="wide"><a href="test.html">消灯再生試験</a></div>', '<p class="note wide"><span>発音の経路：<span id="route">まだ鳴らしていない</span></span></p>');

css += `#ask input { width:100%; height:44px; padding:0 10px; font:16px system-ui, sans-serif; color:var(--fg); background:#191817; border:1px solid var(--line); border-radius:6px; }\n#route { user-select:text; -webkit-user-select:text; }\n`;
const body = html.slice(html.indexOf('<div id="unit">'), html.indexOf('<script type="module"'));
const out = `<title>FoolsIron</title>
<meta name="claude:search" content="瞑想・入眠のためのドローン／ノイズ／合成音声の生成器。鳴らして放置し、XY パッドとつまみ、縦フェーダーで音を動かす。プリセットの保存、スリープタイマーつき。暗い正方形の筐体に真鍮色のつまみが並ぶ、VST 風のアンビエント・シンセサイザー。">
<style>
${css}</style>
${body}<dialog id="ask">
  <h2 id="askTitle"></h2>
  <input id="askText" type="text" maxlength="40" aria-label="名">
  <div class="btns"><button id="askOk"></button><button id="askNo">やめる</button></div>
</dialog>

<script>
function PARAM_LIB() {
${params}
return { ${names.join(', ')} };
}
function ENGINE(LIB, sampleRate, AudioWorkletProcessor, registerProcessor) {
${engine}
}
{
const LIB = PARAM_LIB();
${app}
}
</script>
`;
if ((out.match(/<\/script>/g) || []).length !== 1) throw new Error('script の終端が紛れている');
writeFileSync(process.argv[2], out);
console.log(process.argv[2], (out.length / 1024).toFixed(0) + 'KB');
