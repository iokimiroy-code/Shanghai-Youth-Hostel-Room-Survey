# 二次开发说明

基线为 [xukanz/qnyz-monitor 的 9888ba3](https://github.com/xukanz/qnyz-monitor/commit/9888ba3afc16cce936e3004884eab25cf6f388f2)。本版本沿用 Python 与 Flask，在控制台和日历页共用地图与提示词，不需要前端构建服务。

## 新增模块

| 入口 | 负责内容 |
| --- | --- |
| [app.py](../app.py) | 控制台、日历页、驿站目录和单店逐夜房态。目录按进程缓存 180 秒。 |
| [calendar.js](../static/calendar.js) | 月历、跨月连续晚数、日期联动、勾选和分页。每页 6 家，最多并发读取 3 家。 |
| [station-map.js](../static/station-map.js) | Leaflet 标记、同坐标合并、地名搜索、手动标点、中心点和直线测距。 |
| [analysis-prompt.js](../static/analysis-prompt.js) | 汇总所选房态和坐标，按个人或集体分组，生成可编辑的 AI 提示词。 |
| [tools/build_places.py](../tools/build_places.py) | 从 OSM 数据提取本地地名索引。安装包已含索引，正常使用不需要重建。 |
| [local_network.py](../local_network.py) | 仅 Windows 可选。设置环境变量 `QNYZ_DIRECT=1` 后，驿站请求使用物理网卡并向 223.5.5.5 查询驿站域名，保留 TLS 校验。默认使用普通网络。 |

### 房态与距离

- `GET /api/stations` 返回目录、申请类型、地址和经纬度。无法核对个人申请范围时返回错误，避免误标。
- `GET /api/calendar/<station_id>` 返回按日期索引的 `days` 和秒级时间戳 `updated`。正整数表示可约，0 表示不可约，缺少记录、空值或同日数据冲突均视为未知。
- 提示词导出可复用两分钟内的房态。部分请求失败时标记未知，全部无有效日期时提示刷新。图文共用地图编号，缺少有效坐标的驿站仅列资料。
- 退房日期为区间右端点。拼住时需检查每一段的逐夜房态与交接日。只有候选汇总覆盖时不能推断可连住。最优方案与绘图由接收提示词的 AI 完成。

### 更新地名索引

从 [Geofabrik](https://download.geofabrik.de/asia/china/shanghai.html) 下载上海 PBF，在独立开发环境中运行以下命令。替换索引时同步更新 [来源、校验值和许可](../static/licenses/places.txt)。

```bash
python -m pip install osmium
python tools/build_places.py shanghai-latest.osm.pbf static/shanghai-places.json
```

## 原有监控与通知

[monitor.py](../monitor.py) 执行筛选和去重，[qnyz_client.py](../qnyz_client.py) 查询平台，[notifier.py](../notifier.py) 负责 Webhook。按 [README](../README.md) 安装后在虚拟环境运行以下命令。

```bash
python monitor.py --list-districts
python monitor.py --list-stations
python monitor.py --once --no-notify
```

只想预览时建议用网页「预览当前可约」。命令行的 `--no-notify` 只禁止发送，仍可能写入去重状态。通知失败也可能记录为已命中，不能以去重记录判断通知送达。

[Actions 工作流](../.github/workflows/monitor.yml) 沿用原版的两组示例。使用前先替换 `config.ci.a.yaml` 和 `config.ci.b.yaml` 中的示例条件，在仓库 Actions Secrets 设置 `BARK_URL`，再手动触发。自行决定是否配置外部定时。勿把个人行程或推送密钥写入可共享配置。

## 修改后建议核对

1. 控制台和日历页分别勾选多家驿站，核对地图编号、同坐标标记和地址。
2. 对照可约、不可约和未知三种状态，检查跨月区间及退房日。日历查询失败应提示重试。
3. 验证未设中心点、已设中心点、选择地标和跳过四种提示词，确认偏好只对当前预览生效。
4. 核对预览和剪贴板内容。复制过程不应调用 AI 服务或发送提醒。
