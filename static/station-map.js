// 驿站使用接口坐标，个人标记使用本机地名索引或用户点击的坐标。
function createStationMap(root, options = {}) {
  root.innerHTML = '<div class="map-heading"><strong></strong><button type="button" class="fit">查看全部标记</button>' +
    '<button type="button" class="expand">放大地图</button>' +
    '<div class="ai-actions"><button type="button" class="ai-preview" title="预览提示词，调整日期、中心点、换宿、住宿和出行偏好">预览</button>' +
    '<button type="button" class="ai-copy" title="复制房态、驿站、中心点和自选地点坐标，交给 AI 分析并画图。不会自动发送">复制 AI 提示词</button></div>' +
    '<div class="ai-feedback" role="status" hidden></div></div>' +
    '<div class="place-picker"></div>' +
    '<div class="distance-tools"><div><button type="button" class="pick-center">设中心点</button>' +
    '<button type="button" class="distances" disabled aria-pressed="false">显示距离</button>' +
    '<button type="button" class="clear-center" hidden>清除中心</button></div>' +
    '<div class="center-info" role="status"></div></div>' +
    '<div class="map-view" aria-label="驿站和自选地点"></div><div class="map-status" role="status"></div>' +
    '<div class="map-list"></div>';
  const view = root.querySelector('.map-view');
  const list = root.querySelector('.map-list');
  const status = root.querySelector('.map-status');
  const fit = root.querySelector('.fit');
  const expand = root.querySelector('.expand');
  const select = root.querySelector('.pick-center');
  const toggle = root.querySelector('.distances');
  const clear = root.querySelector('.clear-center');
  const summary = root.querySelector('.center-info');
  const main = root.closest('main');
  const dialog = document.createElement('dialog');
  dialog.className = 'map-dialog';
  dialog.setAttribute('aria-label','驿站地图与直线距离');
  const anchor = document.createComment('station map');
  root.before(anchor);
  document.body.append(dialog);
  const closeEmpty = document.createElement('button');
  closeEmpty.textContent = '收起地图';
  closeEmpty.type = 'button';
  fit.after(closeEmpty);
  let map, markers, last = null, tileError = false;
  let current = [], picking = false;
  let center = null, selecting = false, visible = false;
  let centerMarker, lines;
  const picker = createPlacePicker(root.querySelector('.place-picker'), refresh, setCenter);
  const byId = new Map();
  const analysis = setupAnalysisPrompt(root, {
    snapshot: () => ({
      stations:current.map(s => ({...s, mapNumber:byId.get(s.id)?.number})),
      center, places:picker.places(),
      scope:document.querySelector('#apply_scope, #scope').value,
      dates:options.dates ? options.dates() :
        [document.getElementById('date_from').value, document.getElementById('date_to').value]
    }),
    calendarData:options.calendarData || new Map(),
    getMetro:picker.metro, distanceText
  });
  closeEmpty.onclick = () => { picking = false; picker.cancel(); };
  document.getElementById('addPlace')?.addEventListener('click', () => {
    picking = true;
    refresh();
    picker.focus();
    root.scrollIntoView({block:'nearest'});
  });
  let points = [], missing = 0;
  function message() {
    const errors = [];
    if (missing) errors.push(missing + ' 家缺少有效坐标，请查看地址');
    if (tileError) errors.push('部分底图加载失败，请检查网络后重试');
    status.textContent = errors.join(' · ');
    if (tileError) {
      const retry = document.createElement('button');
      retry.textContent = '重试';
      retry.onclick = () => {
        tileError = false;
        message();
        map.eachLayer(layer => { if (layer instanceof L.TileLayer) layer.redraw(); });
      };
      status.append(retry);
    }
  }
  function initMap() {
    map = L.map(view, {scrollWheelZoom:true, zoomControl:true, attributionControl:true});
    map.on('click', event => {
      if (selecting) setCenter(event.latlng, '地图选点');
      else picker.drop(event.latlng);
    });
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    });
    tiles.on('tileerror', () => { tileError = true; message(); });
    tiles.addTo(map);
    markers = L.layerGroup().addTo(map);
    lines = L.layerGroup().addTo(map);
    new ResizeObserver(() => { if (!root.hidden) map.invalidateSize(); }).observe(view);
  }
  fit.onclick = () => {
    const bounds = center ? points.concat([center.point]) : points;
    if (!bounds.length) return;
    map.closePopup();
    map.invalidateSize();
    map.fitBounds(bounds, {padding:[44,44], maxZoom:15, animate:false});
  };
  function resizeMap() {
    map.invalidateSize({animate:false});
    fit.onclick();
    expand.focus({preventScroll:true});
  }
  expand.onclick = () => {
    if (dialog.open) return dialog.close();
    dialog.append(root);
    dialog.showModal();
    expand.textContent = '退出大图';
    root.scrollTop = 0;
    resizeMap();
  };
  dialog.onclose = () => {
    anchor.after(root);
    expand.textContent = '放大地图';
    if (!root.hidden) resizeMap();
  };
  function setCenter(point, name) {
    if (picker.dropping()) picker.cancel();
    map.closePopup();
    selecting = false;
    center = {point:L.latLng(point), name};
    visible = false;
    refresh();
    fit.onclick();
  }
  select.onclick = () => {
    if (picker.dropping()) picker.cancel();
    selecting = !selecting;
    map.closePopup();
    refresh();
  };
  clear.onclick = () => {
    center = null;
    visible = selecting = false;
    refresh();
  };
  toggle.onclick = () => {
    visible = !visible;
    selecting = false;
    refresh();
    if (visible) fit.onclick();
  };
  function distanceText(meters) {
    return meters < 1000 ? Math.round(meters) + ' 米' : (meters / 1000).toFixed(2) + ' 公里';
  }
  function drawDistances() {
    lines.clearLayers();
    if (centerMarker) centerMarker.remove();
    if (center) {
      const icon = L.divIcon({className:'center-marker',html:'<i></i>',iconSize:[30,30],iconAnchor:[15,15]});
      centerMarker = L.marker(center.point,{icon,draggable:true,zIndexOffset:1000,title:'中心点 · 拖动调整位置'})
        .addTo(map).bindTooltip('中心点',{permanent:true,direction:'top',offset:[0,-14],className:'center-label'});
      centerMarker.on('dragend', e => {
        center = {point:e.target.getLatLng(),name:'地图选点'};
        refresh();
      });
    }
    const entries = Array.from(list.children, (button, index) => {
      const point = button.stationPoint;
      const meters = point && center ? map.distance(center.point,point) : Infinity;
      if (visible && Number.isFinite(meters)) {
        const text = distanceText(meters);
        button.querySelector('.distance-value').textContent = text;
        if (!button.sharedPoint) {
          const line = L.polyline([center.point,point],{color:'#6546ad',weight:2,dashArray:'5 6',opacity:.7})
            .bindTooltip('直线 ' + text,{sticky:true}).addTo(lines);
          button.onmouseenter = () => line.setStyle({weight:4,opacity:1});
          button.onmouseleave = () => line.setStyle({weight:2,opacity:.7});
          button.stationMarker.bindTooltip('直线 ' + text,{direction:'top',offset:[0,-14]});
        }
      }
      return {button,meters,index};
    });
    if (visible) entries.sort((a,b) => a.meters - b.meters || a.index - b.index);
    list.replaceChildren(...entries.map(item => item.button));
    list.scrollTop = 0;
    list.classList.toggle('ranked',visible);
  }
  function refresh() {
    const places = picker.places();
    analysis.update();
    const rows = current.concat(places);
    if (picker.dropping()) selecting = false;
    if (!current.length) visible = false;
    root.hidden = !rows.length && !picking && !picker.dropping() && !center && !selecting;
    if (root.hidden && dialog.open) dialog.close();
    main?.classList.toggle('with-map', !root.hidden);
    view.classList.toggle('dropping',picker.dropping() || selecting);
    select.textContent = selecting ? '取消选点' : center ? '重设中心点' : '设中心点';
    select.setAttribute('aria-pressed',String(selecting));
    clear.hidden = !center;
    toggle.disabled = !center || !current.length || selecting;
    toggle.textContent = visible ? '隐藏距离' : '显示距离';
    toggle.setAttribute('aria-pressed',String(visible));
    summary.textContent = selecting ? '点击地图或已有标记，设为中心点。' : center ?
      '中心点 · ' + center.name + (visible ? '　直线距离由近到远' : current.length ? '　可拖动调整' : '　请先勾选驿站') : '';
    const key = JSON.stringify([rows.map(s => s.id),root.hidden,center,visible]);
    if (key === last) return;
    last = key;
    markers?.clearLayers();
    list.replaceChildren();
    if (root.hidden) {
      lines?.clearLayers();
      centerMarker?.remove();
      return;
    }
    const groups = new Map();
    missing = 0;
    for (const row of rows) {
      const lat = Number(row.latitude), lon = Number(row.longitude);
      // 排除空值、零点及明显超出上海的异常坐标。
      if (!(lat > 30 && lat < 32.5 && lon > 120 && lon < 123)) { missing++; continue; }
      const key = lat + ',' + lon;
      if (!groups.has(key)) groups.set(key, {point:[lat, lon], rows:[], number:groups.size+1});
      groups.get(key).rows.push(row);
    }
    points = Array.from(groups.values(), g => g.point);
    root.querySelector('strong').textContent = '驿站 ' + current.length + ' 家 · 自选地点 ' + places.length + ' 个';
    fit.hidden = !points.length && !center;
    closeEmpty.hidden = !!rows.length || !!center || selecting;
    if (!map) initMap();
    if (!points.length && !center) {
      map.invalidateSize();
      map.setView([31.225,121.465],11,{animate:false});
    }
    byId.clear();
    for (const group of groups.values()) {
      const popup = document.createElement('div');
      for (const row of group.rows) {
        const name = document.createElement('strong');
        name.textContent = row.name;
        const address = document.createElement('p');
        address.textContent = row.dizhi || row.district || '暂无地址';
        popup.append(name, address);
        byId.set(row.id,group);
      }
      const title = group.rows.map(row => row.name).join('、');
      const custom = group.rows.every(row => row.custom);
      const icon = L.divIcon({className:custom ? 'station-marker custom-marker' : 'station-marker',
        html:custom ? '★' : String(group.number),
        iconSize:[30,30], iconAnchor:[15,15], popupAnchor:[0,-15]});
      const use = document.createElement('button');
      use.type = 'button';
      use.textContent = '设为中心点';
      use.onclick = () => setCenter(group.point, group.rows[0].name);
      popup.append(use);
      group.marker = L.marker(group.point, {icon,title,alt:title}).addTo(markers);
      group.marker.on('click', () => {
        if (selecting) return setCenter(group.point,group.rows[0].name);
        L.popup({maxWidth:280,maxHeight:180,offset:[0,-12]}).setLatLng(group.point).setContent(popup).openOn(map);
      });
      if (custom && !center?.point.equals(group.point)) {
        const caption = document.createElement('span');
        caption.textContent = group.rows[0].name;
        group.marker.bindTooltip(caption,{permanent:true,direction:'auto',offset:[12,0],className:'place-caption'});
      }
    }
    picker.locate = id => {
      const group = byId.get(id);
      if (group) {
        map.setView(group.point,16,{animate:false});
        group.marker.fire('click');
      }
    };
    for (const row of current) {
      const group = byId.get(row.id);
      const button = document.createElement('button');
      button.type = 'button';
      const number = document.createElement('span');
      number.textContent = group?.number || '–';
      const info = document.createElement('div');
      info.textContent = row.name;
      const address = document.createElement('small');
      address.textContent = row.dizhi || row.district || '暂无地址';
      info.append(address);
      button.append(number,info);
      const distance = document.createElement('em');
      distance.className = 'distance-value';
      button.append(distance);
      if (group) {
        button.stationPoint = group.point;
        button.stationMarker = group.marker;
        button.sharedPoint = group.rows[0] !== row;
      }
      button.disabled = !group;
      if (group) button.onclick = () => {
        map.setView(group.point, 16, {animate:false});
        group.marker.fire('click');
      };
      list.append(button);
    }
    drawDistances();
    message();
    if (points.length) fit.onclick();
  }
  refresh();
  return rows => {
    current = rows;
    picking = false;
    refresh();
  };
}

