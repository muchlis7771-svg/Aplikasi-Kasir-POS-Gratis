// Kamus bahasa daerah & logat untuk AI CS HomeTech — disimpan di D1 (tabel cs_lex) sebagai acuan.
// Isi awal dikurasi dari kosakata sehari-hari yang paling sering dipakai pelanggan saat bertanya
// (harga, mau, bisa, tidak, sudah, beli, sapaan, ucapan terima kasih). Admin bisa menambah kata dari Head Admin.
// amb=1 → kata juga punya arti lain di bahasa Indonesia; hanya dipakai bila ada kata khas lain dari daerah yang sama.
export const LEXSCHEMA = ['CREATE TABLE IF NOT EXISTS cs_lex(w TEXT PRIMARY KEY,arti TEXT,daerah TEXT,amb INTEGER DEFAULT 0,src TEXT,t INTEGER)'];
export const LEX_V = '1';
const D = {
  Jawa: 'piye:bagaimana|kepiye:bagaimana|pripun:bagaimana (halus)|opo:apa|ora:tidak|ra:tidak|mboten:tidak (halus)|iyo:iya*|nggih:iya (halus)|pira:berapa|piro:berapa|pinten:berapa (halus)|regane:harganya|reginipun:harganya (halus)|larang:mahal|aku:saya*|kowe:kamu|sampeyan:Anda|panjenengan:Anda (halus)|arep:mau|pengen:ingin|kepengin:ingin|wis:sudah|uwis:sudah|sampun:sudah (halus)|durung:belum|dereng:belum (halus)|saiki:sekarang|sesuk:besok|wingi:kemarin|gawe:membuat/memakai|nggawe:membuat|iso:bisa|isa:bisa|saged:bisa (halus)|ngerti:mengerti|matur nuwun:terima kasih|maturnuwun:terima kasih|suwun:terima kasih|tumbas:beli (halus)|tuku:beli|dodol:jual|bakul:pedagang|neng:di|ning:di|karo:dengan|ngene:begini|ngono:begitu|kudu:harus|monggo:silakan|mangga:silakan|sopo:siapa|endi:mana|ngendi:di mana|wonten:ada (halus)|ono:ada|onten:ada|ndelok:melihat|ngundhuh:mengunduh|bingung:bingung*|apik:bagus|lancar:lancar*|rusak:rusak*|ilang:hilang|mbayar:membayar|rego:harga',
  Sunda: 'kumaha:bagaimana|sabaraha:berapa|henteu:tidak|teu:tidak|muhun:iya|hatur nuhun:terima kasih|nuhun:terima kasih|abdi:saya|anjeun:kamu|meser:beli|tiasa:bisa|tos:sudah|teu acan:belum|acan:belum|hoyong:ingin|palay:ingin|mangga:silakan|naon:apa|dimana:di mana*|punten:permisi|wartos:kabar|aya:ada|teu aya:tidak ada',
  Makassar: 'apa kareba:apa kabar|kareba:kabar|tena:tidak|tenamo:sudah tidak ada|iye:iya (sopan)|nakke:saya|ikau:kamu|ki:Anda (sopan)*|ta:Anda/punya Anda (sopan)*|mi:penegas (sudah)*|ji:hanya/saja*|pi:nanti/kalau sudah*|mo:penegas*|tawwa:wah (kagum)|bede:katanya|ces:teman|daeng:sapaan kakak|sallo:lama|lebba:sudah|erokka:saya mau|eroka:saya mau|antekamma:bagaimana|siapa:berapa (Makassar)*|anne:ini|anjo:itu|battu:datang|lompo:besar|caddi:kecil|baji:baik/bagus|tabe:permisi|terima kasih ki:terima kasih (sopan)|kodong:kasihan|ndak:tidak|itu mi:itu sudah|bisa ji:bisa kok',
  Bugis: 'aga:apa|magai:kenapa|de:tidak*|dee:tidak|iye:iya (sopan)|idi:Anda (sopan)|iko:kamu|iyya:saya|siaga:berapa|melo:mau|engka:ada|tegaki:di mana|tegai:di mana|makessing:bagus|masiga:cepat|sappa:mencari|balu:jual|elli:beli|ellingeng:dibeli|tarima kasih:terima kasih|kegani:di mana|pura:sudah|dena:belum',
  Manado: 'kita:saya (Manado)*|ngana:kamu|ngoni:kalian|torang:kita|dorang:mereka|nyanda:tidak|nda:tidak|iyo:iya*|brapa:berapa|bekeng:membuat|so:sudah*|blum:belum|mo:mau*|kase:beri|pe:punya|akang:itu/-nya|pigi:pergi|dang:partikel tanya/penegas*|kong:lalu|bajual:berjualan|babli:membeli|doi:uang|jo:saja*|kiapa:kenapa|bagimana:bagaimana|kurang tau:tidak tahu|pangge:panggil|mangarti:mengerti|nyanda tau:tidak tahu|cuma:hanya*|sapa:siapa|tu:itu*|ini dang:ini ya',
  Gorontalo: 'wolo:apa|wololo:bagaimana|odu olo:terima kasih|oduolo:terima kasih|diila:tidak|ja:tidak*|ma:sudah*|bo:hanya*|mola:nanti|yio:kamu|wau:saya|ito:Anda (sopan)|timongolio:dia|boyito:itu|botiye:ini|otutu:benar|piyohu:bagus|wonu:kalau|donggo:masih|olo:penegas*|openu:walaupun|tatoonu:di mana|tonu:yang mana|tingga:berapa|mohile:minta|momata:membeli|mopo:membuat',
  'Kaili (Palu)': 'yaku:saya|iko:kamu|ledo:tidak|nemo:jangan|tabe:permisi|pira:berapa|nuapa:apa|naimba:bagaimana|komiu:Anda (sopan)|mapande:pintar|nabelo:bagus|nauri:sudah|nuuli:katanya',
  'Tolaki (Kendari)': 'inaku:saya|inggoo:kamu|inggomiu:Anda (sopan)|tabea:permisi|keno:dan|lako:pergi|hende:seperti|mbaee:bagaimana|pitu:tujuh|teaa:tidak ada|mbuu:pokok',
  Banjar: 'ulun:saya (sopan)|pian:Anda|ikam:kamu|unda:saya|kada:tidak|kayapa:bagaimana|barapa:berapa|handak:mau|balum:belum|bubuhan:kelompok/mereka|kawa:bisa*|tukar:beli*|wadah:tempat*|bujur:benar*|iih:iya|lawan:dengan*|mun:kalau|kaina:nanti|wayahini:sekarang|baisukan:pagi|ampun:milik|baulah:membuat|kd:tidak|jar:katanya|lah:penegas*',
  Minang: 'ambo:saya|awak:saya/kita*|waang:kamu|ang:kamu*|uda:sapaan kakak laki-laki|uni:sapaan kakak perempuan|baa:bagaimana|bara:berapa|indak:tidak|alah:sudah|alun:belum|nio:mau|pitih:uang|manggaleh:berdagang|bali:beli*|tarimo kasih:terima kasih|ka:mau/akan*|lai:ada/masih|dima:di mana|sia:siapa|elok:bagus|mangecek:berbicara|tolong bana:tolong sekali',
  'Batak/Medan': 'horas:salam|macam mana:bagaimana|kereta:sepeda motor*|pajak:pasar*|lae:sapaan laki-laki|ito:sapaan saudara lawan jenis*|eda:sapaan perempuan|aha:apa|boasa:kenapa|songon dia:bagaimana|piga:berapa|dang:tidak*|olo:iya*|mauliate:terima kasih|bah:wah|nya pun:pula|cemana:bagaimana|kombur:mengobrol|pigi:pergi*',
  Palembang: 'galak:mau*|dak:tidak|nian:sekali|cak mano:bagaimana|cakmano:bagaimana|pacak:bisa|kagek:nanti|kito:kita|dewek:sendiri|wong:orang*|mano:mana|dimano:di mana|berapo:berapa|sudem:sudah|belum dak:belum|cak itu:begitu|lemak:enak',
  Aceh: 'peu:apa|hana:tidak|nyoe:ini|nyan:itu|teurimong geunaseh:terima kasih|padum:berapa|kiban:bagaimana|lon:saya|kah:kamu*|gata:Anda|meunyoe:kalau|jeut:bisa|galak:suka*|blo:beli|publoe:jual',
  'Papua': 'sa:saya*|ko:kamu*|kitong:kita|kam:kalian|dong:mereka*|tra:tidak|trada:tidak ada|tida:tidak|su:sudah*|mo:mau*|pu:punya*|pace:laki-laki/bapak|mace:perempuan/ibu|tete:kakek|nene:nenek|kaka:kakak|baku:saling|bikin:membuat*|skali:sekali|sampe:sampai|hanya:hanya*|blum:belum*|tau:tahu*',
  'Ambon/Maluku': 'beta:saya*|ale:kamu*|katong:kita|dong:mereka*|seng:tidak|su:sudah*|par:untuk*|basudara:bersaudara|nona:nona*|nyong:laki-laki muda|bagaimana jua:bagaimana|mau:mau*|jua:juga',
  'Kupang/NTT': 'beta:saya*|lu:kamu*|botong:kita|sonde:tidak|son:tidak|su:sudah*|pi:pergi*|kotong:kita|bilang:berkata*|mau ko:mau kah',
  'Jakarta/gaul': 'gue:saya|gw:saya|lu:kamu*|lo:kamu|kagak:tidak|gak:tidak|udah:sudah|gimana:bagaimana|doang:saja|kepo:ingin tahu|mager:malas gerak|bokek:tidak punya uang|nyokap:ibu|bokap:ayah|cuan:untung|gercep:gerak cepat|santuy:santai|bet:sekali|banget:sekali',
};
export const LEX = [];
for (const [daerah, s] of Object.entries(D)) for (const it of s.split('|')) { const i = it.indexOf(':'); let w = it.slice(0, i).trim(), arti = it.slice(i + 1).trim(), amb = 0; if (arti.endsWith('*')) { amb = 1; arti = arti.slice(0, -1); } LEX.push({ w: w.toLowerCase(), arti, daerah, amb }); }

