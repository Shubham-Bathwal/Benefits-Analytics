/* Housing Dashboard - Client-side SPA */

// Globals and utilities
const COMMA = new Intl.NumberFormat('en-IN');
const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const STORE = { data: 'hb:data:v1', filters: 'hb:filters:v1', fycmp: 'hb:fycmp:v1', wb: 'hb:wb:v1' };
window.__HB_BUILD = { ts: Date.now(), features: ['autosave','idb-cache','restore-btn','backup-export-import'] };
const STATE = { rows: [], filtered: [], lastFY: [], table: null, raw: [], filters: { months: [], clients: [], locations: [], search: '', quickRange: 'overall' }, fycmp: { fy2: null }, sync: { connected:false, lastPush:0, lastPull:0, uid:null, timer:null, metaCount:0 } };

// Embedded previous years (so no manual paste needed)
// FY-1 (24-25) — tabular monthly P&L
const EMBED_FY1_TEXT = `
Month\tRent Received\tRent Paid\tMargin\tMargin  %
Apr'24\t 7,57,424 \t 11,23,324 \t -3,65,900 \t-48%
May'24\t 7,12,272 \t 11,85,635 \t -4,73,363 \t-66%
Jun'24\t 6,53,600 \t 12,24,005 \t -5,70,405 \t-87%
Jul'24\t 7,41,780 \t 9,45,477 \t -2,03,697 \t-27%
Aug'24\t 7,37,000 \t 9,99,307 \t -2,62,307 \t-36%
Sep'24\t 8,25,783 \t 10,90,345 \t -2,64,562 \t-32%
Oct'24\t 10,35,856 \t 10,49,123 \t -13,267 \t-1%
Nov'24\t 8,42,414 \t 10,98,650 \t -2,56,236 \t-30%
Dec'24\t 8,63,087 \t 11,73,521 \t -3,10,434 \t-36%
Jan'25\t 8,74,657 \t 10,52,322 \t -1,77,665 \t-20%
Feb'25\t 8,48,253 \t 10,59,543 \t -2,11,290 \t-25%
Mar'25\t 7,97,100 \t 9,85,336 \t -1,88,236 \t-24%
Grand Total\t 96,89,226 \t 1,29,86,589 \t -32,97,363 \t-34%
`;

// FY-2 (23-24) — tabular monthly P&L
const EMBED_FY2_TEXT = `
Month\tRent Received\tRent Paid\tMargin\tMargin  %
Apr'23\t -   \t 55,597.98 \t -55,597.98 \t0%
May'23\t -   \t 55,598 \t -55,597.98 \t0%
Jun'23\t -   \t -   \t -   \t0%
Jul'23\t 1,43,285 \t 20,319 \t 1,22,966.00 \t86%
Aug'23\t 5,10,892 \t 11,47,151 \t -6,36,258.67 \t-125%
Sep'23\t 16,09,845 \t 15,38,083 \t 71,762.00 \t4%
Oct'23\t 9,18,790 \t 11,82,802 \t -2,64,012.00 \t-29%
Nov'23\t 9,06,000 \t 14,60,757 \t -5,54,757.00 \t-61%
Dec'23\t 9,02,700 \t 17,90,906 \t -8,88,206.00 \t-98%
Jan'24\t 8,12,050 \t 23,28,325 \t -15,16,274.96 \t-187%
Feb'24\t 6,93,206 \t 16,08,508 \t -9,15,302.25 \t-132%
Mar'24\t 6,93,206 \t 16,08,508 \t -9,15,302.25 \t-132%
Grand Total\t 71,89,974 \t 1,27,96,555 \t -56,06,581 \t-78%
`;

function parseINR(v){
  if(v==null) return 0;
  if(typeof v==='number' && isFinite(v)) return v;
  let s = String(v).trim();
  if(!s || s==='-' || /^na$/i.test(s)) return 0;
  // detect multipliers
  let mult = 1;
  if(/[kK]$/.test(s)) { mult = 1e3; s = s.slice(0,-1); }
  if(/[lL](ac|akh|akh)?$/i.test(s)) { mult = 1e5; s = s.replace(/[lL](ac|akh|akh)?$/i,''); }
  if(/[cC]r$/i.test(s)) { mult = 1e7; s = s.slice(0,-2); }
  s = s.replace(/[₹,\s]/g,'');
  const num = parseFloat(s);
  if(isNaN(num)) return 0;
  return Math.round(num * mult);
}

// Parse general numeric: supports INR-like strings and percentages (e.g., "-34%")
function toNumber(v){
  if(v==null) return 0;
  if(typeof v==='number' && isFinite(v)) return v;
  const s = String(v).trim();
  if(!s || s==='-' || /^na$/i.test(s)) return 0;
  if(/%$/.test(s)){
    const n = parseFloat(s.replace(/%/g,'').replace(/[,\s]/g,''));
    return isNaN(n)?0:n;
  }
  return parseINR(s);
}

function toInt(v){
  if(v==null) return 0;
  if(typeof v==='number' && isFinite(v)) return Math.round(v);
  const s = String(v).replace(/[,\s]/g,'').trim();
  const n = parseInt(s,10);
  return isNaN(n)?0:n;
}

function normalizeMonth(input){
  let s = String(input||'').trim().replace(/’/g, "'");
  if(!s) return '';
  // Forms like Apr'24 or Apr 24 => Apr-24
  s = s.replace(/^([A-Za-z]{3,9})\s*'?\s*(\d{2})$/, (_,mon,yy)=> `${mon.slice(0,3)}-${yy}`);
  // Already MMM-YY or MMM YY
  let m = s.match(/^([A-Za-z]{3,9})[\s-](\d{2})$/);
  if(m){
    const mon = m[1].slice(0,3); const monCap = mon.charAt(0).toUpperCase()+mon.slice(1).toLowerCase();
    return `${monCap}-${m[2]}`;
  }
  // 2024-04 or 2024/4
  m = s.match(/^(\d{4})[\/-](\d{1,2})$/);
  if(m){
    const mm = parseInt(m[2],10); const yy = String(parseInt(m[1],10)).slice(-2);
    const monCap = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][mm-1];
    return monCap ? `${monCap}-${yy}` : '';
  }
  // 4-2024 or 04/2024
  m = s.match(/^(\d{1,2})[\/-](\d{4})$/);
  if(m){
    const mm = parseInt(m[1],10); const yy = String(parseInt(m[2],10)).slice(-2);
    const monCap = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][mm-1];
    return monCap ? `${monCap}-${yy}` : '';
  }
  // Validate MMM-YY exactly
  if(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-\d{2}$/i.test(s)){
    const [mon, yy] = s.split('-');
    const monCap = mon.charAt(0).toUpperCase()+mon.slice(1,3).toLowerCase();
    return `${monCap}-${yy}`;
  }
  return '';
}

// Canonical client name for grouping (removes legal suffixes; uses first token)
function canonicalClientName(name){
  if(!name) return '';
  let s = String(name).trim();
  s = s.replace(/\b(private|pvt)\.?\s*\b/gi,'')
       .replace(/\b(limited|ltd)\.?\s*\b/gi,'')
       .replace(/\b(industries|india|company|co|engineering|energy)\b/gi,'')
       .replace(/[.,]/g,' ')
       .replace(/\s+/g,' ')
       .trim();
  const token = s.split(/[\s-]+/)[0];
  return token ? token.charAt(0).toUpperCase() + token.slice(1).toLowerCase() : '';
}

function percent(v){ const n = Number(v)||0; return Math.round(n*100)+'%'; }
function inrShort(n){
  const num = Number(n)||0;
  const v = Math.abs(num);
  const fmt1 = (x)=>{
    const val = Math.round(x*10)/10; // one decimal
    // Drop trailing .0
    return (val % 1 === 0) ? String(Math.trunc(val)) : String(val);
  };
  if(v>=1e7) return fmt1(num/1e7)+'Cr';
  if(v>=1e5) return fmt1(num/1e5)+'L';
  if(v>=1e3) return fmt1(num/1e3)+'k';
  return String(Math.round(num));
}
function applyPosNeg(id, val){ const el=document.getElementById(id); if(!el) return; el.classList.remove('pos','neg','warn'); el.classList.add((Number(val)>=0)?'pos':'neg'); }

function normalizeRow(r){
  // Normalize column names to a consistent schema (case/space-insensitive + synonyms)
  const o = {};
  const normKey = (k) => String(k).replace(/\s+/g,' ').trim().toLowerCase();
  const mapN = {
    'month': 'month', 'month name': 'month', 'period': 'month',
    'client name':'client', 'client':'client',
    'location':'location',
    'rooms #':'rooms', 'rooms':'rooms', 'no of rooms':'rooms',
    'total bed capacity #':'bedCapacity', 'total bed capacity':'bedCapacity', 'bed capacity':'bedCapacity',
    'security deposit':'securityDeposit',
    'total rental cost':'rentalCost', 'rental paid':'rentalCost', 'total rent':'rentalCost',
    'total landing cost':'landingCost', 'landing cost':'landingCost',
    'bed occupancy #':'occupiedBeds', 'beds occupied':'occupiedBeds', 'bed occupied':'occupiedBeds',
    'bed un-occupancy #':'unoccupiedBeds', 'unoccupied beds':'unoccupiedBeds',
    'associate recovery':'associateRecovery', 'rental received':'associateRecovery', 'revenue':'associateRecovery',
    'margin':'margin',
  };
  for(const k in r){ const nk = normKey(k); const key = mapN[nk] || nk; o[key] = r[k]; }
  const month = normalizeMonth(o.month);
  const clientFull = String(o.client || '').trim();
  const bedCapacity = toInt(o.bedCapacity);
  const occupiedBeds = toInt(o.occupiedBeds);
  let unoccupiedBeds = toInt(o.unoccupiedBeds);
  if(!unoccupiedBeds && bedCapacity && occupiedBeds>=0){ unoccupiedBeds = Math.max(0, bedCapacity - occupiedBeds); }
  return {
    month,
    clientFull,
    client: canonicalClientName(clientFull),
    location: String(o.location || '').trim(),
    rooms: toInt(o.rooms),
    bedCapacity,
    securityDeposit: parseINR(o.securityDeposit),
    rentalCost: parseINR(o.rentalCost),
    landingCost: parseINR(o.landingCost),
    occupiedBeds,
    unoccupiedBeds,
    associateRecovery: parseINR(o.associateRecovery),
    margin: parseINR(o.margin),
  };
}