function createPlacePicker(root, refresh, setCenter) {
  const storageKey = 'qnyz.places.v1';
  root.innerHTML = '<div class="place-input"><input type="search" aria-label="搜索上海地点" placeholder="搜索地标、道路、地铁站" maxlength="70">' +
    '<button type="button" class="manual">手动标点</button></div>' +
    '<div class="place-options" hidden></div><div class="place-message" role="status"></div>' +
    '<div class="place-chips"></div>' +
    '<small>地名来自 <a href="/static/licenses/places.txt" target="_blank" rel="noopener">© OpenStreetMap 贡献者</a> · 道路标出代表点</small>';
  const input = root.querySelector('input');
  const results = root.querySelector('.place-options');
  const chips = root.querySelector('.place-chips');
  const note = root.querySelector('.place-message');
  const manual = root.querySelector('.manual');
  let placing = false, index, timer;
  const items = new Map();

  function restore() {
    try {
      const values = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (!Array.isArray(values)) throw new Error('places');
      items.clear();
      for (const item of values) {
        if (typeof item?.name !== 'string' || !Number.isFinite(item.latitude) || !Number.isFinite(item.longitude)) continue;
        items.set(item.id, {...item,custom:true});
      }
    } catch {
      note.textContent = '无法读取已保存地点，请检查浏览器本地存储。';
    }
    paint();
  }
  function change(place, checked) {
    if (checked) items.set(place.id,place);
    else items.delete(place.id);
    try {
      localStorage.setItem(storageKey,JSON.stringify([...items.values()]));
    } catch {
      note.textContent = '保存失败，本次标记只在当前页面有效。';
    }
    paint();
    refresh();
  }
  function paint() {
    chips.replaceChildren();
    for (const place of items.values()) {
      const chip = document.createElement('div');
      const locate = document.createElement('button');
      locate.textContent = '★ ' + place.name;
      locate.title = '定位到' + place.name;
      locate.onclick = () => picker.locate(place.id);
      const remove = document.createElement('button');
      remove.textContent = '×';
      remove.setAttribute('aria-label','移除' + place.name);
      remove.onclick = () => change(place,false);
      chip.append(locate,remove);
      chips.append(chip);
    }
    for (const box of results.querySelectorAll('input')) box.checked = items.has(box.value);
  }
  function option([name,kind,latitude,longitude]) {
    const id = 'osm:' + latitude + ':' + longitude + ':' + name;
    const place = {id,name,latitude,longitude,custom:true,dizhi:kind === '道路' ? '道路代表点' : kind};
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = id;
    box.checked = items.has(id);
    box.onchange = () => change(place,box.checked);
    const detail = document.createElement('small');
    detail.textContent = kind;
    label.append(box,name,detail);
    const use = document.createElement('button');
    use.type = 'button';
    use.textContent = '设为中心';
    use.onclick = () => {
      results.hidden = true;
      setCenter([latitude,longitude],name);
    };
    const result = document.createElement('div');
    result.className = 'place-row';
    result.append(label,use);
    results.append(result);
  }
  function loadIndex() {
    if (!index) {
      index = fetch('/static/shanghai-places.json').then(res => {
        if (!res.ok) throw new Error('index');
        return res.json();
      }).then(rows => rows.map(row => ({
        row, name:row[0].toLowerCase(), alias:(row[4] || '').toLowerCase()
      }))).catch(error => { index = undefined; throw error; });
    }
    return index;
  }
  async function search() {
    const raw = input.value.trim();
    results.hidden = !raw || placing;
    if (results.hidden) return;
    results.textContent = '正在查找…';
    try {
      const data = await loadIndex();
      if (raw !== input.value.trim() || placing || results.hidden) return;
      const query = raw.toLowerCase().replace(/^上海市(?=.)/,'');
      const matches = [];
      for (const {row,name,alias} of data) {
        const kind = row[1];
        const full = name + kind;
        let score;
        if (name === query || alias === query || full === query ||
            (kind === '地铁站' && (name+'站' === query || '地铁'+name+'站' === query))) score = 0;
        else if (name.startsWith(query)) score = 10;
        else if (name.includes(query) || alias.includes(query)) score = 20;
        else continue;
        if (kind === '地点' || kind === '公交站') score += 4;
        matches.push({row,score});
      }
      matches.sort((a,b) => a.score - b.score || a.row[0].length - b.row[0].length);
      results.replaceChildren();
      const seen = [];
      for (const {row} of matches) {
        if (seen.some(s => s[0] === row[0] && s[1] === row[1] &&
            Math.hypot(s[2]-row[2],s[3]-row[3]) < .0015)) continue;
        seen.push(row);
        option(row);
        if (seen.length === 20) break;
      }
      if (!seen.length) results.textContent = '本地地名库未收录，可以手动标点。';
    } catch {
      results.textContent = '地名库加载失败，请按回车重试，或手动标点。';
    }
  }
  function toggleManual(on) {
    placing = on;
    clearTimeout(timer);
    results.hidden = true;
    manual.textContent = on ? '取消标点' : '手动标点';
    note.textContent = on ? '输入名称后点击地图，标记这个位置。' : '';
    refresh();
  }
  input.oninput = () => {
    clearTimeout(timer);
    results.hidden = true;
    if (!placing) timer = setTimeout(search,150);
  };
  input.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(); }
    if (e.key === 'Escape') { clearTimeout(timer); results.hidden = true; if (placing) toggleManual(false); }
  };
  input.onfocus = () => { if (input.value) input.select(); };
  input.onclick = () => { if (results.hidden && input.value && !placing) search(); };
  manual.onclick = () => { toggleManual(!placing); if (placing && !input.value) input.focus(); };
  document.addEventListener('pointerdown', e => {
    if (!root.contains(e.target)) { clearTimeout(timer); results.hidden = true; }
  });
  window.addEventListener('storage', e => {
    if (e.key === storageKey) { restore(); refresh(); }
  });
  const picker = {
    async metro() {
      const rows = await loadIndex();
      return rows.filter(item => item.row[1] === '地铁站').map(item => item.row);
    },
    cancel() { toggleManual(false); },
    focus() { input.focus(); input.select(); },
    places() { return [...items.values()]; },
    dropping() { return placing; },
    drop({lat,lng}) {
      if (!placing) return;
      const name = input.value.trim();
      if (!name) { note.textContent = '请先填写地点名称，再点击地图。'; input.focus(); return; }
      if (!(lat>30 && lat<32.5 && lng>120 && lng<123)) { note.textContent = '请在上海及周边范围内标点。'; return; }
      toggleManual(false);
      change({id:'manual:'+lat+':'+lng,name,latitude:lat,longitude:lng,custom:true,dizhi:'手动标记'},true);
      input.value = '';
    }
  };
  restore();
  return picker;
}
