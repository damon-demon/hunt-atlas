# 猎图 Hunt Atlas

个人打猎规划网站：按物种查各州、各猎区的抽签难度、猎获成功率和猎物质量，还能看附近的 guide、标本师和肉类加工店。目前收录了加州、俄勒冈州和华盛顿州。

## 本地运行

```bash
npm install
npm run dev      # 打开 http://127.0.0.1:5173
npm test         # 校验所有数据文件和评分逻辑
npm run build    # 生成静态站点到 dist/
```

## 发布到 GitHub Pages

仓库里已有 [.github/workflows/deploy.yml](.github/workflows/deploy.yml)：推送到 `main` 时自动测试、构建并发布 `dist/`。第一次需要：

1. 在 GitHub 新建仓库（免费账户的 Pages 需要公开仓库——代码、数据和提交历史都会公开）。
2. 本仓库改用个人邮箱或 GitHub 的 noreply 邮箱提交：`git config user.email "<id>+<用户名>@users.noreply.github.com"`；已有提交里的邮箱要改写后再推送。
3. `git remote add origin <仓库地址>`，推送 `main`。
4. 仓库 Settings → Pages → Source 选 “GitHub Actions”。

站点用相对路径（`base: './'`）和 HashRouter，放在任何子路径下都能用。

## 页面

- **首页**：美国地图（已收录的州可以点）、近期截止日、按大类排列的物种卡片。
- **物种页** `#/species/<id>`：介绍、全美哪些州可以打、已收录州的入口。
- **物种 × 州页** `#/species/<id>/<州>`：猎区地图（颜色深浅 = 综合分），右侧填你的积分、调权重，下方是可排序的猎区表格；点一个猎区会显示标签卡、按积分档的中签率图和附近商家。
- **州页** `#/state/<州>`：截止日、积分制度、执照费用、必须知道的规定、物种列表、商家目录。
- **我的规划** `#/planner`：各州积分、想申请的狩猎、截止日倒计时。数据只存在当前浏览器里，可以导出和导入。

## 综合分怎么算

| 指标 | 怎么得到 | 归一化 |
|---|---|---|
| 抽中概率 | 用上一年按积分档统计的申请人数和抽中人数，按你当前的积分查表；分居民/外州统计的州（俄勒冈）按你的身份取对应那一份（只有家乡州算居民）；华盛顿按积分加权抽签但没有可用的官方权重公式，只给全体申请人的平均中签率；直接购买的标签算 100% | 0–1 原值 |
| 成功率 | 州政府公布的猎获成功率；水禽/高地鸟猎区用“平均每人次猎获只数”。排名时小样本先向列表的合并成功率拉近（加 10 个按合并成功率计的虚拟猎人），显示的仍是原始数字 | 除以同一列表里的最高值（两种口径分开比） |
| 猎物质量 | 1–5 分，依据写在每条数据里 | ÷ 5 |

综合分 = 100 × Σ(权重 × 指标) / Σ权重。缺数据的指标按同一列表的中位数计（数据少的狩猎不会因此排到前面），详情里标"缺 N 项数据"；既没有成功率也没有质量数据的狩猎不打分（只有抽中概率说明不了好坏），表格里标"数据不全"。默认权重是 40 / 35 / 25，可以在页面上调，调整结果保存在本地。

抽中概率是估算：它假设今年的申请人数和名额跟上一年差不多。

## 数据

所有数据都是 JSON 文件，结构定义在 [src/types.ts](src/types.ts)，校验规则在 [src/schema.ts](src/schema.ts)。

```
src/data/
  categories.json            物种大类
  species/<id>.json          物种（全美通用）
  states/<州>/state.json      州信息：执照费、积分制度、截止日、规定
  states/<州>/species*.json   这个州每个物种的状态、季节、费用
  states/<州>/hunts-*.json    狩猎/猎区：名额、抽签统计、成功率、质量
  states/<州>/businesses.json guide、标本师、肉类加工
public/geo/
  us-states.geojson          美国州界（Census）
  <州>/<图层>.geojson         猎区边界（州政府 GIS），feature 属性 { zoneId, name }
public/img/species/          物种图片（开放授权，出处写在 species JSON 里）
```

原则：

- 每条数据都有来源链接和核实日期。查不到的就空着，不编造。
- 猎区的 `zoneIds` 必须和 GeoJSON 里的 `zoneId` 一致，`npm test` 会检查。
- 图片只用公有领域或 CC 授权的，并注明作者和授权。

### 新增一个州

1. 新建 `src/data/states/<州>/`，按 `types.ts` 写 `state.json`、`species.json`、`hunts-*.json` 和 `businesses.json`。
2. 把猎区边界放到 `public/geo/<州>/<图层>.geojson`。
3. 运行 `npm test`，所有数据校验都通过后提交。

## 部署到 GitHub Pages

仓库里已经有 `.github/workflows/deploy.yml`。推送到 `main` 后会自动跑测试、构建并发布。第一次使用前需要在仓库的 Settings → Pages 里把 Source 设成 "GitHub Actions"。

## 免责声明

法规每年都会变。本站数据整理自各州政府的公开资料；申请和出猎前，请以州政府官网为准。
