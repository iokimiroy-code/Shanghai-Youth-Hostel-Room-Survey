// 移植自主站重置提醒日历。AIHOT MIT 授权见 licenses/aihot-reset-calendar-MIT.txt
const DAY = 86400000;
const OFFSET = 8 * 3600000;
const radarDayKey = value => {
  const time = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(time) ? new Date(time + OFFSET).toISOString().slice(0, 10) : '';
};

function radarMonthDays(month, now = Date.now()) {
  const [year, number] = month.split('-').map(Number);
  const first = Date.UTC(year, number - 1, 1);
  const offset = (new Date(first).getUTCDay() + 6) % 7;
  const end = Date.UTC(year, number, 1);
  // Adapted from AIHOT ResetCalendar.tsx (MIT), cc66cceb: Monday-first, 35 or 42 cells.
  const total = Math.max(35, Math.ceil((offset + (end - first) / DAY) / 7) * 7);
  const today = radarDayKey(now);
  const days = Array.from({ length: total }, (_, index) => {
    const key = new Date(first + (index - offset) * DAY).toISOString().slice(0, 10);
    return { date:key, number:Number(key.slice(8)), inMonth:key.startsWith(month), today:key === today };
  });
  return days;
}

function moveRadarMonth(month, step) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + step, 1)).toISOString().slice(0, 7);
}

const $ = selector => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const selected = key => (params.get(key) || '').split(',').filter(Boolean);
const size = 6;
let ids = selected('ids'), districts = selected('districts');
const pins = new Set(ids);
let month = radarDayKey(Date.now()).slice(0, 7), chosen = '', page = 0;
const calendarData = new Map();
const stationMap = createStationMap($('#stationMap'), {
  calendarData, dates: () => [chosen || params.get('date_from') || '', params.get('date_to') || '']
});
function syncMap() {
  const marked = Array.from(pins, id => stations.find(s => String(s.id) === id)).filter(Boolean);
  $('#clearMap').hidden = !marked.length;
  stationMap(marked);
}
$('#clearMap').onclick = () => {
  pins.clear();
  document.querySelectorAll('.pin input').forEach(input => input.checked = false);
  syncMap();
};
let stations = [], cards = [], controller, searchTimer;
const short = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8));
const tomorrow = date => new Date(Date.parse(date) + DAY).toISOString().slice(0, 10);

function runs(days) {
  const groups = [];
  for (const date of Object.keys(days).sort()) {
    if (!(days[date] > 0)) continue;
    const last = groups.at(-1);
    if (last && last.end === date) {
      last.end = tomorrow(date);
      last.nights++;
    } else {
      groups.push({start:date, end:tomorrow(date), nights:1});
    }
  }
  return groups;
}

function drawCard(card) {
  const {el, data, error} = card;
  const days = data?.days || {};
  const groups = runs(days);
  const meta = el.querySelector('.meta');
  const detail = el.querySelector('.detail');
  const badge = el.querySelector('b');
  const available = Object.values(days).filter(Number.isInteger).length;
  badge.hidden = !groups.length;
  badge.textContent = groups.length ? '最长 ' + Math.max(...groups.map(g => g.nights)) + ' 晚' : '';
  meta.classList.toggle('error', !!error);
  meta.textContent = card.info + '  ·  ';
  if (error) {
    meta.append(error);
    const retry = document.createElement('button');
    retry.textContent = '重试';
    retry.onclick = () => loadCard(card, controller.signal);
    meta.append(retry);
  } else if (!data) {
    meta.append('正在查询房态…');
  } else {
    const time = new Date(data.updated * 1000 + OFFSET).toISOString().slice(11, 16);
    meta.append(available + ' 晚有数据  ·  ' + time + ' 更新');
  }

  const grid = el.querySelector('.reset-calendar-grid');
  grid.replaceChildren();
  for (const day of radarMonthDays(month)) {
    const n = days[day.date];
    const known = Number.isInteger(n);
    const tag = known ? (n > 0 ? '可约' : '不可约') : '暂无数据';
    const cell = document.createElement('button');
    cell.className = 'reset-calendar-day';
    cell.dataset.date = day.date;
    cell.setAttribute('aria-label', day.date + ' ' + tag);
    cell.setAttribute('aria-pressed', String(day.date === chosen));
    cell.disabled = !known;
    cell.classList.toggle('is-selected', day.date === chosen);
    if (!day.inMonth && !known) cell.classList.add('is-outside');
    const num = document.createElement('span');
    num.className = 'reset-calendar-number';
    num.textContent = day.inMonth || !known ? day.number : short(day.date);
    if (day.today) num.append(document.createElement('i'));
    cell.append(num);
    if (known) {
      cell.classList.add(n > 0 ? 'is-available' : 'is-full');
      const chip = document.createElement('span');
      chip.className = 'reset-calendar-chip';
      chip.textContent = tag;
      cell.append(chip);
      cell.onclick = () => {
        chosen = chosen === day.date ? '' : day.date;
        cards.forEach(drawCard);
        grid.querySelector('[data-date="' + day.date + '"]').focus({preventScroll:true});
      };
    }
    grid.append(cell);
  }

  detail.replaceChildren();
  if (!data) {
    detail.textContent = error ? '未取得数据，请重试。' : '正在计算连续晚数…';
  } else if (chosen) {
    const run = groups.find(g => g.start <= chosen && chosen < g.end);
    detail.textContent = short(chosen) + (run
      ? ' 入住 → ' + short(run.end) + ' 退房，连续 ' + ((Date.parse(run.end) - Date.parse(chosen)) / DAY) + ' 晚'
      : days[chosen] === 0 ? ' 当晚不可约' : ' 当晚暂无数据');
  } else if (!groups.length) {
    detail.textContent = available ? '已查询到的日期均不可约' : '暂未返回有效日期';
  } else {
    detail.append('入住 → 退房　');
    for (const g of groups) {
      const span = document.createElement('span');
      const count = document.createElement('strong');
      count.textContent = g.nights + '晚';
      span.append(short(g.start) + ' → ' + short(g.end) + ' ', count);
      detail.append(span);
    }
  }
}