let CACHE = null, CT = 0;
export async function lexSeed(env, C) {
  if (C.lex_v === LEX_V) return; const t = Date.now();
  for (let i = 0; i < LEX.length; i += 80) await env.DB.batch(LEX.slice(i, i + 80).map((x) => env.DB.prepare('INSERT OR IGNORE INTO cs_lex(w,arti,daerah,amb,src,t) VALUES(?,?,?,?,?,?)').bind(x.w + '|' + x.daerah, x.arti, x.daerah, x.amb, 'kurasi HomeTech', t)));
  await env.DB.prepare('INSERT INTO cfg(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('lex_v', LEX_V).run(); CACHE = null;
}
async function load(env) {
  if (CACHE && Date.now() - CT < 6e5) return CACHE;
  let rows = []; try { rows = (await env.DB.prepare('SELECT w,arti,daerah,amb FROM cs_lex').all()).results; } catch (e) { }
  if (!rows.length) rows = LEX.map((x) => ({ ...x, w: x.w + '|' + x.daerah }));
  const M = new Map(); for (const r of rows) { const w = String(r.w).split('|')[0]; if (!M.has(w)) M.set(w, []); M.get(w).push(r); }
  CACHE = M; CT = Date.now(); return M;
}
// cari kata daerah di pesan pelanggan → { hits:[{w,arti,daerah}], daerah:'Makassar' | '' }
export async function lexFind(env, text) {
  const M = await load(env), t = ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9à-ÿ' ]/g, ' ').replace(/'/g, '').replace(/\s+/g, ' ') + ' ', found = [];
  for (const [w, list] of M) if (t.includes(' ' + w + ' ')) for (const r of list) found.push({ w, arti: r.arti, daerah: r.daerah, amb: +r.amb });
  const score = {}; for (const f of found) if (!f.amb) score[f.daerah] = (score[f.daerah] || 0) + (f.w.includes(' ') ? 2 : 1);
  const top = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  const hits = found.filter((f) => !f.amb || score[f.daerah]);
  return { hits: hits.slice(0, 18), daerah: top ? top[0] : '' };
}
export async function lexAdmin(x) {
  const { env, p, M, b, J, C } = x; if (!p.startsWith('/api/admin/lex')) return null;
  await lexSeed(env, C || {});
  if (p == '/api/admin/lex' && M == 'GET') { const R = (await env.DB.prepare('SELECT daerah, COUNT(*) n FROM cs_lex GROUP BY daerah ORDER BY n DESC').all()).results; const last = (await env.DB.prepare("SELECT w,arti,daerah FROM cs_lex WHERE src!='kurasi HomeTech' ORDER BY t DESC LIMIT 20").all()).results; return J({ per: R, total: R.reduce((a, r) => a + r.n, 0), custom: last.map((r) => ({ ...r, w: r.w.split('|')[0] })) }); }
  if (p == '/api/admin/lex' && M == 'POST') { const w = String(b.w || '').toLowerCase().trim().slice(0, 40), arti = String(b.arti || '').trim().slice(0, 80), d = String(b.daerah || '').trim().slice(0, 30); if (!w || !arti || !d) return J({ error: 'Isi kata, arti dan daerah' }, 400); await env.DB.prepare('INSERT INTO cs_lex(w,arti,daerah,amb,src,t) VALUES(?,?,?,0,?,?) ON CONFLICT(w) DO UPDATE SET arti=excluded.arti,t=excluded.t').bind(w + '|' + d, arti, d, 'admin', Date.now()).run(); CACHE = null; return J({ ok: 1 }); }
  if (p == '/api/admin/lex/test' && M == 'POST') return J(await lexFind(env, b.text));
  return null;
}