// Normalize rows from "Last FY Data" sheet to our schema
function normalizeLastFY(list){
  const rows = [];
  for(const r of list){
    const monthRaw = r['Month'] || r['month'] || '';
    const m = String(monthRaw).trim().replace(/’/g, "'").replace(/\s+/g,'');
    const month = m.replace(/([A-Za-z]{3,})'?(\d{2})/, (s,mon,yy)=> `${mon.slice(0,3)}-${yy}`);
    const assoc = parseINR(r['Rental received'] ?? r['Revenue']);
    const cost = parseINR(r['Rental Paid'] ?? r['Cost']);
    const margin = parseINR(r['Margin']);
    const rooms = toInt(r[' No of Rooms'] ?? r['No of Rooms'] ?? r['Rooms']);
    const cap = toInt(r[' Bed Capacity '] ?? r['Bed Capacity'] ?? r['Capacity']);
    const occBeds = toInt(r[' Bed Occupied'] ?? r['Bed Occupied'] ?? r['Occupied']);
    rows.push({
      month,
      clientFull: String(r['Client Name']||'').trim(),
      client: canonicalClientName(r['Client Name']||''),
      location: String(r['Location']||'').trim(),
      rooms,
      bedCapacity: cap,
      securityDeposit: 0,
      rentalCost: cost,
      landingCost: cost,
      occupiedBeds: occBeds,
      unoccupiedBeds: Math.max(0, cap - occBeds),
      associateRecovery: assoc,
      margin,
    });
  }
  const allow = new Set(['Apr-24','May-24','Jun-24','Jul-24','Aug-24','Sep-24','Oct-24','Nov-24','Dec-24','Jan-25','Feb-25','Mar-25']);
  return rows.filter(r=> allow.has(r.month));
}

// Parse consolidated 'Last FY Data' sheet with columns:
// FY, Month, Rental Received, Rent Paid, Contribution, Contribution %
// Returns an object: { fy2:[], fy1:[], cur:[] } with monthly rows Apr..Mar each year
function parseLastFYSheet(list){
  if(!Array.isArray(list) || !list.length) return null;
  const monthIdx = (mon)=> ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'].indexOf(mon);
  const toYY = (fyEnd)=> String(fyEnd).padStart(2,'0');
  const parseFYEnd = (fyStr)=>{
    // e.g., 'FY 24-25' or 'Current FY 25-26' => end = 25
    const m = String(fyStr||'').match(/(\d{2})\s*[-–]\s*(\d{2})/);
    if(m){ return parseInt(m[2],10); }
    const m2 = String(fyStr||'').match(/(\d{2})/g);
    if(m2 && m2.length){ return parseInt(m2[m2.length-1],10); }
    return null;
  };
  const toNum = (v)=>{
    if(v==null) return 0; const s = String(v).trim(); if(s==='-'||s==='') return 0; return parseINR(s);
  };
  // Group by FY: key=endYY -> { label, rows: [] }
  const byFY = new Map();
  const sampleVals = [];
  for(const r of list){
    const fy = String(r['FY']||r['fy']||'').trim(); if(!fy) continue;
    const monRaw = String(r['Month']||r['month']||'').trim(); if(!monRaw) continue;
    const mon = monRaw.slice(0,3); // Apr, May, ...
    const endYY = parseFYEnd(fy);
    if(endYY==null) continue;
    const idx = monthIdx(mon);
    if(idx<0) continue;
    // Compute label MMM-YY (Apr..Dec => endYY-1, Jan..Mar => endYY)
    const yy = (idx<=8) ? (endYY-1) : endYY;
    const month = `${mon}-${toYY(yy)}`;
    const revenueRaw = toNum(r['Rental Received']||r['Rent Received']||r['Revenue']);
    const costRaw = toNum(r['Rent Paid']||r['Rental Paid']||r['Cost']);
    const marginRaw = toNum(r['Contribution']||r['Margin']);
    if(revenueRaw) sampleVals.push(Math.abs(revenueRaw));
    const obj = byFY.get(endYY) || { label: fy, rows: [] };
    if(!obj.label) obj.label = fy;
    obj.rows.push({ month, revenueRaw, costRaw, marginRaw });
    byFY.set(endYY, obj);
  }
  // Detect unit scale: if values look like Lakhs (typical value < 10,000), scale by 1,00,000 to convert to rupees
  let scale = 1; // rupees by default
  try{
    const vals = sampleVals.filter(v=> isFinite(v) && v>0).sort((a,b)=> a-b);
    const mid = vals.length ? vals[Math.floor(vals.length/2)] : 0;
    if(mid && mid < 10000){ scale = 100000; } // treat as Lakhs
  }catch(_){ scale = 1; }
  // Apply scale and strip Raw fields
  for(const [k,obj] of byFY.entries()){
    obj.rows = (obj.rows||[]).map(o=> ({
      month: o.month,
      revenue: (o.revenueRaw||0)*scale,
      cost: (o.costRaw||0)*scale,
      margin: (o.marginRaw||0)*scale
    }));
    byFY.set(k, obj);
  }
  // Sort each FY by month order
  const sortMonths = (arr)=> (arr||[]).sort((a,b)=> monthKey(a.month)-monthKey(b.month));
  // Determine latest three FY ends
  const ends = Array.from(byFY.keys()).sort((a,b)=> a-b);
  const curEnd = ends[ends.length-1];
  const lastEnd = ends[ends.length-2];
  const prevEnd = ends[ends.length-3];
  const curObj = byFY.get(curEnd) || {label:'Current FY', rows:[]};
  const fy1Obj = byFY.get(lastEnd) || {label:'Last FY', rows:[]};
  const fy2Obj = byFY.get(prevEnd) || {label:'FY-2', rows:[]};
  return {
    cur: sortMonths(curObj.rows),
    curLabel: curObj.label,
    fy1: sortMonths(fy1Obj.rows),
    fy1Label: fy1Obj.label,
    fy2: sortMonths(fy2Obj.rows),
    fy2Label: fy2Obj.label
  };
}

function setUploadStatus(msg, isError=false){
  const el = document.getElementById('upload-status');
  if(!el) return;
  el.textContent = msg || '';
  el.style.color = isError ? '#ff5d7a' : '#9aa3c7';
}

function storageOK(){
  try{
    const k = '__hb:test__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  }catch(e){ return false; }
}

// IndexedDB fallback for larger/blocked localStorage scenarios
const IDB = {
  _db: null,
  async open(){
    if(this._db) return this._db;
    return new Promise((resolve, reject)=>{
      try{
        const req = indexedDB.open('hbdb', 1);
        req.onupgradeneeded = (ev)=>{
          const db = ev.target.result;
          if(!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath:'key' });
        };
        req.onsuccess = ()=>{ this._db = req.result; resolve(this._db); };
        req.onerror = ()=> reject(req.error || new Error('indexedDB open failed'));
      }catch(err){ reject(err); }
    });
  },
  async set(key, value){
    try{
      const db = await this.open();
      return await new Promise((resolve, reject)=>{
        const tx = db.transaction('kv', 'readwrite');
        tx.oncomplete = ()=> resolve(true);
        tx.onerror = ()=> reject(tx.error);
        tx.objectStore('kv').put({ key, value });
      });
    }catch(_){ return false; }
  },
  async get(key){
    try{
      const db = await this.open();
      return await new Promise((resolve, reject)=>{
        const tx = db.transaction('kv', 'readonly');
        tx.onerror = ()=> reject(tx.error);
        const req = tx.objectStore('kv').get(key);
        req.onsuccess = ()=> resolve(req.result ? req.result.value : null);
        req.onerror = ()=> reject(req.error);
      });
    }catch(_){ return null; }
  },
  async remove(key){ try{ const db = await this.open(); const tx = db.transaction('kv','readwrite'); tx.objectStore('kv').delete(key); }catch(_){}}
};

// Cache the original workbook (as Blob) so we can fully restore by reparsing on refresh
async function saveWorkbookCache(name, arrayBuffer){
  try{
    const blob = new Blob([arrayBuffer], { type: 'application/octet-stream' });
    await IDB.set(STORE.wb, { name, blob, ts: Date.now() });
  }catch(e){ /* ignore */ }
}
async function tryLoadWorkbookCache(){
  try{
    const rec = await IDB.get(STORE.wb);
    if(rec && rec.blob){
      const buf = await rec.blob.arrayBuffer();
      // Reuse existing loader
      loadWorkbookFromArrayBuffer(buf);
      setUploadStatus(`Restored from local cache: ${rec.name||'Excel'}`);
      return true;
    }
  }catch(e){ /* ignore */ }
  return false;
}

// Download the cached workbook (Excel/CSV) if available
async function downloadCachedWorkbook(){
  try{
    const rec = await IDB.get(STORE.wb);
    if(rec && rec.blob){
      const a = document.createElement('a');
      a.href = URL.createObjectURL(rec.blob);
      a.download = rec.name || 'housing-data.xlsx';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      return true;
    }
  }catch(_){ }
  return false;
}

function saveDataToLocal(rows){
  try{
    if(!storageOK()){ setUploadStatus('Saving disabled by browser (localStorage not available)', true); /* keep going to IDB */ }
    const payload = { rows, lastFY: STATE.lastFY||[], savedAt: Date.now() };
    try{ localStorage.setItem(STORE.data, JSON.stringify(payload)); }catch(_){ /* ignore */ }
    setUploadStatus(`Loaded ${rows.length} rows • auto-saved`);
  }catch(e){ console.warn('local save failed', e); }
  // Always attempt IDB as well
  saveDataToIndexedDB();
}

async function saveDataToIndexedDB(){
  try{
    if(STATE.rows && STATE.rows.length){
      const payload = { rows: STATE.rows, lastFY: STATE.lastFY||[], savedAt: Date.now() };
      await IDB.set(STORE.data, payload);
    }
  }catch(e){ /* ignore */ }
}

function tryLoadSavedData(){
  try{
    if(!storageOK()) return false;
    const raw = localStorage.getItem(STORE.data);
    if(!raw) return false;
    const payload = JSON.parse(raw);
    if(!payload || !Array.isArray(payload.rows) || !payload.rows.length) return false;
    // Assign normalized rows directly (they were saved post-normalization)
    STATE.rows = payload.rows;
  STATE.lastFY = Array.isArray(payload.lastFY)? payload.lastFY : [];
    setUploadStatus(`Restored ${STATE.rows.length} rows from previous session`);
    // Restore FY compare saved data if present
    try{
      const rawFycmp = localStorage.getItem(STORE.fycmp);
      if(rawFycmp){ STATE.fycmp = JSON.parse(rawFycmp) || { fy2:null }; }
    }catch(e){}
    refreshAll();
    return true;
  }catch(e){ console.warn('local load failed', e); return false; }
}

// Async variant: if localStorage misses, try IndexedDB
async function tryLoadSavedDataAsync(){
  // Try localStorage first (fast path)
  try{ if(tryLoadSavedData()) return true; }catch(_){ }
  // Fallback to IndexedDB
  try{
    const payload = await IDB.get(STORE.data);
    if(!payload || !Array.isArray(payload.rows) || !payload.rows.length) return false;
    STATE.rows = payload.rows;
    STATE.lastFY = Array.isArray(payload.lastFY)? payload.lastFY : [];
    setUploadStatus(`Restored ${STATE.rows.length} rows from previous session`);
    refreshAll();
    return true;
  }catch(_){ return false; }
}

function saveFiltersToLocal(){
  try{ if(storageOK()) localStorage.setItem(STORE.filters, JSON.stringify(STATE.filters)); }catch(e){}
}

function loadFiltersFromLocal(){
  try{
    if(!storageOK()) return;
    const raw = localStorage.getItem(STORE.filters);
    if(!raw) return;
    const f = JSON.parse(raw);
    if(!f) return;
    STATE.filters = { months: f.months||[], clients: f.clients||[], locations: f.locations||[], search: f.search||'', quickRange: f.quickRange||'overall' };
  }catch(e){}
}

function loadWorkbookFromArrayBuffer(buf){
  try{
    const wb = XLSX.read(buf, { type: 'array' });
    if(!wb.SheetNames || !wb.SheetNames.length){ throw new Error('No sheets found'); }
    const firstSheetName = wb.SheetNames.find(n=> !!n) || wb.SheetNames[0];
    const sheet = wb.Sheets[firstSheetName];
    if(!sheet){ throw new Error('Unable to read first sheet'); }
    const raw = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
    if(!raw || !raw.length){ throw new Error('The sheet is empty'); }
    STATE.raw = raw;
    // Normalize
    const norm = raw.map(normalizeRow).filter(r=> r.month);
    // Forward-fill missing clientFull, and recompute canonical client
    let lastClientFull = '';
    for(const r of norm){
      if(r.clientFull && r.clientFull.trim()){ lastClientFull = r.clientFull.trim(); }
      else { r.clientFull = lastClientFull; }
      r.client = canonicalClientName(r.clientFull);
    }
    if(!norm.length){ throw new Error('No valid rows with Month found. Check headers.'); }
    STATE.rows = norm;
    setUploadStatus(`Loaded ${norm.length} rows from ${firstSheetName}`);
    // Try to read Last FY Data sheet if present — used for FY compare
    const lastFySheet = wb.Sheets['Last FY Data'] || wb.Sheets['LastFY'] || wb.Sheets['Last_FY'];
    STATE.fycmp = STATE.fycmp || {};
    if(lastFySheet){
      const rawFy = XLSX.utils.sheet_to_json(lastFySheet, { defval:'', raw:false });
      // Back-compat: also keep lastFY (previous behavior) for other views if needed
      STATE.lastFY = normalizeLastFY(rawFy);
      const parsed = parseLastFYSheet(rawFy);
      if(parsed){
        STATE.fycmp.sheet = parsed; // {cur, fy1, fy2}
      }
    } else {
      STATE.lastFY = [];
      if(STATE.fycmp) STATE.fycmp.sheet = null;
    }
    saveDataToLocal(STATE.rows);
    refreshAll();
  }catch(err){
    console.error('Workbook load error:', err);
    setUploadStatus(`Upload failed: ${err.message}`, true);
  }
}

async function fetchDefault(){
  // Try a couple of common names: generic sample, then legacy Apr-Sep name
  const candidates = ['housing-sample.xlsx', 'Apr-Sep Housing.xlsx'];
  for(const name of candidates){
    try{
      const res = await fetch(name);
      if(!res.ok) throw new Error('Missing default Excel');
      const buf = await res.arrayBuffer();
      loadWorkbookFromArrayBuffer(buf);
      return;
    }catch(err){
      console.warn('Default Excel not loaded:', name, err.message);
    }
  }
  // If we have saved data, use it silently; otherwise prompt user
  if(!tryLoadSavedData()){
    setUploadStatus('No default file found. Please upload your Excel.', true);
  }
}

// Filters
function uniqueSorted(arr){
  return Array.from(new Set(arr.filter(Boolean))).sort((a,b)=> String(a).localeCompare(String(b)));
}

// Given current selections, compute which options are valid for each filter
function computeValidSets(){
  const rows = STATE.rows;
  const { months: selM, clients: selC, locations: selL } = STATE.filters;
  // Helper: filter rows by all selections except the target dimension
  const byClientLoc = rows.filter(r =>
    (selC.length ? selC.includes(r.client) : true) &&
    (selL.length ? selL.includes(r.location) : true)
  );
  const byMonthLoc = rows.filter(r =>
    (selM.length ? selM.includes(r.month) : true) &&
    (selL.length ? selL.includes(r.location) : true)
  );
  const byMonthClient = rows.filter(r =>
    (selM.length ? selM.includes(r.month) : true) &&
    (selC.length ? selC.includes(r.client) : true)
  );
  return {
    months: new Set(byClientLoc.map(r => r.month)),
    clients: new Set(byMonthLoc.map(r => r.client)),
    locations: new Set(byMonthClient.map(r => r.location)),
  };
}

function applyFilters(){
  const {months, clients, locations, search, quickRange} = STATE.filters;
  const q = search?.toLowerCase() || '';
  let base = STATE.rows;
  // Apply quick ranges (overrides months if empty)
  if(!months.length && base.length){
    const monthsOrder = Array.from(new Set(base.map(r=> r.month))).sort((a,b)=> monthKey(a)-monthKey(b));
    const last = monthsOrder[monthsOrder.length-1];
    const lastIdx = monthsOrder.length-1;
    if(quickRange==='last1m'){
      base = base.filter(r=> r.month===last);
    } else if(quickRange==='last3m'){
      const slice = monthsOrder.slice(Math.max(0,lastIdx-2), lastIdx+1);
      base = base.filter(r=> slice.includes(r.month));
    } else if(quickRange==='ytd'){
      // Year = suffix after dash; include months with same year as latest
      const year = String(last).split('-')[1];
      base = base.filter(r=> String(r.month).endsWith('-'+year));
    } else if(quickRange==='qtd'){
      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      const [mon, yy] = String(last).split('-');
      const mIdx = months.indexOf(mon);
      const qStart = mIdx>=0? mIdx - (mIdx%3) : 0;
      const qMonths = [qStart, qStart+1, qStart+2].map(i=> months[i]+ '-' + yy);
      base = base.filter(r=> qMonths.includes(r.month));
    } else {
      // overall: keep base as-is
    }
  }

  STATE.filtered = base.filter(r => {
    const mOk = months.length ? months.includes(r.month) : true;
    const cOk = clients.length ? clients.includes(r.client) : true;
    const lOk = locations.length ? locations.includes(r.location) : true;
    const sOk = q ? Object.values(r).some(v => String(v).toLowerCase().includes(q)) : true;
    return mOk && cOk && lOk && sOk;
  });
}

// Aggregations
function groupBy(arr, keyFn){
  const m = new Map();
  for(const item of arr){
    const k = keyFn(item);
    if(!m.has(k)) m.set(k, []);
    m.get(k).push(item);
  }
  return m;
}

function sum(arr, sel){ return arr.reduce((a,b)=> a + sel(b), 0); }

function metrics(rows){
  const totalRevenue = sum(rows, r=> r.associateRecovery);
  const totalCost = sum(rows, r=> r.rentalCost);
  const totalMargin = sum(rows, r=> r.margin);
  const occupied = sum(rows, r=> r.occupiedBeds);
  const capacity = sum(rows, r=> r.bedCapacity);
  const occupancyRate = capacity ? occupied / capacity : 0;
  const arpu = occupied ? totalRevenue / occupied : 0; // per occupied bed
  const costPerOcc = occupied ? totalCost / occupied : 0;
  const deposit = sum(rows, r=> r.securityDeposit);
  return { totalRevenue, totalCost, totalMargin, occupied, capacity, occupancyRate, arpu, costPerOcc, deposit };
}

function monthKey(m){
  // Expect formats like "Apr-25". Sort using Date with fallback order.
  const [mon, yy] = String(m).split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const idx = months.indexOf(mon);
  return new Date(2000 + Number(yy), idx>=0?idx:0, 1).getTime();
}

// Map a month label (e.g., "Apr-25") to fiscal period and year
function monthToFiscal(m){
  const [mon, yy] = String(m).split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const idx = months.indexOf(mon);
  if(idx<0) return { fy: NaN, q: NaN, h: NaN };
  // Indian FY: Apr–Mar; FY label by ending year (e.g., Apr-24..Mar-25 => FY25)
  const isJanToMar = idx <= 2; // Jan(0),Feb(1),Mar(2)
  const fyEndYY = (2000 + Number(yy)) + (isJanToMar ? 0 : 1); // for Apr..Dec use next year as FY end
  const fy = fyEndYY % 100; // e.g., 2025 => 25
  // Quarter index within Apr..Mar
  const fiscalIndex = (idx + 12 - 3) % 12; // Apr=>0 ... Mar=>11
  const q = Math.floor(fiscalIndex/3) + 1; // 1..4
  const h = fiscalIndex < 6 ? 1 : 2; // H1: Apr–Sep, H2: Oct–Mar
  return { fy, q, h };
}

function labelForPeriod(p){
  if(!p) return '';
  if(p.type==='q') return `Q${p.value} FY${String(p.fy).padStart(2,'0')}`;
  if(p.type==='h') return `H${p.value} FY${String(p.fy).padStart(2,'0')}`;
  if(p.type==='fy') return `FY${String(p.fy).padStart(2,'0')}`;
  if(p.type==='lastfy') return `FY${String(p.fy).padStart(2,'0')} (Last FY)`;
  return '';
}

function monthsForPeriod(rows, period){
  // period: { type: 'q'|'h'|'fy'|'lastfy', value?: number, fy?: number }
  if(!period) return [];
  const months = Array.from(new Set(rows.map(r=> r.month)));
  // Determine FY anchor: use latest FY present in rows by default
  const allFY = months.map(m=> monthToFiscal(m).fy).filter(v=> !isNaN(v));
  if(!allFY.length) return [];
  const latestFY = allFY.sort((a,b)=> a-b).pop();
  const fy = period.fy ?? (period.type==='lastfy' ? latestFY-1 : latestFY);
  return months.filter(m=>{
    const f = monthToFiscal(m);
    if(isNaN(f.fy)) return false;
    if(period.type==='fy') return f.fy===fy;
    if(period.type==='lastfy') return f.fy===fy;
    if(period.type==='q') return f.fy===fy && f.q===period.value;
    if(period.type==='h') return f.fy===fy && f.h===period.value;
    return false;
  }).sort((a,b)=> monthKey(a)-monthKey(b));
}

function aggregateByPeriod(rows, period){
  const months = monthsForPeriod(rows, period);
  const list = rows.filter(r=> months.includes(r.month));
  return list;
}

function trendByMonth(rows){
  const g = groupBy(rows, r=> r.month);
  const pairs = Array.from(g.entries()).sort((a,b)=> monthKey(a[0]) - monthKey(b[0]));
  return pairs.map(([m, list])=> ({
    month: m,
    revenue: sum(list, r=> r.associateRecovery),
    cost: sum(list, r=> r.rentalCost),
    margin: sum(list, r=> r.margin),
    occupied: sum(list, r=> r.occupiedBeds),
    capacity: sum(list, r=> r.bedCapacity),
  }));
}

function topClients(rows){
  const g = groupBy(rows, r=> r.client);
  const arr = Array.from(g.entries()).map(([client, list])=> {
    // pick the most frequent full name
    const freq = new Map();
    list.forEach(r=> freq.set(r.clientFull, (freq.get(r.clientFull)||0)+1));
    const full = Array.from(freq.entries()).sort((a,b)=> b[1]-a[1])[0]?.[0] || client;
    return {
      client,
      full,
      margin: sum(list, r=> r.margin),
      revenue: sum(list, r=> r.associateRecovery),
    };
  });
  arr.sort((a,b)=> b.margin - a.margin);
  return arr.slice(0, 12);
}

function revenueShareByClient(rows){
  const locSet = new Set(rows.map(r=> r.location).filter(Boolean));
  const g = groupBy(rows, r=> r.client);
  return Array.from(g.entries())
    .filter(([client])=> client && !locSet.has(client))
    .map(([client, list])=> {
      const full = list[0]?.clientFull || client;
      return { name: client, full, value: sum(list, r=> r.associateRecovery) };
    })
    .sort((a,b)=> b.value - a.value);
}

// Shorten client names for compact labels
function shortClientName(name){
  if(!name) return '';
  let s = String(name).trim();
  // Remove common suffixes
  s = s.replace(/\b(private|pvt)\.?\s*\b/gi, '')
       .replace(/\b(limited|ltd)\.?\s*\b/gi, '')
       .replace(/\b(industries|india|company|co)\b/gi, '')
       .trim();
  // Use first token if still long
  const token = s.split(/[\s-]+/)[0];
  return token || s;
}

function locationPerformance(rows){
  const g = groupBy(rows, r=> r.location);
  return Array.from(g.entries()).map(([location, list])=> ({
    name: location,
    revenue: sum(list, r=> r.associateRecovery),
    margin: sum(list, r=> r.margin),
    occupancy: (sum(list,r=> r.occupiedBeds) / Math.max(1, sum(list,r=> r.bedCapacity)))
  })).sort((a,b)=> b.margin - a.margin);
}

// Rendering
function setKPI(id, value, sub){
  document.getElementById(id).textContent = value;
  if(sub){
    const el = document.getElementById(id.replace('kpi-','kpi-')+ (id.includes('revenue')?'revenue-mom':id.includes('cost')?'cost-mom':id.includes('margin')?'margin-mom':id.includes('arpu')?'arpu-mom':'occupied-beds'));
  }
}

function renderKPIs(){
  const rows = STATE.filtered;
  const m = metrics(rows);
  // Part 1: Summarized P&L
  setText('pl-revenue', INR.format(m.totalRevenue));
  setText('pl-cost', INR.format(m.totalCost));
  setText('pl-gm', INR.format(m.totalMargin));
  const marginPct = m.totalRevenue ? (m.totalMargin / m.totalRevenue) : 0;
  setText('pl-gmpct', percent(marginPct));
  // color-code P&L margin and margin %
  applyPosNeg('pl-gm', m.totalMargin);
  applyPosNeg('pl-gmpct', marginPct);
  // Meta: occupancy + beds context
  // Highlight occupancy % as a pill with thresholds (>=85% good, 70-85 warn, <70 poor)
  const occPctTxt = `${percent(m.occupancyRate)} occupancy`;
  const occClass = (m.occupancyRate>=0.85) ? 'pos' : (m.occupancyRate>=0.7 ? 'warn' : 'neg');
  const pnlOccEl = document.getElementById('pnl-occ');
  if(pnlOccEl){ pnlOccEl.innerHTML = `<span class="pill ${occClass}">${occPctTxt}</span>`; }
  setText('pnl-beds', `${COMMA.format(m.occupied)} / ${COMMA.format(m.capacity)} beds`);

  // Part 2: Mini-matrix with Per Bed / Total toggle
  const viewPerBed = document.getElementById('mm-view-perbed');
  const viewTotal = document.getElementById('mm-view-total');
  const isPerBed = !(viewTotal && viewTotal.classList.contains('active'));
  // Wire toggle once
  if(viewPerBed && !viewPerBed._wired){
    viewPerBed._wired = true;
    viewPerBed.onclick = ()=>{ viewPerBed.classList.add('active'); if(viewTotal) viewTotal.classList.remove('active'); renderAll(); };
  }
  if(viewTotal && !viewTotal._wired){
    viewTotal._wired = true;
    viewTotal.onclick = ()=>{ viewTotal.classList.add('active'); if(viewPerBed) viewPerBed.classList.remove('active'); renderAll(); };
  }
  // Labels remain ARPB/ACPB/AMPB in both modes

  // Pre-compute convenient bases
  const revActual = m.totalRevenue;
  const costActual = m.totalCost;
  const marActual = m.totalMargin;
  const cap = m.capacity || 0;
  const occ = m.occupied || 0;
  const occRate = cap ? (occ / cap) : 0;
  const targetOcc = 0.85;
  const occ85 = Math.round(cap * targetOcc);
  // ARPB constant across columns = ARPU (revenue per occupied bed)
  const arpbConst = occ ? (revActual / occ) : 0;
  // ACPB varies with occupancy p: (cost/capacity)/p
  const acpbActualPB = occRate ? ((costActual / Math.max(1, cap)) / occRate) : (cap ? costActual / cap : 0); // equals cost/occupied when occ>0
  const acpbCapPB = cap ? (costActual / cap) : 0; // p=1
  const acpb85PB = targetOcc ? (acpbCapPB / targetOcc) : 0; // p=0.85
  const ampbActualPB = arpbConst - acpbActualPB;
  const ampbCapPB = arpbConst - acpbCapPB;
  const ampb85PB = arpbConst - acpb85PB;

  // Totals per column (multiply per‑bed by occupied beds per column)
  const revTotalActual = occ ? (arpbConst * occ) : revActual; // ARPB × actual occupied
  const costTotalActual = costActual; // Cost incurred on total capacity (invariant)
  const marTotalActual = revTotalActual - costTotalActual;
  const revTotalCap = arpbConst * cap;
  const costTotalCap = costActual; // Cost incurred on total capacity (invariant)
  const marTotalCap = revTotalCap - costTotalCap;
  const revTotal85 = arpbConst * occ85; // ARPB × 85% occupied
  const costTotal85 = costActual;       // Cost incurred on total capacity (invariant)
  const marTotal85 = revTotal85 - costTotal85;

  // Render rows based on chosen view
  setText('arpb-actual', isPerBed ? INR.format(Math.round(arpbConst)) : INR.format(revTotalActual));
  setText('acpb-actual', isPerBed ? INR.format(Math.round(acpbActualPB)) : INR.format(costTotalActual));
  // Margin % on revenue also in AMPB row
  const fmtPct = (p)=> `(${Math.round((p||0)*100)}%)`;
  const mpPctActualPB = arpbConst ? (ampbActualPB/arpbConst) : 0;
  const mpPctCapPB = arpbConst ? (ampbCapPB/arpbConst) : 0;
  const mpPct85PB = arpbConst ? (ampb85PB/arpbConst) : 0;
  const mpPctActualTot = revTotalActual ? (marTotalActual/revTotalActual) : 0;
  const mpPctCapTot = revTotalCap ? (marTotalCap/revTotalCap) : 0;
  const mpPct85Tot = revTotal85 ? (marTotal85/revTotal85) : 0;
  const ampbActualEl = document.getElementById('ampb-actual');
  if(ampbActualEl){
    ampbActualEl.innerHTML = isPerBed
      ? `${INR.format(Math.round(ampbActualPB))} <span class="mm-pct">${fmtPct(mpPctActualPB)}</span>`
      : `${INR.format(marTotalActual)} <span class="mm-pct">${fmtPct(mpPctActualTot)}</span>`;
  }
  applyPosNeg('ampb-actual', isPerBed ? ampbActualPB : marTotalActual);

  setText('arpb-cap', isPerBed ? INR.format(Math.round(arpbConst)) : INR.format(revTotalCap));
  setText('acpb-cap', isPerBed ? INR.format(Math.round(acpbCapPB)) : INR.format(costTotalCap));
  const ampbCapEl = document.getElementById('ampb-cap');
  if(ampbCapEl){
    ampbCapEl.innerHTML = isPerBed
      ? `${INR.format(Math.round(ampbCapPB))} <span class="mm-pct">${fmtPct(mpPctCapPB)}</span>`
      : `${INR.format(marTotalCap)} <span class="mm-pct">${fmtPct(mpPctCapTot)}</span>`;
  }
  applyPosNeg('ampb-cap', isPerBed ? ampbCapPB : marTotalCap);

  setText('arpb-85', isPerBed ? INR.format(Math.round(arpbConst)) : INR.format(revTotal85));
  setText('acpb-85', isPerBed ? INR.format(Math.round(acpb85PB)) : INR.format(costTotal85));
  const ampb85El = document.getElementById('ampb-85');
  if(ampb85El){
    ampb85El.innerHTML = isPerBed
      ? `${INR.format(Math.round(ampb85PB))} <span class="mm-pct">${fmtPct(mpPct85PB)}</span>`
      : `${INR.format(marTotal85)} <span class="mm-pct">${fmtPct(mpPct85Tot)}</span>`;
  }
  applyPosNeg('ampb-85', isPerBed ? ampb85PB : marTotal85);

  // MoM deltas
  const t = trendByMonth(rows);
  if(t.length>=2){
    const last = t[t.length-1];
    const prev = t[t.length-2];
    const revDelta = (last.revenue - prev.revenue) / (prev.revenue || 1);
    const costDelta = (last.cost - prev.cost) / (prev.cost || 1);
    const marDelta = (last.margin - prev.margin) / (Math.abs(prev.margin) || 1);
    const arpuLast = last.occupied? last.revenue/last.occupied : 0;
    const arpuPrev = prev.occupied? prev.revenue/prev.occupied : 0;
    const arpuDelta = (arpuLast - arpuPrev) / (Math.abs(arpuPrev) || 1);
  const elRevMoM = document.getElementById('kpi-revenue-mom'); if(elRevMoM) elRevMoM.innerHTML = badgeDelta(revDelta);
  const elCostMoM = document.getElementById('kpi-cost-mom'); if(elCostMoM) elCostMoM.innerHTML = badgeDelta(costDelta, true);
  const elMarMoM = document.getElementById('kpi-margin-mom'); if(elMarMoM) elMarMoM.innerHTML = badgeDelta(marDelta);
  const elArpuMoM = document.getElementById('kpi-arpu-mom'); if(elArpuMoM) elArpuMoM.innerHTML = badgeDelta(arpuDelta);
    const mpLast = last.revenue? (last.margin/last.revenue) : 0;
    const mpPrev = prev.revenue? (prev.margin/prev.revenue) : 0;
    const mpDelta = (mpLast - mpPrev) / (Math.abs(mpPrev) || 1);
  const elMp = document.getElementById('kpi-marginpct-mom'); if(elMp) elMp.innerHTML = badgeDelta(mpDelta);
  } else {
    // If only one month in current view, compare that month to previous month from the full dataset
    const allTrend = trendByMonth(STATE.rows);
    const monthsInView = Array.from(new Set(rows.map(r=> r.month)));
    const selMonths = STATE.filters.months;
    const monthToUse = selMonths?.length===1 ? selMonths[0] : (monthsInView.length===1 ? monthsInView[0] : null);
    if(monthToUse){
      const idx = allTrend.findIndex(x=> x.month===monthToUse);
      const curr = allTrend[idx];
      const prev = idx>0 ? allTrend[idx-1] : null;
  if(prev){
        const revDelta = (curr.revenue - prev.revenue) / (prev.revenue || 1);
        const costDelta = (curr.cost - prev.cost) / (prev.cost || 1);
        const marDelta = (curr.margin - prev.margin) / (Math.abs(prev.margin) || 1);
        const arpuCurr = curr.occupied? curr.revenue/curr.occupied : 0;
        const arpuPrev = prev.occupied? prev.revenue/prev.occupied : 0;
        const arpuDelta = (arpuCurr - arpuPrev) / (Math.abs(arpuPrev) || 1);
    if(elRevMoM) elRevMoM.innerHTML = badgeDelta(revDelta);
    if(elCostMoM) elCostMoM.innerHTML = badgeDelta(costDelta, true);
    if(elMarMoM) elMarMoM.innerHTML = badgeDelta(marDelta);
        document.getElementById('kpi-arpu-mom').innerHTML = badgeDelta(arpuDelta);
        const mpCurr = curr.revenue? (curr.margin/curr.revenue) : 0;
        const mpPrev = prev.revenue? (prev.margin/prev.revenue) : 0;
        const mpDelta = (mpCurr - mpPrev) / (Math.abs(mpPrev) || 1);
        document.getElementById('kpi-marginpct-mom').innerHTML = badgeDelta(mpDelta);
        // show compare card
        renderCompareCard(curr, prev);
      } else {
        ['kpi-revenue-mom','kpi-cost-mom','kpi-margin-mom','kpi-arpu-mom','kpi-marginpct-mom'].forEach(id=>{ document.getElementById(id).textContent = '–'; });
      }
    } else {
      ['kpi-revenue-mom','kpi-cost-mom','kpi-margin-mom','kpi-arpu-mom','kpi-marginpct-mom'].forEach(id=>{ document.getElementById(id).textContent = '–'; });
    }
  }
}

function renderCompareCard(curr, prev){
  const card = document.getElementById('compare-card');
  if(!card || !curr || !prev){ if(card) card.style.display='none'; return; }
  card.style.display='block';
  // Current and previous values
  const occCurr = curr.capacity? curr.occupied/curr.capacity : 0;
  const occPrev = prev.capacity? prev.occupied/prev.capacity : 0;
  const arpuCurr = curr.occupied? curr.revenue/curr.occupied : 0;
  const arpuPrev = prev.occupied? prev.revenue/prev.occupied : 0;
  const mpCurr = curr.revenue? curr.margin/curr.revenue : 0;
  const mpPrev = prev.revenue? prev.margin/prev.revenue : 0;
  const ubCurr = Math.max(0, (curr.capacity||0) - (curr.occupied||0));
  const ubPrev = Math.max(0, (prev.capacity||0) - (prev.occupied||0));

  // Set values
  document.getElementById('cmp-rev-cur').textContent = INR.format(curr.revenue);
  document.getElementById('cmp-rev-prev').textContent = INR.format(prev.revenue);
  document.getElementById('cmp-rev-delta').innerHTML = badgeDelta((curr.revenue - prev.revenue)/(prev.revenue||1));

  document.getElementById('cmp-cost-cur').textContent = INR.format(curr.cost);
  document.getElementById('cmp-cost-prev').textContent = INR.format(prev.cost);
  document.getElementById('cmp-cost-delta').innerHTML = badgeDelta((curr.cost - prev.cost)/(prev.cost||1), true);

  document.getElementById('cmp-margin-cur').textContent = INR.format(curr.margin);
  document.getElementById('cmp-margin-prev').textContent = INR.format(prev.margin);
  applyPosNeg('cmp-margin-cur', curr.margin);
  applyPosNeg('cmp-margin-prev', prev.margin);
  document.getElementById('cmp-margin-delta').innerHTML = badgeDelta((curr.margin - prev.margin)/(Math.abs(prev.margin)||1));

  document.getElementById('cmp-mp-cur').textContent = percent(mpCurr);
  document.getElementById('cmp-mp-prev').textContent = percent(mpPrev);
  applyPosNeg('cmp-mp-cur', mpCurr);
  applyPosNeg('cmp-mp-prev', mpPrev);
  document.getElementById('cmp-mp-delta').innerHTML = badgeDelta((mpCurr-mpPrev)/(Math.abs(mpPrev)||1));

  document.getElementById('cmp-occ-cur').textContent = percent(occCurr);
  document.getElementById('cmp-occ-prev').textContent = percent(occPrev);
  document.getElementById('cmp-occ-delta').innerHTML = badgeDelta((occCurr-occPrev)/(Math.abs(occPrev)||1));

  document.getElementById('cmp-arpu-cur').textContent = INR.format(arpuCurr);
  document.getElementById('cmp-arpu-prev').textContent = INR.format(arpuPrev);
  document.getElementById('cmp-arpu-delta').innerHTML = badgeDelta((arpuCurr-arpuPrev)/(Math.abs(arpuPrev)||1));

  document.getElementById('cmp-ob-cur').textContent = COMMA.format(curr.occupied);
  document.getElementById('cmp-ob-prev').textContent = COMMA.format(prev.occupied);
  document.getElementById('cmp-ob-delta').innerHTML = badgeDelta((curr.occupied - prev.occupied)/Math.max(1,prev.occupied));

  document.getElementById('cmp-ub-cur').textContent = COMMA.format(ubCurr);
  document.getElementById('cmp-ub-prev').textContent = COMMA.format(ubPrev);
  document.getElementById('cmp-ub-delta').innerHTML = badgeDelta((ubPrev - ubCurr)/Math.max(1,ubPrev)); // decrease in unoccupied is good

  // CPBO compare (lower is better)
  const cpboCurr = (curr.capacity? curr.cost/curr.capacity : 0);
  const cpboPrev = (prev.capacity? prev.cost/prev.capacity : 0);
  const cpboCurrFmt = INR.format(Math.round(cpboCurr));
  const cpboPrevFmt = INR.format(Math.round(cpboPrev));
  setText('cmp-cpbo-cur', cpboCurrFmt);
  setText('cmp-cpbo-prev', cpboPrevFmt);
  const cpboDelta = (cpboCurr - cpboPrev) / Math.max(1, Math.abs(cpboPrev));
  const cpboDeltaEl = document.getElementById('cmp-cpbo-delta'); if(cpboDeltaEl){ cpboDeltaEl.innerHTML = badgeDelta(cpboDelta, true); }
}

function badgeDelta(delta, inverse=false){
  const good = inverse ? delta < 0 : delta > 0;
  const cls = good ? 'badge positive' : 'badge negative';
  const arrow = good ? '▲' : '▼';
  return `<span class="${cls}">${arrow} ${percent(delta)} MoM</span>`;
}

// Charts
let charts = {};
function initCharts(){
  charts.trend = echarts.init(document.getElementById('ec-trend'));
  charts.gauge = echarts.init(document.getElementById('ec-gauge'));
  charts.occTrend = echarts.init(document.getElementById('ec-occupancy-trend'));
  charts.topClients = echarts.init(document.getElementById('ec-top-clients'));
  charts.locations = echarts.init(document.getElementById('ec-locations'));
  charts.locAcpb = echarts.init(document.getElementById('ec-loc-acpb'));
  charts.acpuCompare = echarts.init(document.getElementById('ec-acpu-compare'));
  charts.share = echarts.init(document.getElementById('ec-share'));
  charts.arpuClients = echarts.init(document.getElementById('ec-arpu-clients'));
  // New charts
  charts.momGrouped = echarts.init(document.getElementById('ec-mom-grouped'));
  charts.yoyRev = echarts.init(document.getElementById('ec-yoy-revenue'));
  charts.yoyCost = echarts.init(document.getElementById('ec-yoy-cost'));
  charts.yoyMargin = echarts.init(document.getElementById('ec-yoy-margin'));
  charts.marginDelta = echarts.init(document.getElementById('ec-margin-delta'));
  charts.marginPctTrend = echarts.init(document.getElementById('ec-marginpct-trend'));
  charts.marginByClient = echarts.init(document.getElementById('ec-margin-by-client'));
  charts.marginPctLocation = echarts.init(document.getElementById('ec-marginpct-location'));
  // Operational
  charts.bedsStack = echarts.init(document.getElementById('ec-beds-stack'));
  charts.occLocation = echarts.init(document.getElementById('ec-occ-location'));
  // Financial
  charts.costTarget = echarts.init(document.getElementById('ec-cost-target'));
  charts.cumRevTarget = echarts.init(document.getElementById('ec-cumrev-target'));
  charts.revMoM = echarts.init(document.getElementById('ec-rev-mom'));
  charts.acpuMomFin = echarts.init(document.getElementById('ec-acpu-mom-fin'));
  window.addEventListener('resize', ()=> Object.values(charts).forEach(c=> c.resize()));
  // Enable tilt interactions
  enableChartTilt();
}

function clearAllCharts(){
  try{ Object.values(charts).forEach(c=> c && c.clear && c.clear()); }catch(e){}
}

function resetCharts(){
  try{ Object.keys(charts).forEach(k=> { const c = charts[k]; if(c && c.dispose){ try{ c.dispose(); }catch(e){} charts[k] = null; } }); }catch(e){}
  // Re-init chart instances on current DOM
  try{
    charts.trend = echarts.init(document.getElementById('ec-trend'));
    charts.gauge = echarts.init(document.getElementById('ec-gauge'));
    charts.occTrend = echarts.init(document.getElementById('ec-occupancy-trend'));
    charts.bedsStack = echarts.init(document.getElementById('ec-beds-stack'));
    charts.occLocation = echarts.init(document.getElementById('ec-occ-location'));
    charts.topClients = echarts.init(document.getElementById('ec-top-clients'));
    charts.locations = echarts.init(document.getElementById('ec-locations'));
  charts.locAcpb = echarts.init(document.getElementById('ec-loc-acpb'));
    charts.acpuCompare = echarts.init(document.getElementById('ec-acpu-compare'));
    charts.share = echarts.init(document.getElementById('ec-share'));
  charts.arpuClients = echarts.init(document.getElementById('ec-arpu-clients'));
    charts.yoyRev = echarts.init(document.getElementById('ec-yoy-revenue'));
    charts.yoyCost = echarts.init(document.getElementById('ec-yoy-cost'));
    charts.yoyMargin = echarts.init(document.getElementById('ec-yoy-margin'));
    charts.marginDelta = echarts.init(document.getElementById('ec-margin-delta'));
    charts.marginPctTrend = echarts.init(document.getElementById('ec-marginpct-trend'));
    charts.marginByClient = echarts.init(document.getElementById('ec-margin-by-client'));
    charts.marginPctLocation = echarts.init(document.getElementById('ec-marginpct-location'));
    charts.costTarget = echarts.init(document.getElementById('ec-cost-target'));
    charts.cumRevTarget = echarts.init(document.getElementById('ec-cumrev-target'));
    charts.revMoM = echarts.init(document.getElementById('ec-rev-mom'));
    charts.acpuMomFin = echarts.init(document.getElementById('ec-acpu-mom-fin'));
  }catch(e){ console.warn('resetCharts error', e); }
  // Re-enable tilt after re-init
  enableChartTilt();
}

// Apply fresh options to a chart ensuring a full update and repaint
function setChart(chart, option){
  if(!chart) return;
  try{
    // Apply unified theme defaults and emphasis
    const baseOpt = {
      animationDuration: 400,
      animationEasing: 'cubicOut',
      axisPointer: { type: 'shadow' },
      tooltip: {
        backgroundColor: 'rgba(14,17,40,.92)',
        borderColor: '#2a3168',
        textStyle: { color: '#eaf0ff' }
      }
    };
    // Lightweight deep merge
    const merge = (t,s)=>{
      if(Array.isArray(s)) return s;
      for(const k in s){
        if(s[k] && typeof s[k]==='object' && !Array.isArray(s[k])){ t[k] = merge(t[k]||{}, s[k]); }
        else { t[k] = s[k]; }
      }
      return t;
    };
    const opt = merge({}, baseOpt);
    // Add emphasis defaults for series
    if(option && Array.isArray(option.series)){
      option.series = option.series.map((ser)=>{
        const isBar = ser && (ser.type==='bar');
        const emph = {
          emphasis: {
            focus: 'series',
            blurScope: 'coordinateSystem',
            itemStyle: { shadowBlur: 18, shadowColor: 'rgba(30,201,151,.28)', borderWidth: isBar? 1: 0, borderColor: isBar? '#1ec997' : undefined }
          }
        };
        return merge({}, merge(ser||{}, emph));
      });
    }
    chart.setOption(merge(opt, option||{}), true);
    chart.resize();
  }catch(e){ console.warn('chart setOption failed:', e); }
}

// Subtle 3D tilt on chart cards
function enableChartTilt(){
  try{
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cards = document.querySelectorAll('.card.chart');
    cards.forEach((card)=>{
      card.classList.add('chart-tilt');
      if(reduce) return; // honor reduced motion
      const el = card.querySelector('.echart');
      if(!el) return;
      let raf = 0; let rx=0, ry=0;
      const max = 6; // deg
      function onMove(ev){
        const r = card.getBoundingClientRect();
        const cx = r.left + r.width/2; const cy = r.top + r.height/2;
        const dx = (ev.clientX - cx) / (r.width/2);
        const dy = (ev.clientY - cy) / (r.height/2);
        ry = Math.max(-1,Math.min(1, dx)) * max; // rotateY with x
        rx = -Math.max(-1,Math.min(1, dy)) * max; // rotateX with y
        if(!raf){ raf = requestAnimationFrame(()=>{ el.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`; raf=0; }); }
      }
      function onLeave(){ el.style.transform = 'none'; }
      card.addEventListener('mousemove', onMove);
      card.addEventListener('mouseleave', onLeave);
    });
  }catch(e){ /* no-op */ }
}

// ===================== FY Compare (Current vs Last 2 FY) =====================

// Parse a pasted financial matrix of the form with rows: Gross Revenue, Total Expenses, Gross Margin and columns Apr Act.. Mar
function parseFinancialMatrix(text, fyEndYY){
  if(!text) return null;
  const lines = String(text).split(/\r?\n/).map(s=> s.trim()).filter(Boolean);
  // Extract header months in sequence Apr..Mar (accept 'Apr Act', 'Apr', 'Apr-YY')
  const monthOrder = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'];
  let header = null;
  for(const ln of lines){
    const cells = ln.split(/\t|\s{2,}|,/).map(s=> s.trim());
    const countMonths = cells.filter(c=> monthOrder.some(m=> new RegExp('^'+m,'i').test(c))).length;
    if(countMonths>=3){ header = cells; break; }
  }
  const monthIdx = [];
  if(header){
    monthOrder.forEach(m=>{
      let idx = header.findIndex(h=> new RegExp('^'+m,'i').test(h));
      if(idx<0) idx = header.findIndex(h=> new RegExp('^'+m.slice(0,3),'i').test(h));
      monthIdx.push(idx);
    });
  }
  function pickRow(keywords){
    const rx = new RegExp(keywords.join('|'), 'i');
    const row = lines.find(ln=> rx.test(ln));
    if(!row) return null;
    const cells = row.split(/\t|\s{2,}|,/).map(s=> s.trim());
    const vals = monthOrder.map((m,i)=>{
      const idx = monthIdx[i];
      let v = idx>0 ? cells[idx] : cells[i+1];
      return parseFloat(String(v||'').replace(/[,₹]/g,'')) || 0;
    });
    return vals;
  }
  const revenue = pickRow(['Gross Revenue','Revenue']) || [];
  // Try expenses first, fallback to NPC/Operational if present
  let expenses = pickRow(['Total Expenses','Expenses']);
  if(!expenses){ expenses = pickRow(['NPC','Operational']) || []; }
  let margin = pickRow(['Gross Margin','Margin']);
  if(!margin && revenue.length){ margin = revenue.map((v,i)=> (v - (expenses?.[i]||0))); }
  // Many matrices are in Lakhs; if numbers are all small (<1000), upscale by 1e5
  function scaleIfLakhs(arr){
    if(!arr || !arr.length) return arr;
    const max = Math.max(...arr.map(v=> Math.abs(v||0)));
    if(max>1000) return arr.map(v=> Math.round(v));
    return arr.map(v=> Math.round((v||0)*1e5));
  }
  const revINR = scaleIfLakhs(revenue);
  const expINR = scaleIfLakhs(expenses);
  const marINR = margin && margin.length ? scaleIfLakhs(margin) : revINR.map((v,i)=> v - (expINR?.[i]||0));
  // Build monthly objects with MMM-YY labels based on fyEndYY
  const months = monthOrder.map((m, idx)=>{
    const yy = (idx<=8) ? (fyEndYY-1) : fyEndYY; // Apr..Dec belong to FY-1, Jan..Mar to FY end
    const mon = `${m}-${String(yy).padStart(2,'0')}`;
    return mon;
  });
  const list = months.map((m,i)=> ({ month:m, revenue: revINR[i]||0, cost: expINR[i]||0, margin: marINR[i]||((revINR[i]||0)-(expINR[i]||0)) }));
  return list;
}

// Parse simple rows: Month, Revenue, Cost, Margin (CSV or whitespace separated)
function parseTabularFinancialRows(text) {
  // Accepts TSV/CSV with columns: Month, (Sum of )?Rental Received|Rent Received, (Sum of )?Rental Paid|Rent Paid, Margin, Margin %
  const lines = text.trim().split(/\r?\n/);
  if (!lines.length) return [];
  const header = lines[0].split(/[\t,]/).map(s => s.trim().toLowerCase());
  const colMonth = header.findIndex(h => /month/.test(h));
  const colRecv = header.findIndex(h => /(sum of )?rental received|rent received/.test(h));
  const colPaid = header.findIndex(h => /(sum of )?rental paid|rent paid/.test(h));
  const colMargin = header.findIndex(h => /^margin$/.test(h));
  const colMarginPct = header.findIndex(h => /^margin\s*%$/.test(h));
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,]/).map(s => s.trim());
    if (!parts.length) continue;
    if (/grand total/i.test(parts[0])) continue;
    const m = parts[colMonth] || '';
    if (!m) continue;
    rows.push({
      month: m,
      revenue: toNumber(parts[colRecv]),
      cost: toNumber(parts[colPaid]),
      margin: toNumber(parts[colMargin]),
      marginPct: toNumber(parts[colMarginPct])
    });
  }
  return rows;
}
function parseFinancialRows(text){
  const lines = String(text||'').split(/\r?\n/).filter(Boolean);
  const split = (s)=>{
    if(/\s{2,}/.test(s)) return s.split(/\s{2,}/).map(x=> x.replace(/^"|"$/g,'').trim());
    return s.split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/).map(x=> x.replace(/^"|"$/g,'').trim());
  };
  if(!lines.length) return null;
  const header = split(lines[0]).map(h=> h.toLowerCase());
  const idx = (names)=> names.map(n=> header.indexOf(n)).find(i=> i>=0);
  const iMonth = idx(['month']);
  const iRev = idx(['sum of rental received','rental received','associate recovery','revenue']);
  const iCost = idx(['sum of rental paid','rental paid','total rental cost','cost']);
  const iMar = idx(['margin','gross margin']);
  if(iMonth==null || (iRev==null && iMar==null && iCost==null)) return null;
  const map = new Map();
  for(let li=1; li<lines.length; li++){
    const cells = split(lines[li]);
    if(!cells.length) continue;
    const m = normalizeMonth(cells[iMonth]||'');
    if(!m) continue;
    const rev = iRev!=null? parseINR(cells[iRev]) : 0;
    const cost = iCost!=null? parseINR(cells[iCost]) : 0;
    const mar = iMar!=null? parseINR(cells[iMar]) : (rev - cost);
    const cur = map.get(m) || { month:m, revenue:0, cost:0, margin:0 };
    cur.revenue += rev; cur.cost += cost; cur.margin += mar;
    map.set(m, cur);
  }
  return Array.from(map.values()).sort((a,b)=> monthKey(a.month)-monthKey(b.month));
}

function parseFinancialAny(text, fyEndYY){
  // Try tabular first (most robust for the 24-25 dataset), then simple rows, then matrix
  let list = parseTabularFinancialRows(text);
  if(list && list.length) return list;
  list = parseFinancialRows(text);
  if(list && list.length) return list;
  return parseFinancialMatrix(text, fyEndYY);
}

function preloadEmbeddedFYData(){
  try{
    if(!STATE.fycmp) STATE.fycmp = { fy1:null, fy2:null };
    if(!STATE.fycmp.fy1){
      const fy1 = parseFinancialAny(EMBED_FY1_TEXT, 25);
      if(fy1 && fy1.length) STATE.fycmp.fy1 = fy1;
    }
    if(!STATE.fycmp.fy2){
      const fy2 = parseFinancialAny(EMBED_FY2_TEXT, 24);
      if(fy2 && fy2.length) STATE.fycmp.fy2 = fy2;
    }
    saveFYCompare();
  }catch(e){ console.warn('preloadEmbeddedFYData error', e); }
}

function currentFYSeriesFromRows(rows){
  // Aggregate STATE.rows to monthly totals within latest FY
  if(!rows || !rows.length) return [];
  const months = Array.from(new Set(rows.map(r=> r.month))).sort((a,b)=> monthKey(a)-monthKey(b));
  const latestFY = months.map(m=> monthToFiscal(m).fy).filter(v=>!isNaN(v)).sort((a,b)=>a-b).pop();
  const monthsOrder = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'];
  const curMonths = monthsOrder.map((m,idx)=>{
    const yy = (idx<=8) ? (latestFY-1) : latestFY;
    return `${m}-${String(yy).padStart(2,'0')}`;
  });
  const g = groupBy(rows.filter(r=> monthToFiscal(r.month).fy===latestFY), r=> r.month);
  return curMonths.map(m=>{
    const list = g.get(m)||[];
    return {
      month: m,
      revenue: sum(list, r=> r.associateRecovery),
      cost: sum(list, r=> r.rentalCost),
      margin: sum(list, r=> r.margin)
    };
  });
}

function quartersFromMonthly(list){
  // Input: [{month, revenue, cost, margin}] for Apr..Mar. Return Q1..Q4 totals
  const q = [0,1,2,3].map(i=> ({ label:`Q${i+1}`, revenue:0, cost:0, margin:0 }));
  const idx = m=> ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'].indexOf(String(m).split('-')[0]);
  for(const r of list){
    const i = idx(r.month);
    if(i<0) continue;
    const qi = Math.floor(i/3);
    q[qi].revenue += r.revenue||0;
    q[qi].cost += r.cost||0;
    q[qi].margin += r.margin||0;
  }
  return q;
}

function halvesFromMonthly(list){
  const h = [{label:'H1', revenue:0, cost:0, margin:0},{label:'H2', revenue:0, cost:0, margin:0}];
  const idx = m=> ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'].indexOf(String(m).split('-')[0]);
  for(const r of list){
    const i = idx(r.month);
    if(i<0) continue;
    const hi = i<6 ? 0 : 1;
    h[hi].revenue += r.revenue||0;
    h[hi].cost += r.cost||0;
    h[hi].margin += r.margin||0;
  }
  return h;
}

function renderFYCompare(){
  try{
    const lakhs1 = (n)=> { const v = (Number(n)||0)/100000; const s = v.toFixed(1); return (s==='-0.0'?'0.0':s)+'L'; };
    // Prefer the consolidated sheet if present; else fall back to aggregated rows + pasted values
    const sheet = STATE.fycmp?.sheet;
    const cur = sheet?.cur?.length ? sheet.cur : currentFYSeriesFromRows(STATE.rows);
    let last = [];
    let fy2 = [];
    // Labels from sheet FY column (fallback to defaults)
    const curLabel = sheet?.curLabel || 'Current FY';
    let lastLabel = 'Last FY';
    let fy2Label = 'FY-2';
    if(sheet?.fy1?.length){
      last = sheet.fy1; lastLabel = sheet?.fy1Label || lastLabel;
    } else if(STATE.lastFY && document.getElementById('fycmp-use-lastfy')?.checked){
      const g = groupBy(STATE.lastFY, r=> r.month);
      last = Array.from(g.entries()).sort((a,b)=> monthKey(a[0])-monthKey(b[0])).map(([m, list])=> ({
        month: m,
        revenue: sum(list, r=> r.associateRecovery),
        cost: sum(list, r=> r.rentalCost),
        margin: sum(list, r=> r.margin)
      }));
    } else if(Array.isArray(STATE.fycmp?.fy1)){
      last = STATE.fycmp.fy1.slice();
    }
    if(sheet?.fy2?.length){ fy2 = sheet.fy2; fy2Label = sheet?.fy2Label || fy2Label; }
    else if(Array.isArray(STATE.fycmp?.fy2)){ fy2 = STATE.fycmp.fy2; }
    const monthsOrder = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'];
    const cats = monthsOrder.map(m=> m);
    const metric = document.getElementById('fycmp-metric')?.value || 'margin';
    const val = (x)=> (x? (metric==='revenue'? x.revenue : metric==='cost'? x.cost : x.margin) : 0);
    const asSeries = (list)=>{
      const map = new Map(list.map(o=> [String(o.month).split('-')[0], o]));
      return cats.map(m=> val(map.get(m)) || 0);
    };
    const curS = asSeries(cur);
    const lastS = last && last.length ? asSeries(last) : new Array(12).fill(0);
    const fy2S = fy2 && fy2.length ? asSeries(fy2) : new Array(12).fill(0);
    if(!window._fycmpMonthly){ window._fycmpMonthly = echarts.init(document.getElementById('ec-fycmp-monthly')); }
    window._fycmpMonthly.setOption({
      tooltip:{trigger:'axis', valueFormatter:v=> INR.format(v)},
      legend:{textStyle:{color:'#dbe2ff'}},
      xAxis:{type:'category',data:cats},
      yAxis:{type:'value',axisLabel:{formatter:v=> inrShort(v)}},
      series:[
        {name:curLabel, type:'line', smooth:true, data:curS, lineStyle:{width:3,color:'#6d7cff'},
         label:{show:true, position:'top', formatter:(p)=> lakhs1(p.value), color:'#dbe2ff', fontSize:10}},
        {name:lastLabel, type:'line', smooth:true, data:lastS, lineStyle:{width:2,type:'dashed',color:'#9aa3c7'},
         label:{show:true, position:'top', formatter:(p)=> lakhs1(p.value), color:'#c9d1ff', fontSize:10}},
        {name:fy2Label, type:'line', smooth:true, data:fy2S, lineStyle:{width:2,type:'dotted',color:'#ffd166'},
         label:{show:true, position:'top', formatter:(p)=> lakhs1(p.value), color:'#ffe29a', fontSize:10}}
      ]
    }, true);

    // MoM growth chart (Current FY only): Revenue, Cost, Margin % change
    const momPct = (arr, getter)=> arr.map((x,i)=>{
      if(i===0) return 0; const prev = getter(arr[i-1]); const curV = getter(x);
      return prev? Math.round(((curV - prev)/Math.abs(prev))*100) : 0;
    });
    const curRevMoM = momPct(cur, x=> x.revenue||0);
    const curCostMoM = momPct(cur, x=> x.cost||0);
    const curMarMoM = momPct(cur, x=> x.margin||0);
    if(!window._fycmpMoM){ window._fycmpMoM = echarts.init(document.getElementById('ec-fycmp-mom')); }
    window._fycmpMoM.setOption({
      tooltip:{trigger:'axis', valueFormatter:(v)=> Math.round(v)+'%'},
      legend:{textStyle:{color:'#dbe2ff'}},
      xAxis:{type:'category',data:cats},
      yAxis:{type:'value',axisLabel:{formatter:(v)=> Math.round(v)+'%'}},
      series:[
        {name:'Rev MoM %', type:'line', smooth:true, data:curRevMoM, lineStyle:{width:2,color:'#6d7cff'}},
        {name:'Cost MoM %', type:'line', smooth:true, data:curCostMoM, lineStyle:{width:2,color:'#ffd166'}},
        {name:'Margin MoM %', type:'line', smooth:true, data:curMarMoM, lineStyle:{width:3,color:'#1ec997'}}
      ]
    }, true);

    // Quarter chart
    const curQ = quartersFromMonthly(cur);
    const lastQ = quartersFromMonthly(last||[]);
    const fy2Q = quartersFromMonthly(fy2||[]);
    const qCats = ['Q1','Q2','Q3','Q4'];
    const pick = (arr)=> qCats.map((_,i)=> val(arr[i]));
    if(!window._fycmpQuarterly){ window._fycmpQuarterly = echarts.init(document.getElementById('ec-fycmp-quarterly')); }
    window._fycmpQuarterly.setOption({
      tooltip:{trigger:'axis', valueFormatter:v=> INR.format(v)},
      legend:{textStyle:{color:'#dbe2ff'}},
      xAxis:{type:'category',data:qCats},
      yAxis:{type:'value',axisLabel:{formatter:v=> inrShort(v)}},
      series:[
        {name:curLabel, type:'bar', data: pick(curQ), itemStyle:{color:'#6d7cff'},
         label:{show:true, position:'top', formatter:(p)=> lakhs1(p.value), color:'#dbe2ff'}},
        {name:lastLabel, type:'bar', data: pick(lastQ), itemStyle:{color:'#9aa3c7'},
         label:{show:true, position:'top', formatter:(p)=> lakhs1(p.value), color:'#c9d1ff'}},
        {name:fy2Label, type:'bar', data: pick(fy2Q), itemStyle:{color:'#ffd166'},
         label:{show:true, position:'top', formatter:(p)=> lakhs1(p.value), color:'#ffe29a'}}
      ]
    }, true);

    // Half-year chart
    const curH = halvesFromMonthly(cur);
    const lastH = halvesFromMonthly(last||[]);
    const fy2H = halvesFromMonthly(fy2||[]);
    const hCats = ['H1','H2'];
    const pickH = (arr)=> hCats.map((_,i)=> val(arr[i]));
    if(!window._fycmpHalf){ window._fycmpHalf = echarts.init(document.getElementById('ec-fycmp-half')); }
    window._fycmpHalf.setOption({
      tooltip:{trigger:'axis', valueFormatter:v=> INR.format(v)},
      legend:{textStyle:{color:'#dbe2ff'}},
      xAxis:{type:'category',data:hCats},
      yAxis:{type:'value',axisLabel:{formatter:v=> inrShort(v)}},
      series:[
        {name:curLabel, type:'bar', data: pickH(curH), itemStyle:{color:'#6d7cff'},
         label:{show:true, position:'top', formatter:(p)=> lakhs1(p.value), color:'#dbe2ff'}},
        {name:lastLabel, type:'bar', data: pickH(lastH), itemStyle:{color:'#9aa3c7'},
         label:{show:true, position:'top', formatter:(p)=> lakhs1(p.value), color:'#c9d1ff'}},
        {name:fy2Label, type:'bar', data: pickH(fy2H), itemStyle:{color:'#ffd166'},
         label:{show:true, position:'top', formatter:(p)=> lakhs1(p.value), color:'#ffe29a'}}
      ]
    }, true);
  }catch(e){ console.warn('renderFYCompare error', e); }
}

function saveFYCompare(){ try{ if(storageOK()) localStorage.setItem(STORE.fycmp, JSON.stringify(STATE.fycmp||{})); }catch(e){} }

// --- Firebase Sync ---
function fbStatus(el){
  const n = el || document.getElementById('fb-status');
  const t = document.getElementById('fb-last');
  const fmt = (ts)=> ts? new Date(ts).toLocaleTimeString() : '–';
  if(!n) return { set:(txt,ok)=>{}, time:()=>{} };
  return {
    set:(text, ok, tip)=>{ n.textContent = 'Firebase: ' + text; if(ok===true){ n.style.color = '#22c55e'; } else if(ok===false){ n.style.color = '#ef4444'; } else { n.style.color = '#f59e0b'; } n.title = tip || ''; },
    time:(ts)=> { if(t){ t.textContent = 'Last sync: ' + fmt(ts); } }
  };
}

// Centralized reporter for Firebase errors (sets badge tooltip with code/message)
function fbReportError(where, err){
  try{
    const code = err && (err.code || err.name) || 'unknown-error';
    const msg = err && (err.message || String(err)) || '';
    const s = fbStatus();
    s.set('Offline', false, `${where}: ${code}\n${msg}`);
  }catch(_){/* no-op */}
}

async function fbEnsureAuth(){
  if(!(window.__fb && __fb.auth)) return null;
  try{
    const cur = __fb.auth.currentUser; if(cur){ STATE.sync.uid = cur.uid; return cur; }
    const cred = await __fb.auth.signInAnonymously();
    STATE.sync.uid = cred.user.uid; return cred.user;
  }catch(e){ console.warn('Anon auth failed', e); fbReportError('auth', e); return null; }
}

function fbDocRef(){ if(!(window.__fb && __fb.db && STATE.sync.uid)) return null; return __fb.db.collection('dashboards').doc(STATE.sync.uid); }

function serializeForSync(){
  // Keep payload lean; avoid large raw workbook buffers
  return {
    // rows saved as chunked subcollection
    lastFY: STATE.lastFY,
    filters: STATE.filters,
    fycmp: STATE.fycmp,
    lastUpdated: new Date().toISOString(),
    version: 2,
    rowsChunks: STATE.sync.metaCount
  };
}

function applyRemotePayload(p){
  try{
    if(!p) return;
    // Only adopt remote rows if non-empty; avoid overwriting with empty arrays
    if(Array.isArray(p.rows) && p.rows.length){ STATE.rows = p.rows; }
    if(p.lastFY){ STATE.lastFY = Array.isArray(p.lastFY)? p.lastFY : STATE.lastFY; }
    if(p.filters){ STATE.filters = Object.assign(STATE.filters, p.filters); }
    if(p.fycmp){ STATE.fycmp = Object.assign(STATE.fycmp||{}, p.fycmp); }
    // Rebuild views after remote load
    applyFilters();
    renderAll();
  }catch(e){ console.warn('applyRemotePayload error', e); }
}

async function fbPush(){
  const s = fbStatus();
  if(!(window.__fb && __fb.db)){ s.set('Offline', false); return; }
  try{
    s.set('Connecting...', null);
    const user = await fbEnsureAuth(); if(!user){ s.set('Offline', false); return; }
    const ref = fbDocRef(); if(!ref){ s.set('Offline', false); return; }
    // Write rows in chunks to avoid 1MB doc limit
    const rows = Array.isArray(STATE.rows)? STATE.rows : [];
    const CHUNK_SIZE = 200;
    const chunks = Math.ceil(rows.length / CHUNK_SIZE);
    const coll = ref.collection('rows');
    // Delete extras if shrinking
    if(STATE.sync.metaCount > chunks){
      for(let i=chunks; i<STATE.sync.metaCount; i++){
        try{ await coll.doc(`c_${i}`).delete(); }catch(_){ }
      }
    }
    // Write/update chunks
    for(let i=0; i<chunks; i++){
      const slice = rows.slice(i*CHUNK_SIZE, (i+1)*CHUNK_SIZE);
      await coll.doc(`c_${i}`).set({ idx:i, rows: slice }, { merge:true });
    }
    STATE.sync.metaCount = chunks;
    const payload = serializeForSync();
    await ref.set(payload, { merge:true });
    STATE.sync.lastPush = Date.now();
    STATE.sync.connected = true;
    s.set('Connected', true); s.time(STATE.sync.lastPush);
  }catch(e){ console.warn('fbPush failed', e); STATE.sync.connected = false; fbReportError('push', e); }
}

async function fbPull(){
  const s = fbStatus();
  if(!(window.__fb && __fb.db)){ s.set('Offline', false); return; }
  try{
    s.set('Connecting...', null);
    const user = await fbEnsureAuth(); if(!user){ s.set('Offline', false); return; }
    const ref = fbDocRef(); if(!ref){ s.set('Offline', false); return; }
    const snap = await ref.get();
    if(snap.exists){
      const data = snap.data();
      const remoteT = Date.parse(data.lastUpdated||0) || 0;
      const localT = Math.max(STATE.sync.lastPush||0, STATE.sync.lastPull||0);
      // Load row chunks
      const count = data.rowsChunks || 0;
      const coll = ref.collection('rows');
      const parts = [];
      for(let i=0;i<count;i++){
        try{ const d = await coll.doc(`c_${i}`).get(); if(d.exists){ const v = d.data(); if(Array.isArray(v.rows)) parts.push(v.rows); } }catch(_){ }
      }
      const allRows = parts.flat();
      const merged = Object.assign({}, data);
      merged.rows = allRows;
      if(remoteT && remoteT >= localT){ applyRemotePayload(merged); }
      STATE.sync.metaCount = count;
      STATE.sync.connected = true; s.set('Connected', true);
      s.time(Date.now());
    } else {
      // If no remote doc yet, push initial state
      await fbPush();
    }
    STATE.sync.lastPull = Date.now();
  }catch(e){ console.warn('fbPull failed', e); STATE.sync.connected = false; fbReportError('pull', e); }
}

function startAutoSync(){
  try{ if(STATE.sync.timer) clearInterval(STATE.sync.timer); }catch(_){}
  STATE.sync.timer = setInterval(async ()=>{
    // Pull first then push to avoid stomping remote newer data
    await fbPull();
    await fbPush();
  }, 2000);
}


function renderCharts(){
  // Reset chart instances so new options fully reflect current filters and avoid stale state
  resetCharts();
  const rows = STATE.filtered;
  const trend = trendByMonth(rows);
  // If a single month is selected (via filter-month), compare to previous month in trend
  const selectedMonths = STATE.filters.months;
  let highlight = null;
  if(selectedMonths && selectedMonths.length===1){
    const target = selectedMonths[0];
    const idx = trend.findIndex(x=> x.month===target);
    if(idx>=0){
      highlight = { curr: trend[idx], prev: trend[idx-1] };
    }
  }
  // Compute Cost @85% occupancy (total cost remains invariant to occupancy under rental model)
  const projCost80_overview = trend.map(x=> x.cost);

  setChart(charts.trend, {
    tooltip:{trigger:'axis', valueFormatter: v=> INR.format(v)},
    legend:{textStyle:{color:'#dbe2ff'}},
    grid:{left:40,right:12,top:30,bottom:30},
    xAxis:{type:'category',data:trend.map(x=>x.month),axisLine:{lineStyle:{color:'#5661a8'}}},
    yAxis:{type:'value',axisLabel:{color:'#9aa3c7',formatter:(v)=> inrShort(v)}},
    series:[
      {name:'Revenue', type:'line', smooth:true, data:trend.map(x=>x.revenue), lineStyle:{width:3,color:'#6d7cff'}, areaStyle:{color:'rgba(109,124,255,.15)'}},
      {name:'Cost', type:'line', smooth:true, data:trend.map(x=>x.cost), lineStyle:{width:3,color:'#ffd166'}, areaStyle:{color:'rgba(255,209,102,.08)'}},
  {name:'Cost @85% Occ', type:'line', smooth:true, data:projCost80_overview, lineStyle:{width:2,color:'#9aa3c7',type:'dashed'}},
      {name:'Margin', type:'bar', data:trend.map(x=>x.margin), itemStyle:{color:(p)=> p.data>=0?'#1ec997':'#ff5d7a'}, label:{show:true, formatter:(p)=> inrShort(p.data), position:'top', color:'#dbe2ff', fontSize:10}},
      ...(highlight? [{
        name:'Selected vs Prev Δ', type:'line', data: trend.map((x,i)=> i===trend.findIndex(y=> y.month===highlight.curr.month)? highlight.curr.margin - (highlight.prev? highlight.prev.margin: 0) : null),
        lineStyle:{color:'#e05d3b',width:2}, symbolSize:8
      }]:[])
    ]
  });

  const occupancyAvg = trend.length? (trend.reduce((a,b)=> a + b.occupied,0) / Math.max(1, trend.reduce((a,b)=> a+b.capacity,0))) : 0;
  setChart(charts.gauge, {
    series:[{
      type:'gauge', startAngle:210, endAngle:-30, min:0, max:100,
      progress:{show:false},
      axisLine:{lineStyle:{width:0, color:[[1,'transparent']], opacity:0}},
      pointer:{show:false},
      axisTick:{show:false}, splitLine:{show:false}, axisLabel:{show:false},
      detail:{show:false},
      data:[{value: occupancyAvg*100}]
    }]
  });
  const occLabel = document.getElementById('occ-label');
  if(occLabel){ occLabel.textContent = `${Math.round(occupancyAvg*100)}%`; }

  setChart(charts.occTrend, {
    tooltip:{trigger:'axis'},
    grid:{left:40,right:12,top:20,bottom:30},
    xAxis:{type:'category',data:trend.map(x=>x.month),axisLine:{lineStyle:{color:'#5661a8'}}},
    yAxis:{type:'value',axisLabel:{formatter:(v)=> Math.round(v)+'%'}},
    series:[
      {name:'Occupancy %', type:'line', smooth:true, data:trend.map(x=> x.capacity? Math.round(x.occupied/x.capacity*100) : 0), lineStyle:{color:'#e05d3b',width:3}},
  {name:'Target 85%', type:'line', data:trend.map(()=>85), lineStyle:{type:'dashed',color:'#1ec997'}},
      // Break-even occupancy %: cost / ARPB where ARPB = revenue/occupied (fallback to cost/capacity)
      {name:'Break-even Occ %', type:'line', data:trend.map(x=>{
        const cap = x.capacity||0, occ = x.occupied||0, rev = x.revenue||0, cost = x.cost||0;
        if(cap<=0) return 0;
        const arpb = occ>0 ? rev/occ : 0;
        const beOcc = arpb>0 ? (cost/arpb) : cap; // beds
        const pct = Math.max(0, Math.min(100, Math.round((beOcc/cap)*100)));
        return pct;
      }), lineStyle:{type:'dotted',color:'#9aa3c7'} }
    ]
  });

  const top = topClients(rows);
  const topS = top.map(x=> ({short: shortClientName(x.client), full:x.full || x.client, margin:x.margin}));
  setChart(charts.topClients, {
    tooltip:{formatter:(p)=> `${p.data.full || p.name}<br/>${INR.format(p.data.value || p.data)}`},
    grid:{left:100,right:12,top:10,bottom:20},
    xAxis:{type:'value',axisLabel:{formatter:(v)=> inrShort(v)}},
    yAxis:{type:'category',data:topS.map(x=> x.short)},
    series:[{type:'bar',data:topS.map(x=> ({value:x.margin, full:x.full})), itemStyle:{color:(p)=> p.data.value>=0?'#6d7cff':'#ff5d7a'}, label:{show:true, formatter:(p)=> inrShort(p.data.value), position:'right', color:'#dbe2ff', fontSize:10}}]
  });
  // compute client aggregates used elsewhere
  const gAll = groupBy(rows, r=> r.client);
  const all = Array.from(gAll.entries()).map(([client, list])=> ({ client, margin: sum(list, r=> r.margin) }));

  const loc = locationPerformance(rows);
  setChart(charts.locations, {
  tooltip:{formatter: (p)=> `${p.name}<br/>Margin: ${INR.format(p.data.margin)}<br/>Revenue: ${INR.format(p.data.revenue)}<br/>Occ: ${Math.round(p.data.occupancy*100)}%`},
    grid:{left:100,right:12,top:10,bottom:20},
    xAxis:{type:'value',axisLabel:{formatter:(v)=> inrShort(v)}},
    yAxis:{type:'category',data:loc.map(x=> x.name)},
    series:[{type:'bar',data:loc.map(x=> ({value:x.margin, ...x})), itemStyle:{color:(p)=> p.data.value>=0?'#1ec997':'#ff5d7a'}, label:{show:true, formatter:(p)=> inrShort(p.data.value), position:'right', color:'#dbe2ff', fontSize:10}}]
  });

  // Location-wise Avg Cost per Bed (Actual)
  // Make this chart reflect the Month filter exactly: explicitly scope to selected months if provided.
  // Prefer DOM selection for months (source of truth for what user visibly selected),
  // fallback to STATE.filters.months.
  let monthsSelAcpb = [];
  try{
    const monthSelEl = document.getElementById('filter-month');
    if(monthSelEl){
      monthsSelAcpb = Array.from(monthSelEl.selectedOptions||[]).map(o=> o.value).filter(Boolean);
    }
  }catch(e){ /* ignore */ }
  if(!monthsSelAcpb.length){ monthsSelAcpb = (STATE.filters.months || []).slice(); }
  // Intersect selected months with months present in current filtered rows
  if(monthsSelAcpb.length){
    const monthsInView = new Set(rows.map(r=> r.month));
    for(let i=monthsSelAcpb.length-1;i>=0;i--){ if(!monthsInView.has(monthsSelAcpb[i])) monthsSelAcpb.splice(i,1); }
  }
  const rowsForAcpb = monthsSelAcpb.length ? rows.filter(r=> monthsSelAcpb.includes(r.month)) : rows;
  const gLoc = groupBy(rowsForAcpb, r=> r.location);
  const locAcpb = Array.from(gLoc.entries()).map(([location, list])=> {
    const occSum = sum(list, r=> r.occupiedBeds);
    const costSum = sum(list, r=> r.rentalCost);
    const acpb = occSum ? Math.round(costSum / occSum) : 0;
    return { location, acpb, occSum, costSum };
  }).sort((a,b)=> b.acpb - a.acpb);
  // Build a concise subtitle indicating selected months (helps verify scope)
  let acpbSubtitle = '';
  if(monthsSelAcpb.length===1){ acpbSubtitle = monthsSelAcpb[0]; }
  else if(monthsSelAcpb.length>1){
    const sorted = monthsSelAcpb.slice().sort((a,b)=> monthKey(a)-monthKey(b));
    acpbSubtitle = `${sorted[0]} … ${sorted[sorted.length-1]} (${sorted.length} months)`;
  }
  const topPad = acpbSubtitle ? 36 : 10;
  setChart(charts.locAcpb, {
    title: acpbSubtitle ? { subtext: acpbSubtitle, left: 'center', subtextStyle:{ color:'#9aa8ff' } } : undefined,
    tooltip:{formatter:(p)=> {
      const d = p.data || {}; const val = p.data?.value || 0;
      const cost = d.costSum!=null ? d.costSum : 0; const occ = d.occSum!=null ? d.occSum : 0;
      return `${p.name}<br/>Cost: ₹ ${COMMA.format(cost)}<br/>Occ Beds: ${COMMA.format(occ)}<br/>ACPB: ₹ ${COMMA.format(val)}/occ bed`;
    }},
    grid:{left:140,right:12,top:topPad,bottom:20},
    xAxis:{type:'value',axisLabel:{formatter:(v)=> INR.format(v).replace('₹','')}},
    yAxis:{type:'category',data:locAcpb.map(x=> x.location)},
    series:[{type:'bar', data: locAcpb.map(x=> ({value:x.acpb, name:x.location, occSum:x.occSum, costSum:x.costSum})), itemStyle:{color:'#ffd166'}}]
  });

  // ARPU by Client (Avg Revenue per Occupied Bed)
  (function renderArpuByClient(){
    const g = groupBy(rows, r=> r.client);
    const data = Array.from(g.entries()).map(([client, list])=>{
      const occ = sum(list, r=> r.occupiedBeds);
      const rev = sum(list, r=> r.associateRecovery);
      // most frequent full name for tooltip
      const freq = new Map();
      list.forEach(r=> freq.set(r.clientFull, (freq.get(r.clientFull)||0)+1));
      const full = Array.from(freq.entries()).sort((a,b)=> b[1]-a[1])[0]?.[0] || client;
  // Compute ARPU with decimals preserved (₹ per occupied bed)
  return { client, full, occ, rev, arpu: occ? (rev/occ) : 0 };
    }).filter(x=> x.client && x.occ>0)
      .sort((a,b)=> b.arpu - a.arpu);
    const names = data.map(x=> shortClientName(x.client));
    const TARGET_ARPU = 1500;
  const targetColor = '#1ec997'; // unified target color (green)
  // Use short currency for display (e.g., 1.4K) specifically for ARPU by Client
  const fmtARPU = (v)=> `₹${inrShort(v)}`;

    setChart(charts.arpuClients, {
  tooltip:{formatter:(p)=> `${data[p.dataIndex].full}<br/>ARPU: ${fmtARPU(p.data)}<br/>Occupied Beds: ${COMMA.format(data[p.dataIndex].occ)}<br/>Revenue: ${INR.format(data[p.dataIndex].rev)}`},
  grid:{left:140,right:40,top:20,bottom:20},
  xAxis:{type:'value',axisLabel:{formatter:(v)=> fmtARPU(v).replace('₹','')}},
      yAxis:{type:'category',data:names},
      series:[{
        type:'bar',
        data:data.map(x=> x.arpu),
        itemStyle:{ color:(p)=> (p.data >= TARGET_ARPU ? targetColor : '#6d7cff') },
  // Show ARPU values in short format on bar labels
  label:{show:true, formatter:(p)=> fmtARPU(p.data), position:'right', color:'#dbe2ff', fontSize:10},
        markLine:{
          symbol:['rect','rect'],
          symbolSize:6,
          animation:false,
          lineStyle:{type:'dashed', color:targetColor, width:4, opacity:1},
          z: 100,
          zlevel: 2,
          data:[{ xAxis: TARGET_ARPU, name:'Target' }],
          label:{
            formatter:'Target 1500',
            position:'end',
            color:'#ffffff',
            backgroundColor:targetColor,
            padding:[2,6],
            borderRadius:4,
            fontSize:12,
            fontWeight:'bold',
            shadowBlur:6,
            shadowColor:'rgba(0,0,0,0.3)'
          }
        }
      }]
    });
  })();

  const share = revenueShareByClient(rows).map(s=> ({...s, name: shortClientName(s.name)}));
  setChart(charts.share, {
    tooltip:{formatter:(p)=> `${p.data.full}<br/>${INR.format(p.data.value)} (${Math.round(p.percent)}%)`},
    series:[{
      type:'pie',
      radius:['35%','70%'],
      label:{
        color:'#eaf0ff',
        formatter:(p)=> `${p.name}\n${Math.round(p.percent)}%`,
        fontSize:10
      },
      labelLine:{length:8,length2:6,smooth:false},
      data: share
    }]
  });

  // Overview: Cost per occupied bed vs Cost per bed at 85% occupancy
  const acpuSeries2 = trend.map(x=> (x.occupied? Math.round(x.cost/x.occupied) : 0));
  const acpu80Series2 = trend.map(x=>{
    const capacity = x.capacity||0; const totalCost = x.cost||0;
    const cpbAtCap = capacity ? (totalCost/capacity) : 0;
    const acpuTarget = 0.85 ? Math.round(cpbAtCap / 0.85) : 0;
    return acpuTarget;
  });
  const cpboSeries = trend.map(x=> (x.capacity? Math.round(x.cost/x.capacity) : 0));
  setChart(charts.acpuCompare, {
    tooltip:{trigger:'axis', valueFormatter:(v)=> INR.format(v)},
    legend:{textStyle:{color:'#dbe2ff'}},
    xAxis:{type:'category',data:trend.map(x=> x.month)},
    yAxis:{type:'value',axisLabel:{formatter:(v)=> INR.format(v).replace('₹','')}},
    series:[
      {name:'Rental Cost/Bed (Occupied)', type:'line', data: acpuSeries2, smooth:true, lineStyle:{width:3,color:'#6d7cff'}},
  {name:'Rental Cost/Bed @85% Occ', type:'line', data: acpu80Series2, smooth:true, lineStyle:{type:'dashed',color:'#ffd166',width:3}},
  {name:'Rental Cost/Bed (100% Capacity)', type:'line', data: cpboSeries, smooth:true, lineStyle:{width:3,color:'#1ec997'}}
    ]
  });

  // M-o-M grouped % change chart (revenue, cost, margin, ARPU)
  const t2 = trendByMonth(rows);
  const mm = t2.map((x,i,arr)=>{
    const p = i>0 ? arr[i-1] : null;
    const arpu = x.occupied? x.revenue/x.occupied : 0;
    const arpuPrev = p && p.occupied ? p.revenue/p.occupied : 0;
    return {
      month:x.month,
      rev: p? ((x.revenue-(p.revenue||0))/Math.max(1,(p.revenue||1)))*100 : 0,
      cost: p? ((x.cost-(p.cost||0))/Math.max(1,(p.cost||1)))*100 : 0,
      margin: p? ((x.margin-(p.margin||0))/Math.max(1,Math.abs(p.margin)||1))*100 : 0,
      arpu: p? ((arpu-arpuPrev)/Math.max(1,Math.abs(arpuPrev)||1))*100 : 0,
    };
  });
  setChart(charts.momGrouped, {
    tooltip:{trigger:'axis', valueFormatter:(v)=> Math.round(v)+'%'},
    legend:{textStyle:{color:'#dbe2ff'}},
    xAxis:{type:'category',data:mm.map(x=>x.month)},
    yAxis:{type:'value',axisLabel:{formatter:(v)=> v+'%'}},
    series:[
      {name:'Revenue %', type:'bar', data:mm.map(x=>x.rev), itemStyle:{color:'#6d7cff'}, label:{show:true, formatter:(p)=> Math.round(p.data)+'%', position:'top', color:'#dbe2ff', fontSize:10}},
      {name:'Cost %', type:'bar', data:mm.map(x=>x.cost), itemStyle:{color:'#ffd166'}, label:{show:true, formatter:(p)=> Math.round(p.data)+'%', position:'top', color:'#dbe2ff', fontSize:10}},
      {name:'Margin %', type:'bar', data:mm.map(x=>x.margin), itemStyle:{color:(p)=> p.data>=0?'#1ec997':'#ff5d7a'}, label:{show:true, formatter:(p)=> Math.round(p.data)+'%', position:'top', color:'#dbe2ff', fontSize:10}},
      {name:'ARPU %', type:'bar', data:mm.map(x=>x.arpu), itemStyle:{color:'#e05d3b'}, label:{show:true, formatter:(p)=> Math.round(p.data)+'%', position:'top', color:'#dbe2ff', fontSize:10}},
    ]
  });

  // YoY FY comparison split into three charts (Apr–Mar)
  try{
    // Use filtered rows for current FY series so YoY respects filters
    const cur = trendByMonth(rows);
    const monthsOrder = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'];
    const curMap = new Map(cur.map(x=> [String(x.month).split('-')[0], x]));
    const last = trendByMonth(STATE.lastFY?.length ? STATE.lastFY : []);
    const lastMap = new Map(last.map(x=> [String(x.month).split(/[-']/)[0].replace(/\s+/g,'').slice(0,3), x]));
    const cats = monthsOrder;
    const buildPair = (selector)=> ({
      cur: cats.map(m=> selector(curMap.get(m)) || 0),
      last: cats.map(m=> selector(lastMap.get(m)) || 0)
    });
    const rev = buildPair(x=> x?.revenue);
    const cost = buildPair(x=> x?.cost);
    const margin = buildPair(x=> x?.margin);

  setChart(charts.yoyRev, {
      tooltip:{trigger:'axis', valueFormatter:(v)=> INR.format(v)},
      legend:{textStyle:{color:'#dbe2ff'}},
      xAxis:{type:'category',data:cats},
      yAxis:{type:'value',axisLabel:{formatter:(v)=> inrShort(v)}},
      series:[
        {name:'Revenue (Current FY)', type:'line', smooth:true, data:rev.cur, lineStyle:{width:3,color:'#6d7cff'}},
        {name:'Revenue (Last FY)', type:'line', smooth:true, data:rev.last, lineStyle:{width:2,type:'dashed',color:'#9aa3c7'}}
      ]
    });

  setChart(charts.yoyCost, {
      tooltip:{trigger:'axis', valueFormatter:(v)=> INR.format(v)},
      legend:{textStyle:{color:'#dbe2ff'}},
      xAxis:{type:'category',data:cats},
      yAxis:{type:'value',axisLabel:{formatter:(v)=> inrShort(v)}},
      series:[
        {name:'Cost (Current FY)', type:'bar', data:cost.cur, itemStyle:{color:'rgba(255,209,102,.85)'}, label:{show:true, formatter:(p)=> inrShort(p.data), position:'top', color:'#dbe2ff', fontSize:10}},
        {name:'Cost (Last FY)', type:'bar', data:cost.last, itemStyle:{color:'rgba(154,163,199,.7)'}, label:{show:true, formatter:(p)=> inrShort(p.data), position:'top', color:'#dbe2ff', fontSize:10}}
      ]
    });

  setChart(charts.yoyMargin, {
      tooltip:{trigger:'axis', valueFormatter:(v)=> INR.format(v)},
      legend:{textStyle:{color:'#dbe2ff'}},
      xAxis:{type:'category',data:cats},
      yAxis:{type:'value',axisLabel:{formatter:(v)=> inrShort(v)}},
      series:[
        {name:'Margin (Current FY)', type:'line', smooth:true, data:margin.cur, lineStyle:{width:3,color:'#1ec997'}},
        {name:'Margin (Last FY)', type:'line', smooth:true, data:margin.last, lineStyle:{width:2,type:'dashed',color:'#9aa3c7'}}
      ]
    });
  }catch(e){ /* silent if lastFY not available */ }

  // Margin delta by month (absolute)
  const marginDelta = t2.map((x,i,arr)=> i>0 ? x.margin-(arr[i-1].margin||0) : 0);
  setChart(charts.marginDelta, {
    tooltip:{trigger:'axis', valueFormatter: v=> INR.format(v)},
    xAxis:{type:'category',data:t2.map(x=>x.month)},
    yAxis:{type:'value'},
    series:[{type:'bar', data: marginDelta, itemStyle:{color:(p)=> p.data>=0?'#1ec997':'#ff5d7a'}, label:{show:true, formatter:(p)=> inrShort(p.data), position:'top', color:'#dbe2ff', fontSize:10}}]
  });

  // Margin % trend
  setChart(charts.marginPctTrend, {
    tooltip:{trigger:'axis'},
    xAxis:{type:'category',data:t2.map(x=>x.month)},
    yAxis:{type:'value',axisLabel:{formatter:(v)=> Math.round(v)+'%'}},
    series:[{type:'line', smooth:true, data:t2.map(x=> x.revenue? Math.round(x.margin/x.revenue*100) : 0), lineStyle:{width:3,color:'#1ec997'}}]
  });

  // Margin by client (all)
  const gClients = groupBy(rows, r=> r.client);
  const allClients = Array.from(gClients.entries()).map(([client, list])=> ({
    client,
    short: shortClientName(client),
    full: list[0]?.clientFull || client,
    margin: sum(list, r=> r.margin)
  })).sort((a,b)=> b.margin-a.margin);
  setChart(charts.marginByClient, {
    tooltip:{formatter:(p)=> `${p.data.full || p.name}<br/>${INR.format(p.data.value || p.data)}`},
    grid:{left:120,right:12,top:10,bottom:20},
    xAxis:{type:'value',axisLabel:{formatter:(v)=> inrShort(v)}},
    yAxis:{type:'category',data:allClients.map(x=> x.short)},
    series:[{type:'bar', data: allClients.map(x=> ({value:x.margin, full:x.full})), itemStyle:{color:(p)=> p.data.value>=0?'#6d7cff':'#ff5d7a'}, label:{show:true, formatter:(p)=> inrShort(p.data.value), position:'right', color:'#dbe2ff', fontSize:10}}]
  });
  // Leaderboards
  const best5 = allClients.slice(0,5);
  const worst5 = allClients.slice(-5).reverse();
  const bestEl = document.getElementById('lb-best');
  const worstEl = document.getElementById('lb-worst');
  if(bestEl && worstEl){
    bestEl.innerHTML = best5.map(x=> `<li title="${x.client}">${shortClientName(x.client)} — <strong>${INR.format(x.margin)}</strong></li>`).join('');
    worstEl.innerHTML = worst5.map(x=> `<li title="${x.client}">${shortClientName(x.client)} — <strong class="neg">${INR.format(x.margin)}</strong></li>`).join('');
  }

  // Margin % by location
  const locs = locationPerformance(rows);
  charts.marginPctLocation.setOption({
    tooltip:{formatter:(p)=> `${p.name}<br/>Margin %: ${Math.round(p.data.value)}%`},
    grid:{left:120,right:12,top:10,bottom:20},
    xAxis:{type:'value',axisLabel:{formatter:(v)=> Math.round(v)+'%'}},
    yAxis:{type:'category',data:locs.map(x=> x.name)},
    series:[{type:'bar', data:locs.map(x=> ({value: (x.revenue? (x.margin/x.revenue*100):0)})), itemStyle:{color:'#e05d3b'}, label:{show:true, formatter:(p)=> Math.round(p.data.value)+'%', position:'right', color:'#dbe2ff', fontSize:10}}]
  });

  // (Moved to Overview) Occupancy visuals exist via gauge and trend already

  // Beds utilization stack by month (Occupied vs Unoccupied)
  const catsBeds = trend.map(x=> x.month);
  const occSeries = trend.map(x=> x.occupied || 0);
  const unoccSeries = trend.map(x=> Math.max(0, (x.capacity||0) - (x.occupied||0)));
  setChart(charts.bedsStack, {
    tooltip:{
      trigger:'axis', axisPointer:{type:'shadow'},
      formatter:(params)=>{
        const axis = params?.[0]?.axisValue || '';
        let occ=0, unocc=0; params.forEach(p=>{ if(p.seriesName==='Occupied') occ = p.value; if(p.seriesName==='Unoccupied') unocc = p.value; });
        const cap = (occ||0) + (unocc||0);
        const pct = cap ? Math.round((occ/cap)*100) : 0;
        return `${axis}<br/>Occupied: ${COMMA.format(occ)}<br/>Unoccupied: ${COMMA.format(unocc)}<br/>Capacity: ${COMMA.format(cap)}<br/>Occ: ${pct}%`;
      }
    },
    legend:{textStyle:{color:'#dbe2ff'}},
    grid:{left:60,right:12,top:24,bottom:28},
    xAxis:{type:'category',data:catsBeds},
    yAxis:{type:'value',axisLabel:{formatter:(v)=> COMMA.format(v)}},
    series:[
      {name:'Occupied', type:'bar', stack:'beds', data:occSeries, itemStyle:{color:'#1ec997'}, label:{show:true, position:'top', color:'#dbe2ff', fontSize:10}},
      {name:'Unoccupied', type:'bar', stack:'beds', data:unoccSeries, itemStyle:{color:'#ff5d7a'}, label:{show:true, position:'top', color:'#dbe2ff', fontSize:10}}
    ]
  });

  // Location occupancy vs target (sorted descending by occupancy)
  const occTarget = 85; // target occupancy % (can be made configurable)
  const locsSorted = locs.slice().sort((a,b)=> (b.occupancy||0) - (a.occupancy||0));
  setChart(charts.occLocation, {
    tooltip:{formatter:(p)=> `${p.name}: ${Math.round(p.value)}%`},
    grid:{left:120,right:60,top:32,bottom:20,containLabel:true},
    xAxis:{type:'value',min:0,max:100,interval:20,scale:false,axisLabel:{formatter:(v)=> `${Math.round(v)}%`, margin:14}},
    yAxis:{type:'category',data:locsSorted.map(x=> x.name), inverse:true},
    series:[{
      type:'bar',
      data: locsSorted.map(x=> {
        let raw = x.occupancy;
        if (typeof raw === 'string') {
          const s = raw.trim();
          const hasPct = /%/.test(s);
          const n = parseFloat(s.replace(/[^0-9.\-]/g,'').replace(/,/g,''));
          const val = Number.isFinite(n) ? (hasPct ? n : n*100) : 0;
          return Math.max(0, Math.min(100, val));
        } else {
          const n = Number(raw);
          const val = Number.isFinite(n) ? (n*100) : 0; // locationPerformance returns a fraction
          return Math.max(0, Math.min(100, val));
        }
      }),
  itemStyle:{ color:(p)=> (p.value>=occTarget)?'#1ec997':'#ffd166' },
  label:{ show:true, formatter:(p)=> `${Math.round(p.value)}%`, position:'insideRight', color:'#0b1433', fontSize:10, padding:[2,4], backgroundColor:'rgba(219,226,255,0.0)' },
      markLine: {
        symbol: 'none',
        label: { formatter: `Target ${occTarget}%`, position:'end', distance:8, color:'#1ec997' },
        lineStyle: { type:'dashed', color:'#1ec997', width:2 },
        data: [{ xAxis: occTarget }]
      }
    }]
  });

  // Financial: Cost vs Cost @ 85%
  const monthCost = trend.map(x=> x.cost);
  // Under rental model, total cost does not scale with occupancy — so @85% total equals actual cost
  const projCost80 = trend.map(x=> x.cost);
  setChart(charts.costTarget, {
    tooltip:{trigger:'axis', valueFormatter:v=> INR.format(v)},
    legend:{textStyle:{color:'#dbe2ff'}},
    xAxis:{type:'category',data:trend.map(x=> x.month)},
    yAxis:{type:'value',axisLabel:{formatter:(v)=> inrShort(v)}},
    series:[
      {name:'Actual Rental Cost', type:'bar', data:monthCost, itemStyle:{color:'#ffd166'}, label:{show:true, formatter:(p)=> inrShort(p.data), position:'top', color:'#dbe2ff', fontSize:10}},
      {name:'Rental Cost @85%', type:'line', data:projCost80, lineStyle:{type:'dashed',color:'#6d7cff',width:3}}
    ]
  });

  // Financial: Cumulative revenue vs ₹12L by Dec-25
  const targetTotal = 1200000;
  const sorted = trend.slice().sort((a,b)=> monthKey(a.month)-monthKey(b.month));
  let cum=0; const cumRev = sorted.map(x=> { cum += x.revenue; return {month:x.month, value:cum}; });
  // Build linear target line from current start to Dec-25
  const allMonths = sorted.map(x=> x.month);
  const endTarget = 'Dec-25';
  if(!allMonths.includes(endTarget)) allMonths.push(endTarget);
  allMonths.sort((a,b)=> monthKey(a)-monthKey(b));
  const idxDec = allMonths.indexOf(endTarget);
  const targetLine = allMonths.map((m,i)=> i<=idxDec ? (targetTotal * (i/(idxDec||1))) : targetTotal);
  setChart(charts.cumRevTarget, {
    tooltip:{trigger:'axis', valueFormatter:v=> INR.format(v)},
    legend:{textStyle:{color:'#dbe2ff'}},
    xAxis:{type:'category',data:allMonths},
    yAxis:{type:'value',axisLabel:{formatter:(v)=> inrShort(v)}},
    series:[
      {name:'Cumulative Revenue', type:'line', data: allMonths.map(m=> (cumRev.find(c=> c.month===m)?.value)||null), lineStyle:{width:3,color:'#6d7cff'}},
  {name:'Target path', type:'line', data: targetLine, lineStyle:{type:'dashed',color:'#1ec997'}}
    ]
  });

  // Financial: Revenue MoM Growth % and required average growth from latest to hit ₹12L by Dec-25
  const revMoM = sorted.map((x,i,arr)=> i>0 ? ((x.revenue - arr[i-1].revenue)/Math.max(1,arr[i-1].revenue))*100 : 0);
  setChart(charts.revMoM, {
    tooltip:{trigger:'axis', valueFormatter:(v)=> Math.round(v)+'%'},
    xAxis:{type:'category',data:sorted.map(x=> x.month)},
    yAxis:{type:'value',axisLabel:{formatter:(v)=> Math.round(v)+'%'}},
    series:[{type:'bar', data: revMoM, itemStyle:{color:(p)=> p.data>=0?'#1ec997':'#ff5d7a'}, label:{show:true, formatter:(p)=> Math.round(p.data)+'%', position:'top', color:'#dbe2ff', fontSize:10}}]
  });

  // ACPU series used for Financial ACPU chart below
  const acpuSeries = trend.map(x=> (x.occupied? Math.round(x.cost/x.occupied) : 0));
  const acpu80Series = trend.map(x=>{
    const capacity = x.capacity||0; const totalCost = x.cost||0;
    const cpbAtCap = capacity ? (totalCost/capacity) : 0;
    return 0.85 ? Math.round(cpbAtCap / 0.85) : 0;
  });
  const acpuMoM = acpuSeries.map((v,i,arr)=> i>0 ? Math.round(((v-(arr[i-1]||0))/Math.max(1,(arr[i-1]||1)))*100) : 0);

  // ACPU MoM — Financial (same data, financial formatting emphasis)
  setChart(charts.acpuMomFin, {
    tooltip:{trigger:'axis', valueFormatter:(v)=> INR.format(v)},
    legend:{textStyle:{color:'#dbe2ff'}},
    xAxis:{type:'category',data:trend.map(x=> x.month)},
    yAxis:[{type:'value',axisLabel:{formatter:(v)=> inrShort(v)}},{type:'value',axisLabel:{formatter:(v)=> Math.round(v)+'%'}}],
    series:[
      {name:'ACPU', type:'line', data: acpuSeries, yAxisIndex:0, lineStyle:{width:3,color:'#6d7cff'}},
  {name:'Target ACPU@85%', type:'line', data: acpu80Series, yAxisIndex:0, lineStyle:{type:'dashed',color:'#1ec997'}},
      {name:'MoM %', type:'bar', data: acpuMoM, yAxisIndex:1, itemStyle:{color:(p)=> p.data>=0?'#1ec997':'#ff5d7a'}, label:{show:true, formatter:(p)=> Math.round(p.data)+'%', position:'top', color:'#dbe2ff', fontSize:10}}
    ]
  });

  // Required MoM growth
  const latestIdx = sorted.length-1;
  const latestCum = cumRev.find(c=> c.month===sorted[latestIdx].month)?.value || 0;
  const monthsLeft = Math.max(0, Math.round((monthKey('Dec-25') - monthKey(sorted[latestIdx].month)) / (1000*60*60*24*30.44)));
  const need = Math.max(0, targetTotal - latestCum);
  let reqGrowthText = '–';
  if(monthsLeft>0){
    // Solve for g in: rev_next = rev_last * (1+g)^n to reach need threshold approx; simpler: average monthly needed amount
    const avgNeeded = need / monthsLeft;
    const lastRev = sorted[latestIdx].revenue || 1;
    const reqGrowth = (avgNeeded/lastRev);
    document.getElementById('kpi-req-growth').textContent = Math.round(reqGrowth*100) + '% per month';
    document.getElementById('kpi-req-growth-note').textContent = `₹${COMMA.format(Math.round(avgNeeded))} avg monthly revenue needed across ${monthsLeft} months`;
  } else {
    document.getElementById('kpi-req-growth').textContent = '0%';
    document.getElementById('kpi-req-growth-note').textContent = 'Target period reached';
  }
}

function renderTable(){
  const el = document.getElementById('data-table');
  const rows = STATE.filtered;
  const headers = [
    'Month','Client','Location','Rooms','Capacity','Sec. Deposit','Rental Cost','Occupied Beds','Un-occupied','Associate Recovery','Margin','Margin %','Margin/Occ Bed','Occ %','ARPU','Cost/Occ Bed'
  ];

  const data = rows.map(r => [
    r.month,
    r.client,
    r.location,
    COMMA.format(r.rooms||0),
    COMMA.format(r.bedCapacity||0),
    INR.format(r.securityDeposit||0),
    INR.format(r.rentalCost||0),
    COMMA.format(r.occupiedBeds||0),
    COMMA.format(r.unoccupiedBeds||0),
    INR.format(r.associateRecovery||0),
    `<span class="${(r.margin||0)>=0?'pos':'neg'}">${INR.format(r.margin||0)}</span>`,
  r.associateRecovery? Math.round(r.margin/r.associateRecovery*100)+'%' : '–',
    r.occupiedBeds? INR.format(Math.round(r.margin/r.occupiedBeds)) : '–',
  r.bedCapacity? Math.round(r.occupiedBeds/r.bedCapacity*100)+'%' : '–',
    r.occupiedBeds? INR.format(Math.round(r.associateRecovery/r.occupiedBeds)) : '–',
    r.occupiedBeds? INR.format(Math.round(r.rentalCost/r.occupiedBeds)) : '–'
  ]);

  if(STATE.table){ try{ STATE.table.destroy(); }catch(_){ /* ignore */ } }
  el.innerHTML = '';
  STATE.table = new simpleDatatables.DataTable(el, {
    data: { headings: headers, data },
    perPage: 10,
    perPageSelect: [10,25,50,100],
    searchable: true,
    fixedHeight: false,
    classes: { input: 'dt-input', selector: 'dt-select' },
    layout: {
      top: '{pager}',
      bottom: '{info}{select}{pager}'
    }
  });
  // default sort by Margin descending
  try { STATE.table.columns().sort(12, 'desc'); } catch(e) {}

    // Hook search box to DataTable API
    const search = document.getElementById('filter-search');
    if(search){
      if(STATE.filters.search){ search.value = STATE.filters.search; }
      STATE.table.search(search.value || '');
      search.oninput = () => {
        STATE.filters.search = search.value;
        applyFilters();
        renderAll();
        saveFiltersToLocal();
      };
    }
}

function renderFilters(){
  const rows = STATE.rows;
  // Sort months chronologically using monthKey (e.g., Apr-24, May-24, ... Mar-25)
  const months = Array.from(new Set(rows.map(r=> r.month))).sort((a,b)=> monthKey(a)-monthKey(b));
  const locations = uniqueSorted(rows.map(r=> r.location));
  const valid = computeValidSets();
  // Build location token set (first token / lower) to exclude from clients
  const locTokens = new Set(locations.map(s=> String(s).trim().toLowerCase().split(/[\s,.-]+/)[0]).filter(Boolean));
  const locSet = new Set(locations.map(s=> String(s).trim().toLowerCase()));
  // Map canonical client -> most frequent full name
  const freq = new Map();
  for(const r of rows){
    const key = r.client;
    const full = r.clientFull || key;
    if(!key) continue;
    const k = key.toLowerCase();
    const map = freq.get(k) || new Map();
    map.set(full, (map.get(full)||0)+1);
    freq.set(k, map);
  }
  let clients = uniqueSorted(rows.map(r=> r.client)
    .filter(v=> v && !locTokens.has(String(v).toLowerCase()) && !locSet.has(String(v).toLowerCase())));
  fillSelectWithValidity('filter-month', months, STATE.filters.months, valid.months);
  // Custom fill for client to add title tooltips with full names
  const clientEl = document.getElementById('filter-client');
  if(clientEl){
    clientEl.innerHTML = clients.map(v=>{
      const k = String(v).toLowerCase();
      const map = freq.get(k);
      let full = v;
      if(map){ full = Array.from(map.entries()).sort((a,b)=> b[1]-a[1])[0][0]; }
      const sel = STATE.filters.clients.includes(v) ? 'selected' : '';
      const dis = (!valid.clients.has(v) && !STATE.filters.clients.includes(v)) ? 'disabled' : '';
      return `<option value="${v}" title="${full}" ${sel} ${dis}>${v}</option>`;
    }).join('');
    clientEl.onchange = ()=>{
      STATE.filters.clients = Array.from(clientEl.selectedOptions).map(o=> o.value);
      applyFilters();
      // Recompute dependent validity after change
      renderFilters();
      renderAll();
      saveFiltersToLocal();
    }
  }
  fillSelectWithValidity('filter-location', locations, STATE.filters.locations, valid.locations);

  // quick range chips
  const container = document.getElementById('quick-range');
  if(container){
    container.querySelectorAll('.chip').forEach(ch => {
      ch.classList.toggle('active', ch.getAttribute('data-range')===STATE.filters.quickRange);
      ch.onclick = ()=>{
        STATE.filters.quickRange = ch.getAttribute('data-range');
        // clear manual month selections when using quick range
        STATE.filters.months = [];
        renderFilters();
        applyFilters();
        renderAll();
        saveFiltersToLocal();
      };
    });
  }
}

function fillSelectWithValidity(id, values, selected, validSet){
  const el = document.getElementById(id);
  const opts = values.map(v=> {
    const isSel = selected.includes(v);
    const disabled = (validSet && !validSet.has(v) && !isSel) ? 'disabled' : '';
    const sel = isSel ? 'selected' : '';
    return `<option value="${v}" ${sel} ${disabled}>${v}</option>`;
  }).join('');
  el.innerHTML = opts;
  el.onchange = () => {
    const arr = Array.from(el.selectedOptions).map(o=> o.value);
    if(id==='filter-month') STATE.filters.months = arr;
    if(id==='filter-client') STATE.filters.clients = arr;
    if(id==='filter-location') STATE.filters.locations = arr;
    // if user manually picks months, unset quick range active chip
    if(id==='filter-month'){ STATE.filters.quickRange = 'custom'; const chips=document.querySelectorAll('#quick-range .chip'); chips.forEach(c=> c.classList.remove('active')); }
    applyFilters();
    // Update disabled/enabled options across other filters
    renderFilters();
    renderAll();
    saveFiltersToLocal();
  };
}

function renderInsights(){
  const list = document.getElementById('insights-list');
  const topList = document.getElementById('top-insights');
  const rows = STATE.filtered;
  const t = trendByMonth(rows);
  const m = metrics(rows);
  const bestMonth = t.slice().sort((a,b)=> b.margin - a.margin)[0];
  const worstMonth = t.slice().sort((a,b)=> a.margin - b.margin)[0];
  const clients = topClients(rows);
  const bestClient = clients[0];
  const worstClient = clients.slice().reverse()[0];
  const lowOcc = locationPerformance(rows).filter(x=> x.occupancy < 0.6).slice(0,3);
  const items = [];
  if(bestMonth) items.push(`Best month by margin: ${bestMonth.month} with ${INR.format(bestMonth.margin)} and occupancy ${bestMonth.capacity? Math.round(bestMonth.occupied/bestMonth.capacity*100):0}%`);
  if(worstMonth) items.push(`Weakest month by margin: ${worstMonth.month} with ${INR.format(worstMonth.margin)}.`);
  if(bestClient) items.push(`Top client (margin): ${bestClient.client} with ${INR.format(bestClient.margin)} (revenue ${INR.format(bestClient.revenue)}).`);
  if(worstClient) items.push(`Watchlist client: ${worstClient.client} with margin ${INR.format(worstClient.margin)}.`);
  if(lowOcc.length) items.push(`Low occupancy locations (<60%): ${lowOcc.map(x=> `${x.name} (${Math.round(x.occupancy*100)}%)`).join(', ')}.`);
  items.push(`ARPU: ${INR.format(m.arpu)} • Cost/Occ Bed (rental): ${INR.format(m.costPerOcc)} • Deposits on books: ${INR.format(m.deposit)}`);
  list.innerHTML = items.map(s=> `<li>${s}</li>`).join('');

  // Top-right insights: short, 3 bullets max
  if(topList){
    const shortItems = [];
    if(bestMonth) shortItems.push(`Best month: ${bestMonth.month} • ${INR.format(bestMonth.margin)} margin`);
    if(bestClient) shortItems.push(`Top client: ${shortClientName(bestClient.client)} • ${INR.format(bestClient.margin)}`);
    shortItems.push(`Occ: ${percent(m.occupancyRate)} • ARPU: ${INR.format(m.arpu)}`);
    topList.innerHTML = shortItems.slice(0,3).map(s=> `<li>${s}</li>`).join('');
  }
}

function refreshAll(){
  renderFilters();
  applyFilters();
  renderAll();
}

function renderAll(){
  renderKPIs();
  // render charts after DOM settles to avoid size glitches
  if(!window._chartTimer){ window._chartTimer = null; }
  clearTimeout(window._chartTimer);
  window._chartTimer = setTimeout(()=>{ resetCharts(); renderCharts(); Object.values(charts).forEach(c=> c && c.resize()); }, 0);
  renderTable();
  renderInsights();
    // refresh what-if if present
    if(window._recalcWhatIf){ try { window._recalcWhatIf(); } catch(e) {} }
  renderTabKPIsAndInsights();
}

function renderTabKPIsAndInsights(){
  const rows = STATE.filtered;
  const t = trendByMonth(rows);
  if(!t.length) return;
  // MoM tab KPIs
  const revMoM = t.map((x,i,arr)=> i>0 ? ((x.revenue-(arr[i-1].revenue||0))/Math.max(1,(arr[i-1].revenue||1)))*100 : 0).filter((_,i)=> i>0);
  const costMoM = t.map((x,i,arr)=> i>0 ? ((x.cost-(arr[i-1].cost||0))/Math.max(1,(arr[i-1].cost||1)))*100 : 0).filter((_,i)=> i>0);
  const marMoM = t.map((x,i,arr)=> i>0 ? ((x.margin-(arr[i-1].margin||0))/Math.max(1,Math.abs(arr[i-1].margin)||1))*100 : 0).filter((_,i)=> i>0);
  const arpuMoM = t.map((x,i,arr)=>{
    const a = x.occupied? x.revenue/x.occupied : 0; const b = (arr[i-1]?.occupied)? (arr[i-1].revenue/arr[i-1].occupied) : 0;
    return i>0 ? ((a-b)/Math.max(1,Math.abs(b)||1))*100 : 0;
  }).filter((_,i)=> i>0);
  const avg = a=> a.length? Math.round(a.reduce((s,v)=> s+v,0)/a.length) : 0;
  setText('mom-rev-avg', avg(revMoM)+'%');
  setText('mom-cost-avg', avg(costMoM)+'%');
  setText('mom-margin-avg', avg(marMoM)+'%');
  setText('mom-arpu-avg', avg(arpuMoM)+'%');
  // MoM insights (best/worst months)
  const momRecs = t.map((x,i,arr)=>{
    if(i===0) return null;
    const p = arr[i-1];
    const rev = ((x.revenue-(p.revenue||0))/Math.max(1,(p.revenue||1)))*100;
    const cost = ((x.cost-(p.cost||0))/Math.max(1,(p.cost||1)))*100;
    const margin = ((x.margin-(p.margin||0))/Math.max(1,Math.abs(p.margin)||1))*100;
    return {month:x.month, rev, cost, margin};
  }).filter(Boolean);
  const momList = document.getElementById('mom-insights');
  if(momList && momRecs.length){
    const bestRev = momRecs.slice().sort((a,b)=> b.rev-a.rev)[0];
    const worstRev = momRecs.slice().sort((a,b)=> a.rev-b.rev)[0];
    const bestMar = momRecs.slice().sort((a,b)=> b.margin-a.margin)[0];
    const worstMar = momRecs.slice().sort((a,b)=> a.margin-b.margin)[0];
    const spikes = momRecs.slice().sort((a,b)=> b.cost-a.cost).filter(r=> r.cost>0).slice(0,3).map(r=> `${r.month} (+${Math.round(r.cost)}%)`);
    const items = [
      `Best month Rev MoM: ${bestRev.month} (+${Math.round(bestRev.rev)}%)`,
      `Worst month Rev MoM: ${worstRev.month} (${Math.round(worstRev.rev)}%)`,
      `Best month Margin MoM: ${bestMar.month} (+${Math.round(bestMar.margin)}%)`,
      `Worst month Margin MoM: ${worstMar.month} (${Math.round(worstMar.margin)}%)`,
      `Cost spikes: ${spikes.join(', ') || 'None'}`
    ];
    momList.innerHTML = items.map(s=> `<li>${s}</li>`).join('');
  } else if(momList) {
    momList.innerHTML = '<li>Insufficient data for MoM insights</li>';
  }

  // Margins tab KPIs & insights
  const mAll = metrics(rows);
  setText('mar-overall', (mAll.totalRevenue? Math.round(mAll.totalMargin/mAll.totalRevenue*100):0) + '%');
  // color-code overall margin %
  applyPosNeg('mar-overall', (mAll.totalRevenue? (mAll.totalMargin/mAll.totalRevenue) : 0));
  const byClient = groupBy(rows, r=> r.client);
  const list = Array.from(byClient.entries()).map(([client, list])=> ({
    clientFull: list[0]?.clientFull || client,
    client,
    margin: sum(list, r=> r.margin),
    marginPct: (sum(list,r=> r.associateRecovery)||0) ? Math.round(sum(list,r=> r.margin)/Math.max(1,sum(list,r=> r.associateRecovery))*100) : 0
  })).sort((a,b)=> b.margin - a.margin);
  if(list.length){ setText('mar-best-client', `${shortClientName(list[0].client)} (${INR.format(list[0].margin)})`); }
  if(list.length){ const w = list[list.length-1]; setText('mar-worst-client', `${shortClientName(w.client)} (${INR.format(w.margin)})`); }
  const mInsights = document.getElementById('margins-insights');
  if(mInsights){
    const low = list.filter(x=> x.marginPct<10).slice(0,5).map(x=> `${shortClientName(x.client)}: ${x.marginPct}%`);
    mInsights.innerHTML = [
      `Clients with margin% < 10: ${low.join(', ') || 'None'}`,
    ].map(s=> `<li>${s}</li>`).join('');
  }

  // Operational metrics are reflected in Overview KPIs and charts

  // Financial tab KPIs & insights
  const latest = t.slice().sort((a,b)=> monthKey(a.month)-monthKey(b.month)).slice(-1)[0] || {revenue:0,cost:0,margin:0};
  setText('fin-rev', INR.format(latest.revenue||0));
  setText('fin-cost', INR.format(latest.cost||0));
  setText('fin-margin', INR.format(latest.margin||0));
  const finInsights = document.getElementById('financial-insights');
  if(finInsights){
    const neg = list.filter(x=> x.margin<0).slice(0,5).map(x=> `${shortClientName(x.client)} (${INR.format(x.margin)})`);
    finInsights.innerHTML = [
      `Clients with negative margin: ${neg.join(', ') || 'None'}`,
    ].map(s=> `<li>${s}</li>`).join('');
  }
}

function setText(id, text){ const el=document.getElementById(id); if(el) el.textContent = text; }

// File upload + drag drop
function setupUpload(){
  const input = document.getElementById('file-input');
  input.addEventListener('change', async (e)=>{
    const file = e.target.files?.[0];
    if(!file) return;
    try{
      setUploadStatus('Loading…');
      const buf = await file.arrayBuffer();
      // Save original workbook to cache for full restore on refresh
      saveWorkbookCache(file.name, buf);
      // If CSV, parse via SheetJS CSV reader for consistent pipeline
      if(/\.csv$/i.test(file.name)){
        const text = await file.text();
        const wb = XLSX.read(text, { type:'string' });
        const first = wb.SheetNames[0];
        const sheet = wb.Sheets[first];
        const raw = XLSX.utils.sheet_to_json(sheet, { defval:'', raw:false });
        if(!raw.length) throw new Error('CSV appears empty');
        STATE.raw = raw;
        const norm = raw.map(normalizeRow).filter(r=> r.month);
        let last = '';
        for(const r of norm){
          if(r.clientFull && r.clientFull.trim()){ last = r.clientFull.trim(); } else { r.clientFull = last; }
          r.client = canonicalClientName(r.clientFull);
        }
        if(!norm.length) throw new Error('No valid rows with Month found. Check headers.');
        STATE.rows = norm;
        setUploadStatus(`Loaded ${norm.length} rows from CSV`);
        saveDataToLocal(STATE.rows);
        setUploadStatus(`Loaded ${norm.length} rows • auto-saved`);
        refreshAll();
      } else {
        loadWorkbookFromArrayBuffer(buf);
      }
    }catch(err){
      console.error('Upload error:', err);
      setUploadStatus(`Upload failed: ${err.message}`, true);
    }
  });

  document.addEventListener('dragover', (e)=>{ e.preventDefault(); });
  document.addEventListener('drop', async (e)=>{
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if(!file) return;
    try{
      setUploadStatus('Loading…');
      const buf = await file.arrayBuffer();
      // Save original workbook to cache for full restore on refresh
      saveWorkbookCache(file.name, buf);
      if(/\.csv$/i.test(file.name)){
        const text = await file.text();
        const wb = XLSX.read(text, { type:'string' });
        const first = wb.SheetNames[0];
        const sheet = wb.Sheets[first];
        const raw = XLSX.utils.sheet_to_json(sheet, { defval:'', raw:false });
        if(!raw.length) throw new Error('CSV appears empty');
        STATE.raw = raw;
        const norm = raw.map(normalizeRow).filter(r=> r.month);
        let last = '';
        for(const r of norm){
          if(r.clientFull && r.clientFull.trim()){ last = r.clientFull.trim(); } else { r.clientFull = last; }
          r.client = canonicalClientName(r.clientFull);
        }
        if(!norm.length) throw new Error('No valid rows with Month found. Check headers.');
        STATE.rows = norm;
        setUploadStatus(`Loaded ${norm.length} rows from CSV`);
        saveDataToLocal(STATE.rows);
        setUploadStatus(`Loaded ${norm.length} rows • auto-saved`);
        refreshAll();
      } else {
        loadWorkbookFromArrayBuffer(buf);
      }
    }catch(err){
      console.error('Drop upload error:', err);
      setUploadStatus(`Upload failed: ${err.message}`, true);
    }
  });
}

function setupButtons(){
  document.getElementById('clear-filters').onclick = ()=>{
    STATE.filters = { months: [], clients: [], locations: [], search: '', quickRange: 'overall' };
    renderFilters();
    applyFilters();
    renderAll();
    saveFiltersToLocal();
  };

  // Birds Eye View modal
  const bevBtn = document.getElementById('birdseye-btn');
  const bevModal = document.getElementById('bev-modal');
  const bevClose = document.getElementById('bev-close');
  if(bevBtn && bevModal){
    function closeBev(){ bevModal.classList.remove('show'); bevModal.setAttribute('aria-hidden','true'); }
    bevClose && (bevClose.onclick = closeBev);
    bevModal.addEventListener('click', (e)=>{ if(e.target?.dataset?.close){ closeBev(); } });
    bevBtn.onclick = ()=>{
      // Open first to avoid UX block, then populate safely
      bevModal.classList.add('show');
      bevModal.setAttribute('aria-hidden','false');
      try{
        // Prepare compare month dropdown
        const sel = document.getElementById('bev-compare');
        if(sel){
          const rows = STATE.filtered;
          const months = Array.from(new Set(rows.map(r=> r.month))).sort((a,b)=> monthKey(a)-monthKey(b));
          sel.innerHTML = `<option value="">(none)</option>` + months.map(m=> `<option value="${m}">${m}</option>`).join('');
          sel.onchange = ()=>{ renderBirdsEyeView(); };
          // Clear any previous selection so BEV opens without comparison by default
          sel.value = '';
        }
        // Quick period chips
  const chips = document.querySelectorAll('#bev-quick .chip');
  // Ensure quick chips are cleared so no implicit compare applies by default
  chips.forEach(c=> c.classList.remove('active'));
        chips.forEach(c=>{
          c.onclick = ()=>{
            const wasActive = c.classList.contains('active');
            chips.forEach(x=> x.classList.remove('active'));
            const sel = document.getElementById('bev-compare'); if(sel) sel.value = '';
            if(!wasActive){ c.classList.add('active'); }
            renderBirdsEyeView();
          };
        });
        // sort selector and view toggle
        const sortSel = document.getElementById('bev-sort'); if(sortSel){ sortSel.onchange = ()=> renderBirdsEyeView(); }
        const vTable = document.getElementById('bev-view-table');
        const vChart = document.getElementById('bev-view-chart');
        if(vTable && vChart){
          vTable.onclick = ()=>{ vTable.classList.add('active'); vChart.classList.remove('active'); document.getElementById('bev-table').style.display='table'; document.getElementById('bev-chart').style.display='none'; };
          vChart.onclick = ()=>{ vChart.classList.add('active'); vTable.classList.remove('active'); document.getElementById('bev-table').style.display='none'; document.getElementById('bev-chart').style.display='block'; renderBirdsEyeChart(); };
          // Default to Table view on open to ensure content is visible by default
          vTable.classList.add('active');
          vChart.classList.remove('active');
          const tbl = document.getElementById('bev-table'); if(tbl) tbl.style.display='table';
          const ch = document.getElementById('bev-chart'); if(ch) ch.style.display='none';
        }
        renderBirdsEyeView();
      }catch(e){ console.error('BEV open error:', e); }
    };
  }

  // FY Compare modal
  const fyBtn = document.getElementById('fycmp-btn');
  const fyModal = document.getElementById('fycmp-modal');
  const fyClose = document.getElementById('fycmp-close');
  if(fyBtn && fyModal){
    function closeFy(){ fyModal.classList.remove('show'); fyModal.setAttribute('aria-hidden','true'); }
    fyClose && (fyClose.onclick = closeFy);
    fyModal.addEventListener('click', (e)=>{ if(e.target?.dataset?.close){ closeFy(); } });
    fyBtn.onclick = ()=>{
      fyModal.classList.add('show'); fyModal.setAttribute('aria-hidden','false');
      try{
        // restore parsed text status if any
        const fy1Status = document.getElementById('fycmp-fy1-status');
        const fy2Status = document.getElementById('fycmp-fy2-status');
        fy1Status && (fy1Status.textContent = STATE.fycmp?.fy1 ? 'Loaded' : '');
        fy2Status && (fy2Status.textContent = STATE.fycmp?.fy2 ? 'Loaded' : '');
        // Hide paste UI when consolidated sheet present
        const autoNote = document.getElementById('fycmp-auto-note');
        const hasSheet = !!STATE.fycmp?.sheet;
        if(autoNote){ autoNote.style.display = hasSheet ? 'block' : 'none'; }
        const fy1Box = document.getElementById('fycmp-fy1-text')?.closest('div');
        const fy2Box = document.getElementById('fycmp-fy2-text')?.closest('div');
        if(hasSheet){
          if(fy1Box) fy1Box.style.display='none';
          if(fy2Box) fy2Box.style.display='none';
        } else {
          if(fy1Box) fy1Box.style.display='block';
          if(fy2Box) fy2Box.style.display='block';
        }
        // Handlers
        const onChange = ()=> renderFYCompare();
        const metricSel = document.getElementById('fycmp-metric'); if(metricSel){ metricSel.onchange = onChange; }
        const useLast = document.getElementById('fycmp-use-lastfy'); if(useLast){ useLast.onchange = onChange; }
        const parseFY1 = document.getElementById('fycmp-parse-fy1');
        if(parseFY1 && !parseFY1._wired){
          parseFY1._wired = true;
          parseFY1.onclick = ()=>{
            const txt = document.getElementById('fycmp-fy1-text')?.value || '';
            const fyEnd = Number(document.getElementById('fycmp-fy1-end')?.value||'');
            let list = parseFinancialAny(txt, fyEnd||25);
            if(list && list.length){ STATE.fycmp.fy1 = list; saveFYCompare(); const s=document.getElementById('fycmp-fy1-status'); if(s){ s.textContent='Parsed '+list.length+' months'; } renderFYCompare(); }
            else { const s=document.getElementById('fycmp-fy1-status'); if(s){ s.textContent='Could not parse'; s.style.color='#ff5d7a'; } }
          };
        }
        const parseFY2 = document.getElementById('fycmp-parse-fy2');
        if(parseFY2 && !parseFY2._wired){
          parseFY2._wired = true;
          parseFY2.onclick = ()=>{
            const txt = document.getElementById('fycmp-fy2-text')?.value || '';
            const fyEnd = Number(document.getElementById('fycmp-fy2-end')?.value||'');
            let list = parseFinancialAny(txt, fyEnd||24);
            if(list && list.length){ STATE.fycmp.fy2 = list; saveFYCompare(); const s=document.getElementById('fycmp-fy2-status'); if(s){ s.textContent='Parsed '+list.length+' months'; } renderFYCompare(); }
            else { const s=document.getElementById('fycmp-fy2-status'); if(s){ s.textContent='Could not parse'; s.style.color='#ff5d7a'; } }
          };
        }
        // Render charts
        renderFYCompare();
      }catch(e){ console.error('FY compare modal open error', e); }
    };
  }

  // Insights modal
  const insBtn = document.getElementById('insights-btn');
  const insModal = document.getElementById('ins-modal');
  const insClose = document.getElementById('ins-close');
  if(insBtn && insModal){
    function closeIns(){ insModal.classList.remove('show'); insModal.setAttribute('aria-hidden','true'); }
    insClose && (insClose.onclick = closeIns);
    insModal.addEventListener('click', (e)=>{ if(e.target?.dataset?.close){ closeIns(); } });
    insBtn.onclick = ()=>{
      const popupList = document.getElementById('insights-popup-list');
      // Rebuild insights using current filtered rows (same as renderInsights)
      const rows = STATE.filtered;
      const t = trendByMonth(rows);
      const m = metrics(rows);
      const bestMonth = t.slice().sort((a,b)=> b.margin - a.margin)[0];
      const worstMonth = t.slice().sort((a,b)=> a.margin - b.margin)[0];
      const clients = topClients(rows);
      const bestClient = clients[0];
      const worstClient = clients.slice().reverse()[0];
      const lowOcc = locationPerformance(rows).filter(x=> x.occupancy < 0.6).slice(0,3);
      const items = [];
  if(bestMonth) items.push(`Best month by margin: ${bestMonth.month} with ${INR.format(bestMonth.margin)} and occupancy ${bestMonth.capacity? Math.round(bestMonth.occupied/bestMonth.capacity*100):0}%`);
      if(worstMonth) items.push(`Weakest month by margin: ${worstMonth.month} with ${INR.format(worstMonth.margin)}.`);
      if(bestClient) items.push(`Top client (margin): ${bestClient.client} with ${INR.format(bestClient.margin)} (revenue ${INR.format(bestClient.revenue)}).`);
      if(worstClient) items.push(`Watchlist client: ${worstClient.client} with margin ${INR.format(worstClient.margin)}.`);
  if(lowOcc.length) items.push(`Low occupancy locations (<60%): ${lowOcc.map(x=> `${x.name} (${Math.round(x.occupancy*100)}%)`).join(', ')}.`);
      items.push(`ARPU: ${INR.format(m.arpu)} • Cost/Occ Bed (rental): ${INR.format(m.costPerOcc)} • Deposits on books: ${INR.format(m.deposit)}`);
      if(popupList){ popupList.innerHTML = items.map(s=> `<li>${s}</li>`).join(''); }
      insModal.classList.add('show'); insModal.setAttribute('aria-hidden','false');
    };
  }

  const forget = document.getElementById('forget-saved');
  if(forget){ forget.onclick = ()=>{ try{ localStorage.removeItem(STORE.data); localStorage.removeItem(STORE.filters); localStorage.removeItem(STORE.fycmp); setUploadStatus('Forgot saved data. Reload to start fresh.'); }catch(e){} } }

  // Save button removed; autosave is always on after upload

  // Backup export/import (fully free local backups)
  const btnExport = document.getElementById('backup-export');
  if(btnExport){
    btnExport.onclick = async ()=>{
      try{
        const payload = {
          ts: Date.now(),
          meta: { version: 1, note: 'Housing dashboard backup' },
          rows: Array.isArray(STATE.rows)? STATE.rows : [],
          lastFY: Array.isArray(STATE.lastFY)? STATE.lastFY : [],
          filters: STATE.filters || {},
          fycmp: STATE.fycmp || {},
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type:'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `housing-backup-${new Date().toISOString().slice(0,10)}.json`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setUploadStatus('Backup exported (.json)');
      }catch(e){ setUploadStatus('Backup export failed', true); }
    };
  }
  const btnImport = document.getElementById('backup-import');
  const fileImport = document.getElementById('backup-import-file');
  if(btnImport && fileImport){
    btnImport.onclick = ()=> fileImport.click();
    fileImport.onchange = async (e)=>{
      try{
        const f = e.target.files?.[0]; if(!f) return;
        const text = await f.text();
        const data = JSON.parse(text);
        if(!data || !Array.isArray(data.rows)) throw new Error('Invalid backup');
        STATE.rows = data.rows;
        STATE.lastFY = Array.isArray(data.lastFY)? data.lastFY : [];
        STATE.filters = data.filters || STATE.filters;
        STATE.fycmp = data.fycmp || STATE.fycmp;
        saveDataToLocal(STATE.rows);
        refreshAll();
        setUploadStatus('Backup imported and saved');
      }catch(err){ setUploadStatus('Backup import failed: '+(err.message||'error'), true); }
    };
  }

  // Download current dataset as Excel
  const btnDownload = document.getElementById('download-data');
  if(btnDownload){
    btnDownload.onclick = ()=>{
      try{
        const rows = STATE.rows && STATE.rows.length ? STATE.rows : [];
        if(!rows.length){ setUploadStatus('No data to download', true); return; }
        const exportRows = rows.map(r=> ({
          Month: r.month,
          'Client Name': r.clientFull || r.client,
          Client: r.client,
          Location: r.location,
          'Rooms #': r.rooms,
          'Total Bed Capacity #': r.bedCapacity,
          'Security Deposit': r.securityDeposit,
          'Total Rental Cost': r.rentalCost,
          'Total Landing Cost': r.landingCost,
          'Bed Occupancy #': r.occupiedBeds,
          'Bed Un-occupancy #': r.unoccupiedBeds,
          'Associate Recovery': r.associateRecovery,
          'Margin': r.margin,
        }));
        const ws = XLSX.utils.json_to_sheet(exportRows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Data');
        // Include Last FY Data if available
        if(Array.isArray(STATE.lastFY) && STATE.lastFY.length){
          const fy = STATE.lastFY.map(r=> ({
            Month: r.month,
            'Client Name': r.clientFull || r.client,
            Location: r.location,
            'No of Rooms': r.rooms,
            'Bed Capacity': r.bedCapacity,
            'Bed Occupied': r.occupiedBeds,
            'Occupancy %': r.bedCapacity? Math.round(r.occupiedBeds/r.bedCapacity*100) + '%' : '',
            'Rental received': r.associateRecovery,
            'Rental Paid': r.rentalCost,
            'Margin': r.margin,
          }));
          const ws2 = XLSX.utils.json_to_sheet(fy);
          XLSX.utils.book_append_sheet(wb, ws2, 'Last FY Data');
        }
        XLSX.writeFile(wb, 'housing-data-export.xlsx');
      }catch(e){ setUploadStatus('Download failed', true); }
    };
  }

  // Download cached workbook button
  const btnCached = document.getElementById('download-cached-wb');
  if(btnCached){
    btnCached.onclick = async ()=>{
      const ok = await downloadCachedWorkbook();
      if(!ok){ setUploadStatus('No cached Excel found', true); }
    };
  }

  document.getElementById('download-sample').onclick = ()=>{
    const ws = XLSX.utils.json_to_sheet([
      { Month:'Apr-25', 'Client Name':'Ather', Location:'Hosur', 'Rooms #':10, 'Total Bed Capacity #':30, 'Security Deposit': 50000, ' Total Rental Cost': 20000, ' Total Landing Cost': 21000, 'Bed Occupancy #': 24, 'Bed Un-occupancy #': 6, ' Associate Recovery': 30000, ' Margin': 9000 },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Data');
    XLSX.writeFile(wb, 'housing-sample.xlsx');
  };
  // What-if analyzer
  const range = document.getElementById('whatif-range');
  const val = document.getElementById('whatif-val');
  const wiRev = document.getElementById('wi-rev');
  const wiCost = document.getElementById('wi-cost');
  const wiMar = document.getElementById('wi-margin');
    window._recalcWhatIf = function recalcWhatIf(){
    if(!range) return;
  val.textContent = range.value + '%';
  const rows = STATE.filtered;
    if(!rows.length){ wiRev.textContent = wiCost.textContent = wiMar.textContent = '–'; return; }
  // Base metrics
    const m = metrics(rows);
    const currentOcc = m.capacity ? (m.occupied/m.capacity) : 0;
    const targetOcc = Number(range.value) / 100;
  const projOccupied = Math.round(m.capacity * targetOcc);
  // Revenue scales with occupied beds at same ARPU as current
  const arpuOcc = m.occupied ? (m.totalRevenue / m.occupied) : 0;
  const projRevenue = arpuOcc * projOccupied;
  // Cost per occupied bed at target = (totalCost/capacity)/targetOcc; total cost = ACPU * projOccupied
  const costPerBedAtCap = m.capacity ? (m.totalCost / m.capacity) : 0;
  const acpuTarget = targetOcc ? (costPerBedAtCap / targetOcc) : 0;
  const projCost = acpuTarget * projOccupied;
    const projMargin = projRevenue - projCost;
    wiRev.textContent = INR.format(projRevenue);
    wiCost.textContent = INR.format(projCost);
    wiMar.textContent = INR.format(projMargin);
  }
    if(range){ range.oninput = window._recalcWhatIf; }
    window._recalcWhatIf();
}

(function init(){
  const IS_FILE = (typeof location !== 'undefined' && location.protocol === 'file:');
  initCharts();
  setupUpload();
  setupButtons();
  // Restore filters if available before rendering
  loadFiltersFromLocal();
  // Preload embedded FY-2 (and FY-1 fallback) so no manual paste is needed
  preloadEmbeddedFYData();
  // Try remote pull ASAP so refresh doesn't lose data; fall back to saved/default
  (async ()=>{
    // 1) Restore local immediately for fast UX (localStorage or IndexedDB)
    const hadLocal = await tryLoadSavedDataAsync();
    // 2) If not running from file://, try remote pull; badge and conflict handling happen inside fbPull
    if(!IS_FILE){ await fbPull(); }
    // 3) If still nothing and no local, try default sample
    if((!STATE.rows || !STATE.rows.length) && !hadLocal){
      // Try full workbook cache first; fall back to bundled sample
      const restored = await tryLoadWorkbookCache();
      if(!restored){ fetchDefault(); }
    }
    // 4) If connected and remote was empty, push local to initialize cloud copy
    if(!IS_FILE && STATE.rows && STATE.rows.length && STATE.sync.connected && (STATE.sync.metaCount||0)===0){
      await fbPush();
    }
  })();
  // tabs
  const tabs = document.querySelectorAll('.tab');
  tabs.forEach(t=> t.addEventListener('click', ()=>{
    document.querySelectorAll('.tab').forEach(b=> b.classList.remove('active'));
    t.classList.add('active');
    const target = t.getAttribute('data-tab');
    document.querySelectorAll('.tab-panel').forEach(p=>{
      p.classList.toggle('hidden', p.getAttribute('data-panel')!==target);
    });
    // ensure charts resize when switching and reflect current filters
    setTimeout(()=> { renderCharts(); Object.values(charts).forEach(c=> c && c.resize()); }, 50);
  }));

  // Auto-open Insights popup for 10 seconds on load/refresh
  setTimeout(()=>{
    const insBtn = document.getElementById('insights-btn');
    if(insBtn){ try{ insBtn.click(); }catch(e){} }
    // Auto-close after 10s unless user keeps it open
    setTimeout(()=>{
      const insModal = document.getElementById('ins-modal');
      if(insModal && insModal.classList.contains('show')){
        insModal.classList.remove('show');
        insModal.setAttribute('aria-hidden','true');
      }
    }, 10000);
  }, 400); // slight delay to allow initial render

  // Try to persist on page unload if data present
  window.addEventListener('beforeunload', ()=>{
    try{
      if(STATE.rows && STATE.rows.length){ saveDataToLocal(STATE.rows); }
      saveFiltersToLocal();
    }catch(e){}
  });
  // Also persist on tab hide/background (covers cases where beforeunload is skipped)
  document.addEventListener('visibilitychange', ()=>{
    if(document.visibilityState === 'hidden'){
      try{
        if(STATE.rows && STATE.rows.length){ saveDataToLocal(STATE.rows); }
        saveFiltersToLocal();
      }catch(e){}
    }
  });
  window.addEventListener('pagehide', ()=>{
    try{
      if(STATE.rows && STATE.rows.length){ saveDataToLocal(STATE.rows); }
      saveFiltersToLocal();
    }catch(e){}
  });

  // Firebase: set initial badge and wire manual sync
  try{
    const s = document.getElementById('fb-status');
    if(window.__fb && __fb.db){ fbStatus(s).set('Connected', true); } else { fbStatus(s).set('Offline', false); }
  }catch(_){}
  const syncBtn = document.getElementById('fb-sync');
  if(syncBtn){ syncBtn.addEventListener('click', async ()=>{ await fbPull(); await fbPush(); }); }
  // Start autosync loop
  if(!IS_FILE){ startAutoSync(); }

  // Lightweight local auto-save every 10s when data exists
  try{ if(window._localSaver) clearInterval(window._localSaver); }catch(_){ }
  window._localSaver = setInterval(()=>{
    try{ if(STATE.rows && STATE.rows.length){ saveDataToLocal(STATE.rows); saveDataToIndexedDB(); } }catch(e){}
  }, 10000);

  // Restore button: visible if we have either hb:data or workbook cache
  (async ()=>{
    const btn = document.getElementById('restore-session');
    if(!btn) return;
    let hasStore = false;
    try{ hasStore = !!localStorage.getItem(STORE.data); }catch(_){ }
    let hasWB = false;
    try{ const wb = await IDB.get(STORE.wb); hasWB = !!wb; }catch(_){ }
    if(hasStore || hasWB){ btn.style.display = 'inline-block'; } else { btn.style.display = 'none'; }
    if(!btn._wired){
      btn._wired = true;
      btn.onclick = async ()=>{
        // Try rows restore first
        if(!(await tryLoadSavedDataAsync())){
          const ok = await tryLoadWorkbookCache();
          if(!ok){ setUploadStatus('No saved session found. Please upload.', true); }
        }
      };
    }
  })();
})();

// Expose a quick console diagnostic to test Firebase on the live page
window.fbDiag = async function fbDiag(){
  const out = { hasSDK: !!window.firebase, hasApp: !!(window.firebase && firebase.apps && firebase.apps.length), uid: null, write: null, error: null };
  try{
    if(!window.__fb){ throw new Error('Firebase SDK not initialized (window.__fb missing)'); }
    const user = await fbEnsureAuth();
    if(!user) throw new Error('Anonymous auth failed (check that Anonymous sign-in is enabled)');
    out.uid = user.uid;
    const ref = __fb.db.collection('dashboards').doc(user.uid).collection('diag').doc('ping');
    await ref.set({ ok:true, t: Date.now() }, { merge: true });
    out.write = 'ok';
  }catch(e){ out.error = { code: e.code || e.name || 'error', message: e.message || String(e) }; }
  console.log('fbDiag:', out);
  const s = fbStatus();
  if(out.error){ s.set('Offline', false, `${out.error.code}: ${out.error.message}`); } else { s.set('Connected', true, `uid: ${out.uid}`); s.time(Date.now()); }
  return out;
};

// Build the Birds Eye View table based on the currently filtered rows.
function renderBirdsEyeView(){
  const el = document.getElementById('bev-table'); if(!el) return;
  // If user selected a single month, show for that month; else use latest month in filtered data
  const rows = STATE.filtered;
  if(!rows.length){ el.innerHTML = '<tbody><tr><td>No data</td></tr></tbody>'; return; }
  // Always default to the latest month present in the current filtered data
  // until the user explicitly chooses a "Compare With" period.
  const order = Array.from(new Set(rows.map(r=> r.month))).sort((a,b)=> monthKey(a)-monthKey(b));
  const monthToShow = order[order.length-1];
  const compareSel = document.getElementById('bev-compare');
  const compareMonth = compareSel ? compareSel.value : '';
  // Check quick period chips selection
  const activeChip = document.querySelector('#bev-quick .chip.active');
  let compareLabel = '';
  let listCmp = [];
  if(activeChip){
    const p = activeChip.dataset.period;
    const latestFY = monthToFiscal(monthToShow).fy;
    if(p==='q1'||p==='q2'||p==='q3'||p==='q4'){
      const q = Number(p.slice(1));
      listCmp = aggregateByPeriod(rows, { type:'q', value:q, fy: latestFY });
      compareLabel = labelForPeriod({ type:'q', value:q, fy: latestFY });
    } else if(p==='h1' || p==='h2'){
      const h = Number(p.slice(1));
      listCmp = aggregateByPeriod(rows, { type:'h', value:h, fy: latestFY });
      compareLabel = labelForPeriod({ type:'h', value:h, fy: latestFY });
    } else if(p==='fy'){
      listCmp = aggregateByPeriod(rows, { type:'fy', fy: latestFY });
      compareLabel = labelForPeriod({ type:'fy', fy: latestFY });
    } else if(p==='lastfy'){
      listCmp = aggregateByPeriod(rows, { type:'lastfy', fy: latestFY-1 });
      compareLabel = labelForPeriod({ type:'lastfy', fy: latestFY-1 });
    }
  } else {
    // Fallback to single compare month, if any
    listCmp = compareMonth ? rows.filter(r=> r.month===compareMonth) : [];
    compareLabel = compareMonth;
  }
  const list = rows.filter(r=> r.month===monthToShow);
  // Aggregate by (client, location) pair as in the screenshot rows
  const key = r=> `${r.client}__${r.location}`;
  const map = new Map();
  for(const r of list){
    const k = key(r);
    if(!map.has(k)) map.set(k, {
      client: r.client,
      location: r.location,
      bedCapacity: 0,
      rentalCost: 0,
      occBeds: 0,
      availBeds: 0,
      assoc: 0,
      margin: 0,
    });
    const o = map.get(k);
    o.bedCapacity += (r.bedCapacity||0);
    o.rentalCost += (r.rentalCost||0);
    o.occBeds += (r.occupiedBeds||0);
    o.availBeds += (r.unoccupiedBeds||0);
    o.assoc += (r.associateRecovery||0);
    o.margin += (r.margin||0);
  }
  const arr = Array.from(map.values());
  // Build compare map if selected
  const mapCmp = new Map();
  if(listCmp.length){
    for(const r of listCmp){
      const k = key(r);
      if(!mapCmp.has(k)) mapCmp.set(k, {
        bedCapacity: 0, rentalCost: 0, occBeds: 0, availBeds: 0, assoc: 0, margin: 0
      });
      const o = mapCmp.get(k);
      o.bedCapacity += (r.bedCapacity||0);
      o.rentalCost += (r.rentalCost||0);
      o.occBeds += (r.occupiedBeds||0);
      o.availBeds += (r.unoccupiedBeds||0);
      o.assoc += (r.associateRecovery||0);
      o.margin += (r.margin||0);
    }
  }
  // Enrich with compare metrics, deltas, and Break-even Occupancy (beds)
  const enriched = arr.map(r=>{
    const c = mapCmp.get(`${r.client}__${r.location}`) || {bedCapacity:0, occBeds:0, availBeds:0, assoc:0, margin:0, rentalCost:0};
    const delta = r.margin - (c.margin||0);
    const base = (c.margin||0);
    const deltaPct = base!==0 ? (delta/Math.abs(base))*100 : (r.margin!==0? 100 : 0);
    const arpb = (r.occBeds>0) ? (r.assoc / r.occBeds) : 0;
    const beCurr = arpb>0 ? Math.round((r.rentalCost||0) / arpb) : (r.bedCapacity||0);
    const cArpb = (c.occBeds>0) ? (c.assoc / c.occBeds) : 0;
    const beCmp = cArpb>0 ? Math.round((c.rentalCost||0) / cArpb) : (c.bedCapacity||0);
    const clamp = (v, max)=> Math.max(0, Math.min(max||0, v||0));
    return { ...r, c, delta, deltaPct, beOcc: clamp(beCurr, r.bedCapacity), beOccCmp: clamp(beCmp, c.bedCapacity) };
  });
  // Sort: margin (desc) by default; can switch to delta or deltaPct
  const sortSel = document.getElementById('bev-sort');
  const sortKey = sortSel ? sortSel.value : 'margin';
  enriched.sort((a,b)=>{
    if(sortKey==='delta') return (b.delta)-(a.delta);
    if(sortKey==='deltaPct') return (b.deltaPct)-(a.deltaPct);
    return (b.margin)-(a.margin);
  });
  // Compute grand totals
  const total = enriched.reduce((t,x)=> ({
    bedCapacity: t.bedCapacity + x.bedCapacity,
    rentalCost: t.rentalCost + x.rentalCost,
    occBeds: t.occBeds + x.occBeds,
    availBeds: t.availBeds + x.availBeds,
    assoc: t.assoc + x.assoc,
    margin: t.margin + x.margin,
  }), {bedCapacity:0,rentalCost:0,occBeds:0,availBeds:0,assoc:0,margin:0});

  let head = '';
  let body = '';
  if(listCmp.length){
    // Two-row header: group by metric with month labels beneath
    head = `
      <thead>
        <tr>
          <th rowspan="2">Client Name</th>
          <th rowspan="2">Location</th>
          <th colspan="2">Bed Capacity</th>
          <th colspan="2">Total Rental Cost</th>
          <th colspan="2">Occupied Beds</th>
          <th colspan="2">Break-Even Occ (#)</th>
          <th colspan="2">Un-Occupied Beds</th>
          <th colspan="2">Associate Recovery</th>
          <th colspan="3">Margin</th>
        </tr>
        <tr>
          <th>${monthToShow}</th><th>${compareLabel||compareMonth||'Compare'}</th>
          <th>${monthToShow}</th><th>${compareLabel||compareMonth||'Compare'}</th>
          <th>${monthToShow}</th><th>${compareLabel||compareMonth||'Compare'}</th>
          <th>${monthToShow}</th><th>${compareLabel||compareMonth||'Compare'}</th>
          <th>${monthToShow}</th><th>${compareLabel||compareMonth||'Compare'}</th>
          <th>${monthToShow}</th><th>${compareLabel||compareMonth||'Compare'}</th>
          <th>${monthToShow}</th><th>${compareLabel||compareMonth||'Compare'}</th><th>Δ (₹ / %)</th>
        </tr>
      </thead>`;
    // Build compare grand total row first
    const tCmp = Array.from(mapCmp.values()).reduce((s,c)=> ({
      bedCapacity:s.bedCapacity+(c.bedCapacity||0), rentalCost:s.rentalCost+(c.rentalCost||0), occ:s.occ+(c.occBeds||0), avail:s.avail+(c.availBeds||0), assoc:s.assoc+(c.assoc||0), margin:s.margin+(c.margin||0)
    }), {bedCapacity:0,rentalCost:0,occ:0,avail:0,assoc:0,margin:0});
    const totArpb = total.occBeds>0 ? (total.assoc/total.occBeds) : 0;
    const totalBeOcc = totArpb>0 ? Math.round(total.rentalCost / totArpb) : total.bedCapacity;
    const tCmpArpb = tCmp.occ>0 ? (tCmp.assoc/tCmp.occ) : 0;
    const tCmpBeOcc = tCmpArpb>0 ? Math.round(tCmp.rentalCost / tCmpArpb) : tCmp.bedCapacity;
    const dTot = total.margin - tCmp.margin;
    const pctTot = tCmp.margin!==0? (dTot/Math.abs(tCmp.margin))*100 : (total.margin!==0?100:0);
    const clsTot = (a,b)=> (Number(a)===Number(b))? '' : (Number(a)>Number(b)? 'pos':'neg');
    const totalsRow = `
      <tr class="bev-grand">
            <th>Grand Total</th>
            <th>${compareLabel? compareLabel : ''}</th>
            <th class="${clsTot(total.bedCapacity, tCmp.bedCapacity)}">${COMMA.format(total.bedCapacity)}</th>
            <th>${COMMA.format(tCmp.bedCapacity)}</th>
            <th class="${clsTot(total.rentalCost, tCmp.rentalCost)}">${INR.format(total.rentalCost)}</th>
            <th>${INR.format(tCmp.rentalCost)}</th>
            <th class="bev-occ ${clsTot(total.occBeds, tCmp.occ)}">${COMMA.format(total.occBeds)}</th>
            <th class="bev-occ">${COMMA.format(tCmp.occ)}</th>
            <th class="bev-be ${clsTot(totalBeOcc, tCmpBeOcc)}">${COMMA.format(totalBeOcc)}</th>
            <th class="bev-be">${COMMA.format(tCmpBeOcc)}</th>
            <th class="${clsTot(total.availBeds, tCmp.avail)}">${COMMA.format(total.availBeds)}</th>
            <th>${COMMA.format(tCmp.avail)}</th>
            <th class="${clsTot(total.assoc, tCmp.assoc)}">${INR.format(total.assoc)}</th>
            <th>${INR.format(tCmp.assoc)}</th>
            <th class="${clsTot(total.margin, tCmp.margin)}">${INR.format(total.margin)}</th>
            <th>${INR.format(tCmp.margin)}</th>
            <th class="${dTot>=0?'pos':'neg'}">${INR.format(dTot)} (${Math.round(pctTot)}%)</th>
          </tr>`;
    body = `
      <tbody>
        ${totalsRow}
        ${enriched.map(r=> {
          const c = r.c;
          const d = r.delta; const pct = r.deltaPct;
          const cls = (a,b)=> (Number(a)===Number(b))? '' : (Number(a)>Number(b)? 'pos':'neg');
          return `
          <tr>
            <td>${r.client}</td>
            <td>${r.location}</td>
            <td class="${cls(r.bedCapacity, c.bedCapacity||0)}">${COMMA.format(r.bedCapacity)}</td>
            <td>${COMMA.format(c.bedCapacity||0)}</td>
            <td class="${cls(r.rentalCost, c.rentalCost||0)}">${INR.format(r.rentalCost)}</td>
            <td>${INR.format(c.rentalCost||0)}</td>
            <td class="bev-occ ${cls(r.occBeds, c.occBeds||0)}">${COMMA.format(r.occBeds)}</td>
            <td class="bev-occ">${COMMA.format(c.occBeds||0)}</td>
            <td class="bev-be ${cls(r.beOcc, r.beOccCmp||0)}">${COMMA.format(r.beOcc)}</td>
            <td class="bev-be">${COMMA.format(r.beOccCmp||0)}</td>
            <td class="${cls(r.availBeds, c.availBeds||0)}">${COMMA.format(r.availBeds)}</td>
            <td>${COMMA.format(c.availBeds||0)}</td>
            <td class="${cls(r.assoc, c.assoc||0)}">${INR.format(r.assoc)}</td>
            <td>${INR.format(c.assoc||0)}</td>
            <td class="${cls(r.margin, c.margin||0)}">${INR.format(r.margin)}</td>
            <td>${INR.format(c.margin||0)}</td>
            <td class="${d>=0?'pos':'neg'}">${INR.format(d)} (${Math.round(pct)}%)</td>
          </tr>`; }).join('')}
      </tbody>`;
  } else {
    head = `
      <thead>
        <tr>
          <th>Client Name</th>
          <th>Location</th>
          <th>Bed Capacity</th>
          <th>Total Rental Cost</th>
          <th class="bev-occ">${monthToShow} Bed Occupancy</th>
          <th class="bev-be">Break-Even Occupancy #</th>
          <th>${monthToShow} Un-Occupied</th>
          <th>Associate Recovery</th>
          <th>Margin</th>
        </tr>
      </thead>`;
    // Compute BE for totals in single-month mode
    const totArpb = total.occBeds>0 ? (total.assoc/total.occBeds) : 0;
    const totalBeOcc = totArpb>0 ? Math.round(total.rentalCost / totArpb) : total.bedCapacity;
    const totalsRow = `
        <tr class="bev-grand">
          <th>Grand Total</th>
          <th></th>
          <th>${COMMA.format(total.bedCapacity)}</th>
          <th>${INR.format(total.rentalCost)}</th>
          <th class="bev-occ">${COMMA.format(total.occBeds)}</th>
          <th class="bev-be">${COMMA.format(totalBeOcc)}</th>
          <th>${COMMA.format(total.availBeds)}</th>
          <th>${INR.format(total.assoc)}</th>
          <th class="${total.margin>=0?'pos':'neg'}">${INR.format(total.margin)}</th>
        </tr>`;
    body = `
      <tbody>
        ${totalsRow}
        ${enriched.map(r=> `
          <tr>
            <td>${r.client}</td>
            <td>${r.location}</td>
            <td>${COMMA.format(r.bedCapacity)}</td>
            <td>${INR.format(r.rentalCost)}</td>
            <td class="bev-occ">${COMMA.format(r.occBeds)}</td>
            <td class="bev-be">${COMMA.format(r.beOcc)}</td>
            <td>${COMMA.format(r.availBeds)}</td>
            <td>${INR.format(r.assoc)}</td>
            <td class="${r.margin>=0?'pos':'neg'}">${INR.format(r.margin)}</td>
          </tr>`).join('')}
      </tbody>`;
  }
  el.innerHTML = head + body;
  // Make table more compact when comparing to avoid horizontal scroll
  el.classList.toggle('bev-compact', !!listCmp.length);
  // If chart view is active, render it
  const chartWrap = document.getElementById('bev-chart');
  if(chartWrap && chartWrap.style.display!=='none'){ renderBirdsEyeChart(enriched, monthToShow, compareLabel||compareMonth); }
}

// Render a bar chart for hand-to-hand margin comparison
function renderBirdsEyeChart(enrichedArg, monthToShow, compareLabel){
  const el = document.getElementById('bev-chart'); if(!el) return;
  // Build data from latest computed table if not provided
  let data = enrichedArg;
  if(!data){
    const rows = STATE.filtered;
    const selMonths = STATE.filters.months;
    let m = (selMonths && selMonths.length===1) ? selMonths[0] : Array.from(new Set(rows.map(r=> r.month))).sort((a,b)=> monthKey(a)-monthKey(b)).pop();
    const list = rows.filter(r=> r.month===m);
    const k = r=> `${r.client}__${r.location}`; const map = new Map();
    for(const r of list){ const id = k(r); if(!map.has(id)) map.set(id,{client:r.client,location:r.location,margin:0}); map.get(id).margin+=(r.margin||0); }
    data = Array.from(map.values());
  }
  const names = data.map(r=> `${r.client} — ${r.location}`);
  const curr = data.map(r=> r.margin);
  const cmp = data.map(r=> (r.c?.margin)||0);
  const delta = data.map(r=> r.delta || (r.margin - ((r.c?.margin)||0)));
  if(!window._bevChart){ window._bevChart = echarts.init(el); }
  const chart = window._bevChart;
  chart.setOption({
    tooltip:{trigger:'axis', valueFormatter:v=> INR.format(v)},
    legend:{textStyle:{color:'#dbe2ff'}},
    grid:{left:140,right:12,top:20,bottom:20},
    xAxis:{type:'value',axisLabel:{formatter:v=> inrShort(v)}},
    yAxis:{type:'category',data:names},
    series:[
      {name: monthToShow||'Current', type:'bar', data: curr, itemStyle:{color:'#6d7cff'}},
      ...(compareLabel? [{name: compareLabel, type:'bar', data: cmp, itemStyle:{color:'#ffd166'}}] : []),
      ...(compareLabel? [{name: 'Δ Margin', type:'bar', data: delta, itemStyle:{color:(p)=> p.data>=0?'#1ec997':'#ff5d7a'}}] : [])
    ]
  }, true);
  setTimeout(()=> chart.resize(), 0);
}