async function loadCard(card, signal) {
  if (card.error) {
    card.error = '';
    drawCard(card);
  }
  try {
    const res = await fetch('/api/calendar/' + encodeURIComponent(card.id), {signal, cache:'no-store'});
    if (!res.ok) throw new Error('calendar');
    card.data = await res.json();
    if (!signal.aborted) calendarData.set(String(card.id), card.data);
  } catch (error) {
    if (signal.aborted) return;
    calendarData.delete(String(card.id));
    card.error = '房态查询失败';
  }
  if (!signal.aborted) drawCard(card);
}

function renderPage() {
  if (!stations.length) return;
  controller?.abort();
  controller = new AbortController();
  const {signal} = controller;
  const scope = $('#scope').value;
  const q = $('#search').value.trim().toLowerCase();
  const area = $('#district').value.split(',').filter(Boolean);
  const filtered = stations.filter(s =>
    (!ids.length || ids.includes(String(s.id))) &&
    (!area.length || area.includes(s.district)) &&
    (scope === 'all' || s.groupOnly === (scope === 'group')) &&
    (s.name + ' ' + s.district).toLowerCase().includes(q)
  );
  if (ids.length) filtered.sort((a,b) => ids.indexOf(String(a.id)) - ids.indexOf(String(b.id)));
  const total = Math.ceil(filtered.length / size);
  page = Math.max(0, Math.min(page, total-1));
  $('#pages').hidden = total < 2;
  $('#page').textContent = (page + 1) + ' / ' + total;
  $('#back').disabled = !page;
  $('#forward').disabled = page + 1 >= total;
  $('#summary').textContent = (ids.length ? '限定已选 ' + ids.length + ' 家 · ' : '') +
    (filtered.length ? '共 ' + filtered.length + ' 家驿站' : '未匹配到驿站，请调整或清除筛选');
  $('#cards').replaceChildren();
  cards = filtered.slice(page * size, (page + 1) * size).map(s => {
    const el = $('#card').content.firstElementChild.cloneNode(true);
    el.querySelector('h2').textContent = s.name;
    const box = el.querySelector('.pin input');
    const id = String(s.id);
    box.checked = pins.has(id);
    box.setAttribute('aria-label', '地图标记 ' + s.name);
    box.onchange = () => {
      if (box.checked) pins.add(id);
      else pins.delete(id);
      syncMap();
    };
    $('#cards').append(el);
    const info = [s.district, s.groupOnly ? '仅集体' : '个人可申请'].filter(Boolean).join('  ·  ');
    const card = {id:s.id, el, info};
    drawCard(card);
    return card;
  });
  // 只查询当前页，最多三家并发，翻页后取消旧队列。
  const queue = cards.slice();
  async function worker() {
    while (!signal.aborted && queue.length) await loadCard(queue.shift(), signal);
  }
  for (let i=0; i<3; i++) worker();
}

async function init() {
  $('#refresh').disabled = true;
  $('#summary').textContent = '正在查询驿站目录…';
  try {
    const res = await fetch('/api/stations');
    if (!res.ok) throw new Error('catalog');
    stations = await res.json();
    if (!stations.length) throw new Error('empty catalog');
  } catch {
    $('#summary').textContent = '未取得驿站目录，请点击「刷新房态」重试';
    return;
  } finally {
    $('#refresh').disabled = false;
  }
  const areas = new Set(stations.map(s => s.district).filter(Boolean));
  for (const area of areas) $('#district').add(new Option(area, area));
  if (districts.length > 1 || (districts.length && !areas.has(districts[0]))) {
    $('#district').add(new Option(districts.join('、'),districts.join(',')));
  }
  $('#district').value = districts.join(',');
  syncMap();
  renderPage();
}

function changeMonth(step) {
  month = step ? moveRadarMonth(month, step) : radarDayKey(Date.now()).slice(0,7);
  chosen = '';
  $('#month').textContent = month.slice(0,4) + ' 年 ' + Number(month.slice(5)) + ' 月';
  cards.forEach(drawCard);
}
function filter() { page = 0; renderPage(); }
$('#search').value = params.get('q') || '';
if (['personal','all','group'].includes(params.get('scope'))) $('#scope').value = params.get('scope');
$('#prev').onclick = () => changeMonth(-1);
$('#next').onclick = () => changeMonth(1);
$('#today').onclick = () => changeMonth(0);
$('#refresh').onclick = () => {
  calendarData.clear();
  stations.length ? renderPage() : init();
};
$('#back').onclick = () => { page--; renderPage(); };
$('#forward').onclick = () => { page++; renderPage(); };
$('#search').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(filter, 350); };
$('#scope').onchange = $('#district').onchange = filter;
$('#clear').onclick = () => {
  ids = []; districts = []; chosen = '';
  params.delete('date_from');
  params.delete('date_to');
  $('#search').value = $('#district').value = '';
  $('#scope').value = 'all';
  history.replaceState(null, '', location.pathname + '?scope=all');
  filter();
};
changeMonth(0);
init();
