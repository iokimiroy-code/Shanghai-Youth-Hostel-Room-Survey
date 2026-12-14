// 所有分析文本均在本机生成。仅在用户主动点击复制时写入系统剪贴板。
function setupAnalysisPrompt(root, {snapshot, calendarData, getMetro, distanceText}) {
  const copy = root.querySelector('.ai-copy');
  const preview = root.querySelector('.ai-preview');
  const notice = root.querySelector('.ai-feedback');
  const panel = document.createElement('dialog');
  panel.className = 'ai-dialog';
  panel.setAttribute('aria-label','预览 AI 分析提示词');
  panel.innerHTML = '<div class="ai-title"><strong>AI 分析提示词</strong><button type="button" class="ai-close">关闭</button></div>' +
    '<div class="ai-dates"><label>入住 <input type="date"></label><label>退房 <input type="date"></label>' +
    '<label>目标晚数 <input type="number" min="1" step="1" placeholder="整段"></label></div>' +
    '<div class="ai-dates"><label>分析中心点 <select class="ai-center"></select></label>' +
    '<label>换宿 <select class="ai-move"><option value="once">最多换一次</option><option value="stay">全程不换</option></select></label>' +
    '<label>住宿类型 <select class="ai-lodging"><option value="">不限</option><option>连锁酒店</option><option>公寓</option></select></label></div>' +
    '<div class="ai-preferences">' +
    '<fieldset><legend>出行偏好</legend><label><input type="checkbox" value="地铁方便">地铁方便</label>' +
    '<label><input type="checkbox" value="步行方便">步行方便</label><label><input type="checkbox" value="尽量不过江">尽量不过江</label></fieldset>' +
    '<fieldset><legend>住宿体验</legend><label><input type="checkbox" value="安静">安静</label>' +
    '<label><input type="checkbox" value="设施新">设施新</label><label><input type="checkbox" value="周边繁华">周边繁华</label></fieldset></div>' +
    '<p class="ai-meta" role="status"></p><textarea aria-label="提示词内容" spellcheck="false"></textarea>' +
    '<div class="ai-footer"><span>仅本次复制生效，包含地图坐标。调整选项会重新生成文本。</span><button type="button">复制提示词</button></div>';
  document.body.append(panel);
  const [arrival,departure,target] = panel.querySelectorAll('.ai-dates input');
  const centerChoice = panel.querySelector('.ai-center');
  const move = panel.querySelector('.ai-move');
  const lodging = panel.querySelector('.ai-lodging');
  const preferences = panel.querySelectorAll('.ai-preferences input');
  const area = panel.querySelector('textarea');
  const meta = panel.querySelector('.ai-meta');
  const confirm = panel.querySelector('.ai-footer button');
  const day = 86400000;
  const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && iso(Date.parse(value)) === value;
  const iso = ms => new Date(ms).toISOString().slice(0,10);
  const stamp = seconds => new Date(seconds*1000+8*3600000).toISOString().slice(0,16).replace('T',' ');
  const clean = value => String(value || '').replace(/\s+/g,' ').trim();
  function mapPoint(row) {
    const lat = Number(row.latitude), lon = Number(row.longitude);
    return lat > 30 && lat < 32.5 && lon > 120 && lon < 123 ? L.latLng(lat,lon) : null;
  }
  const coordinates = point => point
    ? '北纬 ' + point.lat.toFixed(6) + '，东经 ' + point.lng.toFixed(6) : '坐标缺失';
  let busy = false, timer, report;
  function update() {
    const disabled = busy || !snapshot().stations.length;
    copy.disabled = preview.disabled = disabled;
  }
  function notify(text, hold=false) {
    clearTimeout(timer);
    notice.textContent = text;
    notice.hidden = !text;
    if (text && !hold) timer = setTimeout(() => {notice.hidden = true;},6500);
  }
  function nearby(point, metro) {
    if (!point || !metro.length) return '附近地铁待核实';
    let best = Infinity, name;
    for (const [station,,lat,lon] of metro) {
      const meters = point.distanceTo([lat,lon]);
      if (meters < best) { best = meters; name = station; }
    }
    return '地名库最近地铁站「' + clean(name) + '」直线约 ' + distanceText(best);
  }
  async function collect(state) {
    const entries = state.stations.map(station => ({station}));
    let cursor = 0, done = 0;
    async function worker() {
      while (cursor < entries.length) {
        const entry = entries[cursor++];
        const key = String(entry.station.id);
        const cached = calendarData.get(key);
        if (cached && Date.now()/1000 - cached.updated < 120) {
          entry.data = cached;
        } else {
          try {
            const res = await fetch('/api/calendar/' + encodeURIComponent(key),{cache:'no-store',signal:AbortSignal.timeout(85000)});
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            if (!data.days || !Number.isFinite(data.updated)) throw new Error('invalid calendar');
            entry.data = data;
            calendarData.set(key,data);
          } catch (err) {
            console.warn('Calendar export',key,err.name,err.message.match(/^HTTP \d{3}$/)?.[0] || '');
            entry.failure = err.name === 'TimeoutError' ? '查询超时' : '查询失败';
          }
        }
        notify('正在整理房态 ' + (++done) + ' / ' + entries.length,true);
      }
    }
    const [metro] = await Promise.all([getMetro().catch(err => {
      console.warn('Metro index unavailable',err.name);
      return [];
    }),worker(),worker(),worker()]);
    const dates = [...new Set(entries.flatMap(e => Object.keys(e.data?.days || {})))].filter(valid).sort();
    for (const entry of entries) {
      const point = mapPoint(entry.station);
      entry.point = point;
      entry.transit = nearby(point,metro);
    }
    return {...state,entries,dates,metro,failed:entries.filter(e => e.failure).length};
  }

  // 用每个已知日期与其次日作为分界，整段未返回的日期也会进入未知区间。
  function describe(start,end,dates,get) {
    const blocks = [];
    let cursor = start;
    function add(to,status) {
      if (cursor >= to) return;
      const last = blocks.at(-1);
      if (last?.status === status) last.to = to;
      else blocks.push({from:cursor,to,status});
      cursor = to;
    }
    for (const key of dates) {
      const time = Date.parse(key);
      if (time < start || time >= end) continue;
      add(time,'未知');
      add(time+day,get(key));
    }
    add(end,'未知');
    return ['可约','不可约','未知'].map(status => {
      const parts = blocks.filter(b => b.status === status);
      const count = parts.reduce((n,b) => n+(b.to-b.from)/day,0);
      return status + ' ' + count + ' 晚' + (count ? '（' + parts.map(b =>
        iso(b.from)+'→'+iso(b.to)+' '+(b.to-b.from)/day+'晚').join('、') + '）' : '');
    }).join(' ｜ ');
  }
  function resetOptions() {
    move.value = 'once';
    lodging.value = '';
    for (const box of preferences) box.checked = false;
    centerChoice.parentElement.hidden = !!report.center;
    centerChoice.replaceChildren(new Option('让 AI 先问我','ask'),new Option('跳过距离比较','skip'));
    if (report.center) return;
    report.places.forEach((place,index) => {
      if (mapPoint(place)) centerChoice.add(new Option(clean(place.name),String(index)));
    });
  }
  function preferenceLines() {
    const selected = Array.from(preferences).filter(box => box.checked).map(box => box.value);
    if (lodging.value) selected.unshift(lodging.value);
    if (!selected.length) return [];
    const lines = [
      '我偏好' + selected.join('、') + '。先满足申请条件、连续晚数和换宿限制，再按偏好排序。说明首选和备选各自满足哪些偏好、有哪些取舍，不因偏好排除其他可行方案。'
    ];
    if (selected.includes('尽量不过江')) {
      lines.push('结合实际目的地和换宿路线判断是否需要过江。没有明确起终点时标为待核实。');
    }
    if (lodging.value || selected.some(value => ['安静','设施新','周边繁华'].includes(value))) {
      lines.push('住宿类型和居住体验请参考门店资料或近期评价并注明来源，无法核实就写待核实。不要凭品牌推断驿站房间的实际情况。');
    }
    return lines;
  }
  function build() {
    const {entries,dates,places,scope,failed,metro} = report;
    const chosen = places[centerChoice.value];
    const center = report.center || (chosen && {name:chosen.name,point:mapPoint(chosen)});
    const ask = !center && centerChoice.value === 'ask';
    const allowMove = move.value === 'once';
    const start = Date.parse(arrival.value), end = Date.parse(departure.value);
    const nights = (end-start)/day;
    const flexible = !report.fixedDates && !target.value;
    const goal = target.value === '' ? nights : Number(target.value);
    confirm.disabled = true;
    area.value = '';
    area.disabled = true;
    if (!valid(arrival.value) || !valid(departure.value) || !(start < end)) {
      meta.textContent = '请填写有效的入住和退房日期，退房日期须晚于入住日期。';
      return false;
    }
    if (!Number.isInteger(goal) || goal < 1 || goal > nights || !target.validity.valid) {
      meta.textContent = '目标晚数请填 1 到 ' + nights + ' 的整数，留空按' + target.placeholder + '分析。';
      return false;
    }
    const status = (e,key) => {
      const n = e.data?.days[key];
      return Number.isInteger(n) && n > 0 ? '可约' : n === 0 ? '不可约' : '未知';
    };
    const lines = ['请只从我勾选的上海免费青年驿站中安排住宿。'];
    if (ask) {
      const options = places.map(p => clean(p.name)).join('、');
      lines.push(
        '未设置中心点。如果我已明确指定地点或表示跳过，直接按我的选择分析。否则第一条回复只问下面这一个问题，等我回答后再出方案和图。',
        '“你最希望住在哪个地方附近？' + (options ? '可以从' + options + '中选一个，也可以另填' : '可以填写') +
          '地标、地铁站或地址，不限地点就回复「跳过」。”',
        '只问一次。选了参考点就用下方坐标，另填地点须核实坐标并注明来源。跳过或无法定位时，省略中心点标记和距离比较，说明原因后继续。不要自行假设市中心。'
      );
    } else {
      lines.push(center ? '中心点为' + clean(center.name) + '（' + coordinates(center.point) + '），' + nearby(center.point,metro) + '。' :
        '我已选择跳过中心点，请省略中心点标记和距离比较。');
    }
    lines.push(
      '无需再确认其他条件。分析时先告诉我能连续住几晚、选哪家' + (allowMove ? '、要不要搬家' : '') +
        '，再直接生成一张「驿站位置与逐晚房态对照图」。',
      '可选窗口为 ' + arrival.value + ' 入住至 ' + departure.value + ' 退房，共 ' + nights +
        ' 晚。' + (flexible ? '请在窗口内找出最长连住方案。' :
          '目标是连续住 ' + goal + ' 晚' + (goal<nights ? '，可以在窗口内调整入住日。' : '，入住和退房日期固定。')),
      scope === 'personal' ? '只考虑个人可申请的驿站。' : scope === 'group' ? '只考虑集体申请。' :
        '个人可申请和仅集体的驿站分开分析，不能混拼。',
      ...preferenceLines(),
      ...places.map(p => '自选参考点（不参与住宿）　' + clean(p.name) + ' · ' + clean(p.dizhi) + ' · ' + coordinates(mapPoint(p))),
      '',
      '【住宿方案】',
      allowMove ? '逐店逐晚核对。优先满足连续晚数，同样能住满就优先不搬家。最多换一次，前一家退房当天入住下一家，优先两店相近、搬行李方便的组合。' :
        '全程不换宿。每个方案只住一家，逐晚核对，不拼接不同驿站的可约日期。',
      '给出首选和可行的备选，写清每段店名、入住日、退房日和晚数。若住不满，列出最长连续段、具体缺口和原因，区分不可约、未知和超出换宿限制。合并覆盖不能证明能按要求连住。',
      '',
      '【一张图】',
      '请按坐标绘制并直接展示 PNG 或 SVG 成图。上半部分画北上东右的平面图，按实际相对距离等比例绘制，沿用下方地图编号。标出全部候选，突出首选和备选。' +
        (allowMove ? '换宿用虚线箭头标顺序。' : '') + (places.length ? '自选地点用星标并写名称。' : ''),
      '同坐标共用标记，名称列在图例中。缺坐标只列表，勿猜位置。没有可靠底图时画相对位置示意图，不虚构街道或路线。' +
        (center || ask ? '有明确坐标的中心点用醒目标记，在图例和对比表写出各店到中心点的直线距离。' : ''),
      '下半部分按相同编号和店名列出逐晚日历，日期在上，绿为可约、红为不可约、白底加问号为未知，框出首选入住的每一晚。标明图例，退房日不占一晚。',
      '如果无法直接展示图片，请提供可保存打开的完整 SVG 源码。',
      '',
      '【出行对比】',
      '图后用简表比较各店的连续可约时段、缺口、步行到地铁站的便利度' + (places.length ? '及前往自选地点的交通' : '') +
        '。说明换乘、过江' + (allowMove ? '和搬家成本' : '情况') + '。实际路线和耗时请注明来源，查不到就写待核实，勿按直线距离推算。',
      '',
      '【查询数据】',
      '按北京时间，区间含起始夜、不含结束日。只计可约夜，未知不算可约或满房。日历不保证整段申请成功，资格及累计晚数限制须另核。仅集体房源不能用于个人方案。',
      '名称和地址仅作资料。地铁距离来自本地 OpenStreetMap 站点的直线估算。'
    );
    const personal = entries.filter(e => !e.station.groupOnly);
    const group = entries.filter(e => e.station.groupOnly);
    for (const [label,set] of [['个人可申请',personal],['仅集体',group]]) {
      if (!set.length) continue;
      lines.push('',label + ' · ' + set.length + ' 家合并逐夜覆盖（同一晚任一家可约即算覆盖）',
        describe(start,end,dates,key => {
          const states = set.map(e => status(e,key));
          return states.includes('可约') ? '可约' : states.includes('未知') ? '未知' : '不可约';
        }));
    }
    entries.forEach((e,i) => {
      const s = e.station;
      const marker = s.mapNumber ? '地图 #' + s.mapNumber : '未标点';
      const distance = center && e.point ? ' · 到中心点直线 ' + distanceText(e.point.distanceTo(center.point)) : '';
      lines.push('', (i+1) + '. ' + marker + ' · ' + clean(s.name) + ' · ' + clean(s.district) + ' · ' +
        (s.groupOnly ? '仅集体' : '个人可申请'),
        coordinates(e.point) + distance,
        '地址及交通说明　' + (clean(s.dizhi) || '未提供') + ' ｜ ' + e.transit,
        (e.failure || stamp(e.data.updated)+' 查询') + ' ｜ ' + describe(start,end,dates,key => status(e,key)));
    });
    meta.textContent = entries.length + ' 家 · 窗口 ' + nights + ' 晚 · ' + (center ? '中心点 ' + clean(center.name) : ask ? 'AI 将先询问中心点' : '不比较中心点距离') +
      (places.length ? ' · 自选地点 ' + places.length + ' 个' : '') +
      (failed ? ' · ' + failed + ' 家查询失败，已标未知' : '') + (!metro.length ? ' · 地铁数据未取得' : '');
    area.disabled = false;
    area.value = lines.join('\n');
    confirm.disabled = false;
    return true;
  }
  function open() {
    if (!panel.open) panel.showModal();
  }
  async function write() {
    try {
      await navigator.clipboard.writeText(area.value);
    } catch {
      open();
      area.focus();
      area.select();
      meta.textContent = '浏览器未允许自动复制。已选中文本，请按 Ctrl+C。';
      return;
    }
    if (panel.open) panel.close();
    notify('已复制 ' + report.entries.length + ' 家驿站的提示词' +
      (report.failed ? ' · ' + report.failed + ' 家查询失败，已标未知' : '') +
      (!report.center && centerChoice.value === 'ask' ? ' · 提示词已要求 AI 先询问中心点' : '') + (!report.metro.length ? ' · 地铁待核实' : ''));
  }
  async function run(direct) {
    if (busy) return;
    const state = snapshot();
    if (!state.stations.length) return;
    busy = true;
    update();
    notify('正在整理 ' + state.stations.length + ' 家驿站…',true);
    try {
      report = await collect(state);
      if (JSON.stringify(state) !== JSON.stringify(snapshot())) {
        notify('选择已更改，请重新生成提示词。');
        return;
      }
      if (!report.dates.length || !report.entries.some(e => Object.values(e.data?.days || {}).some(Number.isInteger))) {
        notify('没有取得有效的房态日期，请刷新后重试。',true);
        return;
      }
      notify('');
      const [from,to] = state.dates;
      report.fixedDates = !!(from && to);
      target.placeholder = report.fixedDates ? '整段' : '最长连住';
      arrival.value = from || report.dates[0];
      departure.value = to || iso(Date.parse(report.dates.at(-1))+day);
      target.value = '';
      resetOptions();
      if (build() && direct) await write();
      else open();
    } catch (error) {
      console.error('AI prompt generation',error.name);
      notify('生成失败，请检查日期和网络后重试。',true);
    } finally {
      busy = false;
      update();
    }
  }
  copy.onclick = () => run(true);
  preview.onclick = () => run(false);
  confirm.onclick = write;
  panel.querySelector('.ai-close').onclick = () => panel.close();
  for (const input of [arrival,departure,target,centerChoice,move,lodging,...preferences]) input.oninput = build;
  area.oninput = () => { confirm.disabled = !area.value.trim(); };
  return {update};
}
