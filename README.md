# 上海青年驿站房源查询与监控 | Shanghai Youth Hostel Room Survey

面向来沪求职青年的**上海青年驿站免费住宿查询工具**。按区、日期和申请类型查余房，用房态日历找连续可住的日期，在地图上比较驿站到面试地点的距离。暂时没有合适的房源时，可以开启空房监控和有房提醒。

Search Shanghai Youth Station (上海青年驿站) availability for eligible job seekers. Compare consecutive nights on a calendar, map nearby locations and get vacancy alerts. Includes a local JSON API and editable AI prompts for planning split stays.

本项目基于 [xukanz/qnyz-monitor](https://github.com/xukanz/qnyz-monitor) 开发，保留原作者的提交记录。感谢原作者提供房源查询、筛选与通知功能。

[快速启动](#快速启动) · [二次开发说明](docs/development.md) · [原版使用说明](https://github.com/xukanz/qnyz-monitor/blob/9888ba3afc16cce936e3004884eab25cf6f388f2/README.md)

### 常见查询

- **上海青年驿站哪里还有空房？** 按区和申请类型筛选驿站，打开房态日历查看每日可约情况。还可以在地图上标出地铁站，按直线距离比较候选驿站。
- **上海青年驿站能连住 15 天吗？** 先按平台给出的入住和退房日期核对所需晚数，再查单店连住或两家拼住。实际可申请天数以平台审核为准。
- **上海青年驿站满房后怎么捡漏？** 为目标驿站设置房源监控。轮询发现新增可约日期时可通过 Bark 或 Webhook 发送余房提醒。工具不自动抢房或代办申请。

## 二开新增功能

| 想知道什么 | 操作 |
| --- | --- |
| 哪几晚可以住？ | 打开「房态日历」。🟩 可约、🟥 不可约、⬜ 暂无数据。点击入住日期，对比各店从当晚起能连续住几晚。 |
| 候选驿站在哪里？ | 勾选一家或多家驿站，在地图上查看编号和地址。可以放大地图、缩放或一键查看全部标记。 |
| 离目的地有多远？ | 搜索地标、道路、地铁站，或手动标点。设置中心点后点「显示距离」，按直线距离从近到远比较。中心点可以拖动。 |
| 可以少搬一次行李吗？ | 点地图右上角的「预览」，设置日期窗口、目标晚数，选择「全程不换」或「最多换一次」。提示词会要求 AI 逐晚核对，列出衔接日期、缺口和备选方案。 |
| 哪家更适合我？ | 住宿类型可选连锁酒店、公寓或不限。出行可选地铁方便、步行方便、尽量不过江，住宿体验可选安静、设施新、周边繁华。偏好用于排序，未选不追问。 |

### 复制给 AI 后会发生什么

1. **确认中心点。** 已设置时直接分析。未设置时，提示词会要求 AI 先问一次，并列出已勾选的地标。也可以在预览中选一个现有地标或跳过。
2. **安排住宿。** 先给出首选和备选，写清各段入住日、退房日和晚数。若需换宿，前一家退房当天入住下一家。
3. **对照位置和房态。** 要求 AI 把编号地图和逐晚日历画在同一张图上，标出推荐时段，再比较步行、换乘和过江情况。实际出图取决于所用 AI 的能力。

例如，1 日入住、8 日退房共 7 晚。如果只需要连续住 5 晚，就把「目标晚数」改成 5，允许 AI 在这 7 晚内选择入住日。日期按北京时间计算，退房当天不计一晚。

> 「复制 AI 提示词」仅写入剪贴板，不会自动发送资料，也不需要 AI 密钥。复制内容可能包含自选地点和坐标，粘贴前可在「预览」中编辑。选项仅对本次导出生效。

## 原版保留功能

原项目定期查询上海青年驿站公开接口，按条件筛选房源，发现新增可约结果时通过 Webhook 提醒。

- **房源筛选**　按区域、站名或 ID、个人或集体申请、入住和离店日期、房量门槛筛选。
- **网页控制台**　预览当前可约结果，启动或停止监控，查看运行状态和结果列表。
- **通知与去重**　支持 Bark、Server酱、企业微信、钉钉及通用 Webhook。同轮新增结果合并通知，并记录已命中的房源与日期。
- **命令行和 GitHub Actions**　支持一次查询、本地循环监控，以及多组配置分别运行。仓库内的工作流默认由手动或外部事件触发，上传代码不会开始轮询。

## 给 AI Agent 的查询入口

完成[本地启动](#快速启动)后，能访问本机的 Agent 可通过以下只读接口查询上海青年驿站房态。默认地址为 `http://127.0.0.1:8765`。

| 任务 | 请求 | 如何解读 |
| --- | --- | --- |
| 查驿站名单、地址和坐标 | `GET /api/stations` | 取 `id` 查询日历。个人申请需排除 `groupOnly` 为真的驿站。 |
| 查每日余房和连续可约日期 | `GET /api/calendar/{id}` | `days` 按日期记录可约数量，正数表示可约，0 表示不可约，空值和缺失日期均为未知。`updated` 是查询时间戳。 |

按北京时间逐晚检查，退房日不占一晚。多家驿站合起来每天有房，不代表能在只换一次的条件下住满。只查房态时，无需开启监控或配置通知。

## 快速启动

![Windows 安装与运行四步图解：点击 Code、下载并解压 ZIP、复制并运行 PowerShell 命令、打开本地控制台](docs/windows-quick-start.png)

推荐 Python 3.12。在项目根目录执行下列命令。已有 `config.yaml` 时请保留原配置。

### Windows · PowerShell

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (!(Test-Path config.yaml)) { Copy-Item config.example.yaml config.yaml }
.\.venv\Scripts\python.exe app.py --no-reload
```

首次安装完成后，也可以双击 `启动青年驿站.cmd`，它会检查默认端口、按需启动本地服务并打开网页。

### macOS / Linux

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
test -f config.yaml || cp config.example.yaml config.yaml
.venv/bin/python app.py --no-reload
```

打开 [本地控制台](http://127.0.0.1:8765/) 或 [房态日历](http://127.0.0.1:8765/calendar)。只查房态无需填写通知地址。需要提醒时，请先在本机 `config.yaml` 中设置 `notify.type` 和 `notify.url`，再点「启动监控」。关闭服务会停止本机监控。

## 数据和使用边界

- 日期筛选依赖平台返回的区间结果。日历按夜展示，未知日期不代表满房。几家合起来每天都有房，也未必能在换宿限制内住满。申请资格、可住晚数和最终房态以[青年驿站平台](https://qnyz.shyouth.net/)为准。本工具不提交申请。
- 地名搜索使用本地索引，地图底图通过网络加载。道路使用代表点，直线距离无法替代实际步行或通勤时间。自选地点保存在当前浏览器的本地存储中。
- 本地服务默认仅监听回环地址。请勿公开个人配置、通知地址和运行日志。请合理设置查询频率。

## 来源与致谢

- 原项目 [xukanz/qnyz-monitor](https://github.com/xukanz/qnyz-monitor/tree/9888ba3afc16cce936e3004884eab25cf6f388f2)。本版本经原作者同意二次开发。原仓库未附通用开源许可证。
- 地图使用 [Leaflet 1.9.4](static/leaflet/LICENSE)。地图及地名数据 © [OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)，地名索引按 ODbL 1.0 提供，详见[数据来源](static/licenses/places.txt)。
