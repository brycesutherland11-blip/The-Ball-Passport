// Shared code for every page: data access (Supabase or demo), helpers, and the SVG icon set.
(() => {
const CFG = window.BP_CONFIG || {};
const LIVE = !!(CFG.supabaseUrl && CFG.supabaseKey);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normCode = s => {
  const m = String(s || '').toUpperCase().match(/BP-?(\d{1,4})/);
  return m ? 'BP-' + m[1].padStart(4, '0') : '';
};

/* ---------- demo data (used until Supabase is connected) ---------- */
const DEMO_COURSES = [
  {id:'deerfield',name:'Deerfield Golf Club',city:'Oakville',lat:43.4730,lon:-79.7470},
  {id:'bantys-roost',name:"Banty's Roost Golf Club",city:'Brampton',lat:43.7260,lon:-79.7900},
  {id:'oakville-executive',name:'Oakville Executive Golf Club',city:'Oakville',lat:43.4680,lon:-79.7120},
  {id:'glen-abbey',name:'Glen Abbey Golf Club',city:'Oakville',lat:43.4416,lon:-79.7240},
  {id:'lionhead',name:'Lionhead Golf Club',city:'Brampton',lat:43.6350,lon:-79.7750},
  {id:'braeben',name:'BraeBen Golf Course',city:'Mississauga',lat:43.6180,lon:-79.7110},
  {id:'lakeview',name:'Lakeview Golf Course',city:'Mississauga',lat:43.5780,lon:-79.5510},
  {id:'mississaugua',name:'Mississaugua Golf & Country Club',city:'Mississauga',lat:43.5530,lon:-79.6170}
];
const DEMO_BALLS = [
  {code:'BP-0001',name:'Old Tom',owner_name:'Suds',owner_message:"Sliced into the trees on my first swing of the season. Take better care of it than I did."},
  {code:'BP-0002',name:'The Wanderer',owner_name:'Suds',owner_message:"I've been to the range, the simulator and a frozen pond. Where next?"},
  {code:'BP-0003',name:'Fog Line',owner_name:'Suds',owner_message:"Found me in the mist? Write something good."}
];
const d = (days) => new Date(Date.now() - days * 864e5).toISOString();
const DEMO_FINDS = [
  {ball_code:'BP-0001',place_type:'course',course_id:'deerfield',hole:7,username:'Suds',message:'Released into the wild.',created_at:d(60)},
  {ball_code:'BP-0001',place_type:'course',course_id:'bantys-roost',hole:12,username:'birdie_hunter',message:'Sitting pretty under a pine. Lucky ball.',created_at:d(41)},
  {ball_code:'BP-0001',place_type:'simulator',place_name:'Indoor sim, Mississauga',username:'winterswing',message:'Too cold outside, so it came to the sim with me.',created_at:d(12)},
  {ball_code:'BP-0002',place_type:'course',course_id:'oakville-executive',hole:3,username:'Suds',message:'Off you go.',created_at:d(30)},
  {ball_code:'BP-0002',place_type:'other',place_name:'Driving range, Brampton',username:'anon_golfer',message:'',created_at:d(4)}
];
const demoStore = {
  get(){ try { return JSON.parse(localStorage.getItem('bp-demo-finds') || '[]'); } catch { return []; } },
  add(f){ try { const a = demoStore.get(); a.push(f); localStorage.setItem('bp-demo-finds', JSON.stringify(a)); } catch {} }
};
const demoFinds = () => [...DEMO_FINDS, ...demoStore.get()].map((f, i) => ({id:i+1, hole:null, lat:null, lon:null, course_id:null, place_name:null, ...f}));

/* ---------- sign-in session (email code) ---------- */
const SKEY = 'bp-session';
const sess = {
  get(){ try { return JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch { return null; } },
  set(v){ try { v ? localStorage.setItem(SKEY, JSON.stringify(v)) : localStorage.removeItem(SKEY); } catch {} }
};
const base = () => CFG.supabaseUrl.replace(/\/$/, '');
async function authCall(path, body, token){
  const headers = {apikey: CFG.supabaseKey, 'Content-Type': 'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(base() + '/auth/v1/' + path, {method: 'POST', headers, body: JSON.stringify(body || {})});
  let j = null; try { j = await res.json(); } catch {}
  if (!res.ok) { const e = new Error((j && (j.msg || j.message || j.error_description || j.error)) || ('Error ' + res.status)); e.status = res.status; e.code = j && (j.error_code || j.code); throw e; }
  return j;
}
const keep = j => { const v = {access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email: (j.user && j.user.email || '').toLowerCase()}; sess.set(v); return v; };
const auth = {
  email(){ const v = sess.get(); return v ? v.email : ''; },
  signedIn(){ return !!sess.get(); },
  async sendCode(email){
    if (!LIVE) return;
    await authCall('otp', {email, create_user: true});
  },
  async verify(email, code){
    if (!LIVE) { sess.set({demo: true, email: email.toLowerCase(), expires_at: 9e9}); return; }
    const j = await authCall('verify', {type: 'email', email, token: code});
    keep(j);
  },
  async token(){
    const v = sess.get(); if (!v || v.demo) return null;
    if (v.expires_at - 60 > Date.now() / 1000) return v.access_token;
    try { return keep(await authCall('token?grant_type=refresh_token', {refresh_token: v.refresh_token})).access_token; }
    catch (e) { sess.set(null); return null; }
  },
  async signOut(){
    const v = sess.get(); sess.set(null);
    if (LIVE && v && !v.demo) { try { await authCall('logout', {}, v.access_token); } catch {} }
  }
};

/* ---------- Supabase REST ---------- */
async function rest(path, opts = {}) {
  const headers = {apikey: CFG.supabaseKey, 'Content-Type': 'application/json', ...(opts.headers || {})};
  const tok = opts.auth ? await auth.token() : null;
  if (opts.auth && !tok) { const e = new Error('Please sign in again.'); e.status = 401; throw e; }
  if (tok) headers.Authorization = 'Bearer ' + tok;
  else if (CFG.supabaseKey.startsWith('eyJ')) headers.Authorization = 'Bearer ' + CFG.supabaseKey;
  const res = await fetch(base() + '/rest/v1/' + path, {method: opts.method, body: opts.body, headers});
  if (!res.ok) {
    let msg = res.status + '';
    try { const j = await res.json(); msg = j.message || msg; } catch {}
    const e = new Error(msg); e.status = res.status; throw e;
  }
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}
const q = encodeURIComponent;

const BP = {
  LIVE, esc, normCode, auth, rest,
  async courses(){ return LIVE ? rest('courses?select=*&order=name') : DEMO_COURSES; },
  async ball(code){
    if (!LIVE) return DEMO_BALLS.find(b => b.code === code) || (/^BP-00(0[1-9]|1\d|20)$/.test(code) ? {code} : null);
    const r = await rest('balls?select=*&code=eq.' + q(code)); return r[0] || null;
  },
  async balls(){ return LIVE ? rest('balls?select=*&order=code') : DEMO_BALLS; },
  async finds(code){
    if (!LIVE) return demoFinds().filter(f => f.ball_code === code).sort((a,b) => a.created_at.localeCompare(b.created_at));
    return rest('finds_public?select=*&ball_code=eq.' + q(code) + '&order=created_at.asc');
  },
  async allFinds(){
    if (!LIVE) return demoFinds().sort((a,b) => a.created_at.localeCompare(b.created_at));
    return rest('finds_public?select=*&order=created_at.asc&limit=2000');
  },
  async addFind(f){
    if (!LIVE) { demoStore.add({...f, created_at: new Date().toISOString()}); return; }
    return rest('finds', {method:'POST', auth:true, headers:{Prefer:'return=minimal'}, body: JSON.stringify(f)});
  },

  /* ---------- journey maths ---------- */
  point(f, courses){
    if (f.lat != null && f.lon != null) return {lat:f.lat, lon:f.lon};
    const c = f.course_id && courses.find(c => c.id === f.course_id);
    return c && c.lat != null ? {lat:c.lat, lon:c.lon} : null;
  },
  km(a, b){
    const R = x => x * Math.PI / 180;
    const h = Math.sin(R(b.lat - a.lat) / 2) ** 2 + Math.cos(R(a.lat)) * Math.cos(R(b.lat)) * Math.sin(R(b.lon - a.lon) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  },
  // distance of each find from the previous known location; null when unknown
  legs(finds, courses){
    let prev = null;
    return finds.map(f => {
      const p = BP.point(f, courses); let leg = null;
      if (p && prev) leg = BP.km(prev, p);
      if (p) prev = p;
      return leg;
    });
  },
  stats(finds, courses){
    const legs = BP.legs(finds, courses);
    const places = new Set(finds.map(f => f.course_id || (f.place_type + ':' + (f.place_name || '').toLowerCase().trim())));
    return {finds: finds.length, places: places.size, km: legs.reduce((s, x) => s + (x || 0), 0)};
  },
  placeName(f, courses){
    if (f.place_type === 'course') { const c = courses.find(c => c.id === f.course_id); return c ? c.name : (f.place_name || 'A golf course'); }
    if (f.place_type === 'simulator') return f.place_name || 'A golf simulator';
    return f.place_name || 'Somewhere else';
  },
  placeKind(f){ return {course:'Course', simulator:'Simulator', other:'Elsewhere'}[f.place_type] || ''; },
  fmtDate(s){ return new Date(s).toLocaleDateString(undefined, {day:'numeric', month:'short', year:'numeric'}); },
  ago(s){
    const m = Math.round((Date.now() - new Date(s)) / 6e4);
    if (m < 60) return m <= 1 ? 'just now' : m + ' min ago';
    const h = Math.round(m / 60); if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    const dd = Math.round(h / 24); if (dd < 30) return dd + (dd === 1 ? ' day ago' : ' days ago');
    return BP.fmtDate(s);
  },
  label(b){ return b.name || b.code; },
  ballUrl(code){ return 'ball.html?id=' + code; },
  remember: {
    get(){ try { return JSON.parse(localStorage.getItem('bp-me') || '{}'); } catch { return {}; } },
    set(v){ try { localStorage.setItem('bp-me', JSON.stringify(v)); } catch {} }
  }
};
window.BP = BP;

/* ---------- arriving from an email sign-in link ---------- */
// If the email holds a link instead of a code, Supabase sends people back with the session in the URL hash.
if (LIVE && /access_token=/.test(location.hash)) {
  const h = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  (async () => {
    try {
      const v = keep({access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_in: +h.get('expires_in') || 3600, expires_at: +h.get('expires_at') || 0});
      const r = await fetch(base() + '/auth/v1/user', {headers: {apikey: CFG.supabaseKey, Authorization: 'Bearer ' + v.access_token}});
      const u = await r.json(); v.email = (u.email || '').toLowerCase(); sess.set(v);
    } catch {}
    let back = null; try { back = JSON.parse(localStorage.getItem('bp-return') || 'null'); localStorage.removeItem('bp-return'); } catch {}
    if (back && Date.now() - back.t < 36e5 && back.url !== location.href) location.replace(back.url); else location.reload();
  })();
}
BP.setReturn = () => { try { localStorage.setItem('bp-return', JSON.stringify({url: location.href.split('#')[0], t: Date.now()})); } catch {} };

/* ---------- shared SVG symbols ---------- */
document.body.insertAdjacentHTML('afterbegin', `
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <radialGradient id="ballg" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".7" stop-color="#EEEAE0"/><stop offset="1" stop-color="#C9C3B2"/></radialGradient>
  <pattern id="dimp" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="1.6" fill="#000" opacity=".07"/></pattern>
  <symbol id="ball" viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="46" fill="url(#ballg)"/><circle cx="50" cy="50" r="46" fill="url(#dimp)"/>
    <g transform="translate(36 28)"><rect width="28" height="28" rx="3" fill="#1B2A1C"/>
      <g fill="#F4F0E4"><rect x="3" y="3" width="7" height="7"/><rect x="18" y="3" width="7" height="7"/><rect x="3" y="18" width="7" height="7"/><rect x="5" y="5" width="3" height="3" fill="#1B2A1C"/><rect x="20" y="5" width="3" height="3" fill="#1B2A1C"/><rect x="5" y="20" width="3" height="3" fill="#1B2A1C"/><rect x="13" y="4" width="3" height="3"/><rect x="13" y="12" width="3" height="3"/><rect x="18" y="14" width="3" height="3"/><rect x="22" y="19" width="3" height="3"/><rect x="16" y="21" width="3" height="4"/><rect x="11" y="18" width="3" height="3"/></g></g>
    <text x="50" y="72" text-anchor="middle" font-family="Manrope,sans-serif" font-weight="700" font-size="9.5" fill="#1B2A1C">Scan me.</text>
  </symbol>
  <mask id="fbm" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200"><rect width="200" height="200" fill="#fff"/><g fill="#000"><circle cx="85" cy="31" r="1.9"/><circle cx="94" cy="31" r="1.9"/><circle cx="103" cy="31" r="1.9"/><circle cx="112" cy="31" r="1.9"/><circle cx="62.5" cy="40" r="1.9"/><circle cx="71.5" cy="40" r="1.9"/><circle cx="80.5" cy="40" r="1.9"/><circle cx="89.5" cy="40" r="1.9"/><circle cx="98.5" cy="40" r="1.9"/><circle cx="107.5" cy="40" r="1.9"/><circle cx="116.5" cy="40" r="1.9"/><circle cx="125.5" cy="40" r="1.9"/><circle cx="134.5" cy="40" r="1.9"/><circle cx="58" cy="49" r="1.9"/><circle cx="67" cy="49" r="1.9"/><circle cx="76" cy="49" r="1.9"/><circle cx="85" cy="49" r="1.9"/><circle cx="94" cy="49" r="1.9"/><circle cx="103" cy="49" r="1.9"/><circle cx="112" cy="49" r="1.9"/><circle cx="121" cy="49" r="1.9"/><circle cx="130" cy="49" r="1.9"/><circle cx="139" cy="49" r="1.9"/><circle cx="148" cy="49" r="1.9"/><circle cx="44.5" cy="58" r="1.9"/><circle cx="53.5" cy="58" r="1.9"/><circle cx="62.5" cy="58" r="1.9"/><circle cx="71.5" cy="58" r="1.9"/><circle cx="80.5" cy="58" r="1.9"/><circle cx="89.5" cy="58" r="1.9"/><circle cx="98.5" cy="58" r="1.9"/><circle cx="107.5" cy="58" r="1.9"/><circle cx="116.5" cy="58" r="1.9"/><circle cx="125.5" cy="58" r="1.9"/><circle cx="134.5" cy="58" r="1.9"/><circle cx="143.5" cy="58" r="1.9"/><circle cx="152.5" cy="58" r="1.9"/><circle cx="40" cy="67" r="1.9"/><circle cx="49" cy="67" r="1.9"/><circle cx="58" cy="67" r="1.9"/><circle cx="67" cy="67" r="1.9"/><circle cx="76" cy="67" r="1.9"/><circle cx="85" cy="67" r="1.9"/><circle cx="94" cy="67" r="1.9"/><circle cx="103" cy="67" r="1.9"/><circle cx="112" cy="67" r="1.9"/><circle cx="121" cy="67" r="1.9"/><circle cx="130" cy="67" r="1.9"/><circle cx="139" cy="67" r="1.9"/><circle cx="148" cy="67" r="1.9"/><circle cx="157" cy="67" r="1.9"/><circle cx="35.5" cy="76" r="1.9"/><circle cx="44.5" cy="76" r="1.9"/><circle cx="53.5" cy="76" r="1.9"/><circle cx="62.5" cy="76" r="1.9"/><circle cx="71.5" cy="76" r="1.9"/><circle cx="80.5" cy="76" r="1.9"/><circle cx="89.5" cy="76" r="1.9"/><circle cx="98.5" cy="76" r="1.9"/><circle cx="107.5" cy="76" r="1.9"/><circle cx="116.5" cy="76" r="1.9"/><circle cx="125.5" cy="76" r="1.9"/><circle cx="134.5" cy="76" r="1.9"/><circle cx="143.5" cy="76" r="1.9"/><circle cx="152.5" cy="76" r="1.9"/><circle cx="161.5" cy="76" r="1.9"/><circle cx="31" cy="85" r="1.9"/><circle cx="40" cy="85" r="1.9"/><circle cx="49" cy="85" r="1.9"/><circle cx="58" cy="85" r="1.9"/><circle cx="67" cy="85" r="1.9"/><circle cx="76" cy="85" r="1.9"/><circle cx="85" cy="85" r="1.9"/><circle cx="94" cy="85" r="1.9"/><circle cx="103" cy="85" r="1.9"/><circle cx="112" cy="85" r="1.9"/><circle cx="121" cy="85" r="1.9"/><circle cx="130" cy="85" r="1.9"/><circle cx="139" cy="85" r="1.9"/><circle cx="148" cy="85" r="1.9"/><circle cx="157" cy="85" r="1.9"/><circle cx="166" cy="85" r="1.9"/><circle cx="35.5" cy="94" r="1.9"/><circle cx="44.5" cy="94" r="1.9"/><circle cx="53.5" cy="94" r="1.9"/><circle cx="62.5" cy="94" r="1.9"/><circle cx="71.5" cy="94" r="1.9"/><circle cx="80.5" cy="94" r="1.9"/><circle cx="89.5" cy="94" r="1.9"/><circle cx="98.5" cy="94" r="1.9"/><circle cx="107.5" cy="94" r="1.9"/><circle cx="116.5" cy="94" r="1.9"/><circle cx="125.5" cy="94" r="1.9"/><circle cx="134.5" cy="94" r="1.9"/><circle cx="143.5" cy="94" r="1.9"/><circle cx="152.5" cy="94" r="1.9"/><circle cx="161.5" cy="94" r="1.9"/><circle cx="170.5" cy="94" r="1.9"/></g></mask>
  <clipPath id="fbc"><circle cx="100" cy="100" r="78"/></clipPath>
  <symbol id="fogball" viewBox="0 0 200 200"><g clip-path="url(#fbc)" mask="url(#fbm)" fill="currentColor"><rect x="22" y="22" width="156" height="82"/><rect x="22" y="110" width="156" height="9"/><rect x="22" y="123" width="156" height="7"/><rect x="22" y="134" width="156" height="5.5"/><rect x="22" y="143" width="156" height="4"/><rect x="22" y="151" width="156" height="3"/><rect x="22" y="158" width="156" height="2"/><rect x="22" y="164" width="156" height="1.2"/></g></symbol>
  <path id="stampTop" d="M24 100 A76 76 0 0 1 176 100"/><path id="stampBot" d="M14 100 A86 86 0 0 0 186 100"/>
  <symbol id="stamp" viewBox="0 0 200 200">
    <circle cx="100" cy="100" r="94" fill="none" stroke="currentColor" stroke-width="3"/>
    <circle cx="100" cy="100" r="64" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 4"/>
    <text font-family="Manrope,sans-serif" font-weight="800" font-size="15" letter-spacing="3.5" fill="currentColor"><textPath href="#stampTop" startOffset="50%" text-anchor="middle">THE BALL PASSPORT</textPath></text>
    <text font-family="Manrope,sans-serif" font-weight="700" font-size="11" letter-spacing="3" fill="currentColor"><textPath href="#stampBot" startOffset="50%" text-anchor="middle">FIND · SCAN · LOSE</textPath></text>
    <use href="#fogball" x="58" y="58" width="84" height="84"/>
  </symbol>
  <symbol id="mark" viewBox="0 0 40 40">
    <circle cx="20" cy="20" r="18.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
    <path d="M8 26c5-6 9-2 13-6s6-9 11-8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="2.5 3"/>
    <circle cx="32" cy="12" r="3.2" fill="currentColor"/><circle cx="8" cy="26" r="1.8" fill="currentColor"/>
  </symbol>
  <symbol id="i-pin" viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="9.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/></symbol>
  <symbol id="i-gift" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3.5" y="8.5" width="17" height="4"/><path d="M5 12.5V20h14v-7.5M12 8.5V20M12 8.5S10.5 4 8 4.5 7 8.5 12 8.5Zm0 0s1.5-4.5 4-4 1 4-4 4Z"/></g></symbol>
  <symbol id="i-check" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></symbol>
  <symbol id="i-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></symbol>
  <symbol id="i-back" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></symbol>
  <symbol id="i-bag" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M8 8h8l1 13H7L8 8Z"/><path d="M10 8V3.5M13 8V2.5M15.5 8V4"/></g></symbol>
  <symbol id="i-flag" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 21V3.5l11 4-11 4"/><ellipse cx="9" cy="21" rx="5" ry="1.2"/></g></symbol>
  <symbol id="i-screen" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/><circle cx="14" cy="10" r="1.6"/></g></symbol>
  <symbol id="i-dot" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2" stroke-linecap="round"/></g></symbol>
  <symbol id="i-star" viewBox="0 0 24 24"><path d="m12 3.5 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></symbol>
  <symbol id="i-store" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3"/><path d="M5.5 12.5V20h13v-7.5"/></g></symbol>
</defs></svg>`);

/* ---------- shared header and footer ---------- */
const NAV = [['how-it-works.html', 'How it works', 'how'], ['about.html', 'About', 'about']];
document.addEventListener('DOMContentLoaded', () => {
  const h = document.querySelector('header.top[data-page]');
  if (h) {
    const pg = h.dataset.page;
    h.innerHTML = `<div class="wrap"><a class="logo" href="./" aria-label="The Ball Passport home"><svg class="stamp" style="color:var(--green)" aria-hidden="true"><use href="#stamp"/></svg><span>The Ball Passport</span></a>
      <nav class="main" aria-label="Main">${NAV.map(([href, t, k]) => `<a class="hide-m${pg === k ? ' on' : ''}" href="${href}"${pg === k ? ' aria-current="page"' : ''}>${t}</a>`).join('')}
      <a class="btn" href="journeys.html"${pg === 'journeys' ? ' aria-current="page"' : ''}>Journeys</a></nav></div>`;
  }
  const f = document.querySelector('footer.site');
  if (f) f.innerHTML = `<div class="wrap"><div class="cols">
      <div class="foot-brand"><svg class="bigstamp" role="img" aria-label="The Ball Passport stamp logo"><use href="#stamp"/></svg><p class="muted small">Every golf ball has a story. Find it, scan it, leave your mark, and send it on its next adventure.</p></div>
      <nav aria-label="Footer"><a href="./">Home</a><a href="how-it-works.html">How it works</a><a href="journeys.html">Journeys</a><a href="about.html">About</a></nav>
    </div><p class="muted small" style="margin-top:28px">Made in Mississauga, Ontario</p></div>`;
  // gentle reveal on scroll
  const els = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), {rootMargin: '0px 0px -10% 0px'});
    els.forEach(el => io.observe(el));
  } else els.forEach(el => el.classList.add('in'));
});

/* demo banner */
if (!LIVE) document.addEventListener('DOMContentLoaded', () => {
  const b = document.createElement('div'); b.className = 'demo-banner';
  b.textContent = 'Demo mode: sample data, saved only in this browser. Connect the database to go live.';
  document.body.prepend(b);
});
})();
